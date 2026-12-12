// Author: yunnuo <ymz@ebox.vip>
// Description: Real summary periods, literal filters, bounded tables and owned note metadata.
package platformsql

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/domain"
	"github.com/yunnuo/unicore/internal/edition"
	"github.com/yunnuo/unicore/internal/modules/notes/storage/notessql"
)

func TestDashboardAggregationAndFilters(t *testing.T) {
	ctx := context.Background()
	store, repo, _ := navigationFixture(t, ctx)
	if _, err := store.DB.Exec("DELETE FROM unicore_audit_logs"); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	window, _ := domain.ReportingWindow(7, now)
	put := func(id, action, actor string, at int64) {
		t.Helper()
		if _, err := store.Exec(ctx, store.DB, "INSERT INTO unicore_audit_logs(id,action,actor_id,created_at) VALUES(?,?,?,?)", id, action, actor, at); err != nil {
			t.Fatal(err)
		}
	}
	put("previous", "auth.login.failed", "before", window.Start.Unix()-1)
	put("outside", "auth.login.failed", "outside", window.PreviousStart.Unix()-1)
	put("future", "auth.login.failed", "future", now.Add(24*time.Hour).Unix())
	put("boundary", "auth.login.denied", "%_!", window.Start.Unix())
	for i := 0; i < 12; i++ {
		put(fmt.Sprintf("normal-%02d", i), "notes.created", "member", now.Unix())
	}
	put("failure", "auth.login.failed", "member", now.Unix())
	q := contracts.DashboardQuery{Days: 7, Page: 1}
	data, err := repo.Dashboard(ctx, q)
	if err != nil || data.Events != 14 || data.PreviousEvents != 1 || data.Attention != 2 || data.PreviousAttention != 1 || data.AuditTotal != 14 || len(data.Audit) != 10 || len(data.Activity) != 7 || len(data.TopActions) != 3 || data.TopActions[0].Action != "notes.created" || data.TopActions[0].Count != 12 {
		t.Fatalf("summary %+v %v", data, err)
	}
	sum := 0
	for _, day := range data.Activity {
		sum += day.Count
	}
	if sum != 14 || data.Activity[0].Count != 1 {
		t.Fatal("day buckets", data.Activity)
	}
	q.Page = 2
	page, err := repo.Dashboard(ctx, q)
	if err != nil || len(page.Audit) != 4 || page.Events != 14 {
		t.Fatal("page", page, err)
	}
	q.Page = 1
	q.Search = "%_!"
	q.Status = "attention"
	filtered, err := repo.Dashboard(ctx, q)
	if err != nil || filtered.AuditTotal != 1 || len(filtered.Audit) != 1 || filtered.Audit[0].ID != "boundary" || filtered.Events != 14 || filtered.TopActions[0].Count != 12 {
		t.Fatal("literal filter affected metrics", filtered, err)
	}
	q.Search = ""
	q.Status = "normal"
	filtered, err = repo.Dashboard(ctx, q)
	if err != nil || filtered.AuditTotal != 12 {
		t.Fatal("normal filter", filtered, err)
	}
	for _, days := range []int{30, 90} {
		q.Days = days
		data, err = repo.Dashboard(ctx, q)
		if err != nil || len(data.Activity) != days || len(data.Activity7d) != 7 {
			t.Fatal("range", data, err)
		}
	}
	q.Days = 8
	if _, err = repo.Dashboard(ctx, q); err == nil {
		t.Fatal("invalid range")
	}
}

func TestAuditActorNamesAndSearch(t *testing.T) {
	ctx := context.Background()
	store, repo, admin := navigationFixture(t, ctx)
	const action = "test.dashboard.actors"
	const currentName = "current-operator%_!"
	if _, err := store.Exec(ctx, store.DB, "UPDATE unicore_users SET username=? WHERE id=?", currentName, admin.ID); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		id, actor, snapshot, want string
		metadata                  bool
	}{
		{"legacy", admin.ID, "", currentName, false},
		{"empty-snapshot", admin.ID, "", currentName, true},
		{"renamed", admin.ID, "recorded-operator", "recorded-operator", true},
		{"deleted", "removed-account", "former-operator", "former-operator", true},
		{"unknown", "orphaned-account", "", "", false},
	}
	want := map[string]string{}
	for _, tc := range cases {
		want[tc.id] = tc.want
		if _, err := store.Exec(ctx, store.DB, "INSERT INTO unicore_audit_logs(id,actor_id,action,created_at) VALUES(?,?,?,?)", tc.id, tc.actor, action, time.Now().Unix()); err != nil {
			t.Fatal(err)
		}
		if tc.metadata {
			if _, err := store.Exec(ctx, store.DB, "INSERT INTO unicore_audit_metadata(audit_id,actor_name,realm,target,detail,ip_address) VALUES(?,?,'administrator','','','')", tc.id, tc.snapshot); err != nil {
				t.Fatal(err)
			}
		}
	}
	check := func(entries []contracts.AuditEntry) {
		t.Helper()
		if len(entries) != len(cases) {
			t.Fatalf("got %d audit rows, want %d", len(entries), len(cases))
		}
		for _, entry := range entries {
			if name, ok := want[entry.ID]; !ok || entry.ActorName != name {
				t.Fatalf("actor snapshot/fallback: %+v", entry)
			}
		}
	}
	dashboard, err := repo.Dashboard(ctx, contracts.DashboardQuery{Days: 7, Page: 1, Search: action})
	if err != nil {
		t.Fatal(err)
	}
	check(dashboard.Audit)
	logs, err := repo.SystemLogs(ctx, contracts.AuditLogQuery{Action: action, Page: 1, PageSize: 20})
	if err != nil {
		t.Fatal(err)
	}
	check(logs.Items)
	for search, count := range map[string]int{currentName: 2, "%_!": 2, "recorded-operator": 1, "former-operator": 1, admin.ID: 3, "missing-operator": 0} {
		dashboard, err = repo.Dashboard(ctx, contracts.DashboardQuery{Days: 7, Page: 1, Search: search})
		if err != nil || dashboard.AuditTotal != count || len(dashboard.Audit) != count {
			t.Fatalf("dashboard actor search %q: %+v %v", search, dashboard, err)
		}
		logs, err = repo.SystemLogs(ctx, contracts.AuditLogQuery{Action: action, Page: 1, PageSize: 20, Search: search})
		if err != nil || logs.Total != count || len(logs.Items) != count {
			t.Fatalf("system log actor search %q: %+v %v", search, logs, err)
		}
	}
}

func TestNoteOverviewOwnershipPeriodsAndLatestEdit(t *testing.T) {
	if !edition.Notes {
		t.Skip("notes omitted")
	}
	ctx := context.Background()
	store, _, _ := navigationFixture(t, ctx)
	repo := &notessql.Repository{Store: store}
	now := time.Now().UTC()
	w, _ := domain.ReportingWindow(7, now)
	insert := func(id, scope, status string, created, updated, deleted int64) {
		t.Helper()
		if _, err := store.Exec(ctx, store.DB, "INSERT INTO unicore_example_notes(id,scope_key,title,body,status,attachment_ids,created_at,updated_at,deleted_at,version) VALUES(?,?,?,'private body',?,'[]',?,?,?,1)", id, scope, id, status, created, updated, deleted); err != nil {
			t.Fatal(err)
		}
	}
	insert("fresh", "user/a", "open", w.Start.Unix(), w.Start.Unix(), 0)
	insert("edited", "user/a", "open", w.Start.Unix()-10, now.Unix(), 0)
	insert("prior", "user/a", "done", w.Start.Unix()-100, w.Start.Unix()-1, 0)
	insert("deleted", "user/a", "open", now.Unix(), now.Unix(), now.Unix())
	if _, err := store.Exec(ctx, store.DB, "UPDATE unicore_example_notes SET version=2 WHERE id IN ('edited','prior')"); err != nil {
		t.Fatal(err)
	}
	insert("same-second", "user/a", "open", now.Unix(), now.Unix(), 0)
	if _, err := store.Exec(ctx, store.DB, "UPDATE unicore_example_notes SET version=2 WHERE id='same-second'"); err != nil {
		t.Fatal(err)
	}
	insert("other", "user/b", "open", now.Unix(), now.Unix(), 0)
	insert("local", "local", "open", now.Unix(), now.Unix(), 0)
	data, err := repo.Overview(ctx, "user/a", 7)
	if err != nil || data.Total != 4 || data.Open != 3 || data.Done != 1 || data.Created != 2 || data.PreviousCreated != 2 || data.Updated != 2 || data.PreviousUpdated != 1 || len(data.Recent) != 3 || data.Recent[0].ID != "same-second" || len(data.Activity) != 7 {
		t.Fatalf("note summary %+v %v", data, err)
	}
	created, updated := 0, 0
	for _, day := range data.Activity {
		created += day.Created
		updated += day.Updated
	}
	if created != 2 || updated != 2 {
		t.Fatal("note buckets", data.Activity)
	}
	empty, err := repo.Overview(ctx, "user/empty", 90)
	if err != nil || empty.Total != 0 || len(empty.Recent) != 0 || len(empty.Activity) != 90 {
		t.Fatal("empty", empty, err)
	}
	local, err := repo.Overview(ctx, "local", 30)
	if err != nil || local.Total != 1 || local.Recent[0].ID != "local" {
		t.Fatal("local scope", local, err)
	}
	if _, err = repo.Overview(ctx, "user/a", 1); err == nil {
		t.Fatal("invalid range")
	}
}
