// Author: yunnuo <ymz@ebox.vip>
// Description: Inbox ownership, stable delivery and live announcement visibility are enforced on stored message copies.
package platformsql

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/migrations/runner"
)

func TestInboxOwnershipDeliveryAndVisibility(t *testing.T) {
	ctx := context.Background()
	store, err := webdb.Open(ctx, "sqlite", "", filepath.Join(t.TempDir(), "inbox.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: "sqlite", Profile: "web-platform"}); err != nil {
		t.Fatal(err)
	}
	r := &Repository{Store: store}
	now := time.Now().Unix()
	if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_platform_announcements(id,content,content_html,format,type,note,status,publish_at,created_by,updated_by,created_at,updated_at,deleted_at,version,title,notify_mode,ends_at,audience) VALUES('a','body','body','markdown','info','','published',?,'x','x',1,1,0,1,'title','silent',0,'selected')", now-1); err != nil {
		t.Fatal(err)
	}
	// The recipient relation requires a real account; the message delivery port
	// itself also supports system events without announcement relations.
	if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_users(id,username,email,password_hash,status,created_at,updated_at,last_login_at) VALUES('u','member','member@example.test','unused','active',1,1,0)"); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_announcement_recipients(announcement_id,user_id) VALUES('a','u')"); err != nil {
		t.Fatal(err)
	}
	if err = r.DeliverInbox(ctx, store.DB, []string{"u", "u"}, "announcement", "a", "title", "body", ""); err != nil {
		t.Fatal(err)
	}
	feed, err := r.InboxFeed(ctx, "u", 1, 20)
	if err != nil || len(feed.Items) != 1 || feed.Unread != 1 {
		t.Fatal(feed, err)
	}
	id := feed.Items[0].ID
	other, err := r.InboxRead(ctx, "other", id)
	if err != nil || len(other.Items) != 0 {
		t.Fatal(other, err)
	}
	feed, err = r.InboxFeed(ctx, "u", 1, 20)
	if err != nil || feed.Unread != 1 {
		t.Fatal(feed, err)
	}
	if _, err = r.InboxRead(ctx, "u", id); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Exec(ctx, store.DB, "UPDATE unicore_platform_announcements SET title='updated',content='updated body'"); err != nil {
		t.Fatal(err)
	}
	if err = r.DeliverInbox(ctx, store.DB, []string{"u"}, "announcement", "a", "updated", "updated body", ""); err != nil {
		t.Fatal(err)
	}
	feed, err = r.InboxFeed(ctx, "u", 1, 20)
	if err != nil || len(feed.Items) != 1 || feed.Unread != 0 || feed.Items[0].Body != "updated body" {
		t.Fatal(feed, err)
	}
	cases := []struct {
		name, sql string
		args      []any
	}{
		{"future", "UPDATE unicore_platform_announcements SET publish_at=?", []any{now + 3600}},
		{"expired", "UPDATE unicore_platform_announcements SET ends_at=?", []any{now - 1}},
		{"archived", "UPDATE unicore_platform_announcements SET status='archived'", nil},
		{"deleted", "UPDATE unicore_platform_announcements SET deleted_at=1", nil},
		{"revoked audience", "DELETE FROM unicore_announcement_recipients", nil},
		{"disabled", "INSERT INTO unicore_system_settings(setting_key,setting_value) VALUES('announcements.enabled','false')", nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tx, err := store.DB.BeginTx(ctx, nil)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = store.Exec(ctx, tx, tc.sql, tc.args...); err != nil {
				t.Fatal(err)
			}
			if err = tx.Commit(); err != nil {
				t.Fatal(err)
			}
			feed, err := r.InboxFeed(ctx, "u", 1, 20)
			if err != nil || len(feed.Items) != 0 || feed.Unread != 0 {
				t.Fatal("invisible message leaked", feed, err)
			}
			// Restore the baseline for the next visibility dimension.
			for _, q := range []string{"UPDATE unicore_platform_announcements SET publish_at=1,ends_at=0,status='published',deleted_at=0", "DELETE FROM unicore_system_settings WHERE setting_key='announcements.enabled'", "DELETE FROM unicore_announcement_recipients", "INSERT INTO unicore_announcement_recipients(announcement_id,user_id) VALUES('a','u')"} {
				if _, err = store.Exec(ctx, store.DB, q); err != nil {
					t.Fatal(err)
				}
			}
		})
	}
	if err = r.DeliverInbox(ctx, store.DB, []string{"u"}, "system", "", "system", "system body", ""); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Exec(ctx, store.DB, "UPDATE unicore_platform_announcements SET status='archived'"); err != nil {
		t.Fatal(err)
	}
	feed, err = r.InboxReadAll(ctx, "u")
	if err != nil || len(feed.Items) != 1 || feed.Items[0].Type != "system" || feed.Unread != 0 {
		t.Fatal(feed, err)
	}
	if _, err = r.InboxFeed(ctx, "u", 100001, 20); err == nil {
		t.Fatal("unbounded page")
	}
}

func TestDeliverInboxSurvivesConcurrentSameSource(t *testing.T) {
	cases := []struct{ dialect, dsnEnv string }{
		{"sqlite", ""},
		{"postgres", "UNICORE_INBOX_TEST_PG_DSN"},
		{"mysql", "UNICORE_INBOX_TEST_MYSQL_DSN"},
	}
	for _, tc := range cases {
		t.Run(tc.dialect, func(t *testing.T) {
			ctx := t.Context()
			dsn := ""
			if tc.dsnEnv != "" {
				if dsn = os.Getenv(tc.dsnEnv); dsn == "" {
					t.Skipf("real %s database DSN not provided", tc.dialect)
				}
				// The DSN names a server, not a shared database: every run
				// creates its own disposable database and drops it afterwards,
				// so no existing data is ever read, written or wiped.
				dsn = disposableDatabase(t, tc.dialect, dsn)
			}
			store, err := webdb.Open(ctx, tc.dialect, dsn, filepath.Join(t.TempDir(), "inbox-race.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer store.Close()
			if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: tc.dialect, Profile: "web-platform"}); err != nil {
				t.Fatal(err)
			}
			r := &Repository{Store: store}

			// Refresh semantics: a delivered, already-read copy survives a
			// concurrent same-source refresh on the upsert update path, keeping
			// exactly one row per recipient with read_at and created_at intact
			// while title/body/actions are replaced.
			if err = r.DeliverInbox(ctx, store.DB, []string{"u1", "u2"}, "system", "race-1", "标题", "正文", ""); err != nil {
				t.Fatal(err)
			}
			if _, err = store.Exec(ctx, store.DB, "UPDATE unicore_inbox_messages SET read_at=? WHERE source_id='race-1'", time.Now().Unix()); err != nil {
				t.Fatal(err)
			}
			var createdAt int64
			if err = store.DB.QueryRowContext(ctx, "SELECT created_at FROM unicore_inbox_messages WHERE source_id='race-1' LIMIT 1").Scan(&createdAt); err != nil {
				t.Fatal(err)
			}
			const writers = 4
			var wg sync.WaitGroup
			errs := make([]error, writers)
			for i := range errs {
				wg.Add(1)
				go func(slot int) {
					defer wg.Done()
					errs[slot] = store.WithinTx(ctx, func(q sqlstore.Runner) error {
						return r.DeliverInbox(ctx, q, []string{"u1", "u2"}, "system", "race-1", fmt.Sprintf("标题-%d", slot), "更新正文", "")
					})
				}(i)
			}
			wg.Wait()
			for slot, err := range errs {
				if err != nil {
					t.Fatalf("concurrent delivery %d: %v", slot, err)
				}
			}
			if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE type='system' AND source_id='race-1'"); got != 2 {
				t.Fatalf("want one row per recipient, got %d", got)
			}
			var title string
			var readAt, refreshedCreatedAt int64
			if err = store.DB.QueryRowContext(ctx, "SELECT title,read_at,created_at FROM unicore_inbox_messages WHERE source_id='race-1' AND recipient_id='u1'").Scan(&title, &readAt, &refreshedCreatedAt); err != nil {
				t.Fatal(err)
			}
			if !strings.HasPrefix(title, "标题-") {
				t.Fatalf("content was not refreshed: %q", title)
			}
			if readAt == 0 || refreshedCreatedAt != createdAt {
				t.Fatalf("read_at=%d created_at=%d not preserved (seeded %d)", readAt, refreshedCreatedAt, createdAt)
			}

			// From-zero same-source race with controlled interleaving: the
			// first transaction inserts and stays uncommitted while the second
			// blocks on the dedupe constraint, then converges on the update
			// path once the first commits. The retired check-then-retry
			// implementation failed this exact sequence with 25P02 (Postgres)
			// and repeated 1062 (MySQL REPEATABLE READ).
			testFromZeroConcurrentDelivery(t, ctx, store, r, tc.dialect)

			// Distinct (recipient_id,type,source_id) triples that shared the
			// retired pipe-concatenation MySQL key must never update each
			// other's rows.
			testDistinctTriplesStayIndependent(t, ctx, store, r)

			// A statement failure after earlier inserts rolls back the whole
			// batch inside the caller's transaction.
			testBatchFailureRollsBack(t, ctx, store, r)

			// Empty source IDs stay independent: the dedupe constraint does
			// not apply, so concurrent batches must each add their own copy.
			wg = sync.WaitGroup{}
			errs = make([]error, writers)
			for i := range errs {
				wg.Add(1)
				go func(slot int) {
					defer wg.Done()
					errs[slot] = store.WithinTx(ctx, func(q sqlstore.Runner) error {
						return r.DeliverInbox(ctx, q, []string{"u1"}, "notice", "", "独立", "独立正文", "")
					})
				}(i)
			}
			wg.Wait()
			for slot, err := range errs {
				if err != nil {
					t.Fatalf("independent delivery %d: %v", slot, err)
				}
			}
			if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE type='notice' AND source_id='' AND recipient_id='u1'"); got != writers {
				t.Fatalf("empty source must stay independent, got %d rows", got)
			}
		})
	}
}

// testFromZeroConcurrentDelivery pins the race ordering: transaction one
// inserts the same-source batch and holds it uncommitted until transaction
// two waits on it in PostgreSQL and MySQL. SQLite runs the writers serially.
func testFromZeroConcurrentDelivery(t *testing.T, ctx context.Context, store *sqlstore.Store, r *Repository, dialect string) {
	t.Helper()
	tx1, err := store.DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx1.Rollback()

	sessionQuery := map[string]string{
		"postgres": "SELECT pg_backend_pid()",
		"mysql":    "SELECT CONNECTION_ID()",
	}[dialect]
	var blocker int64
	if sessionQuery != "" {
		if err := tx1.QueryRowContext(ctx, sessionQuery).Scan(&blocker); err != nil {
			t.Fatal(err)
		}
	}
	if err = r.DeliverInbox(ctx, tx1, []string{"u1", "u2"}, "system", "zero-1", "first", "first body", ""); err != nil {
		t.Fatal(err)
	}

	writerCtx, cancelWriter := context.WithTimeout(ctx, 30*time.Second)
	defer cancelWriter()
	started := make(chan int64, 1)
	done := make(chan error, 1)
	go func() {
		done <- store.WithinTx(writerCtx, func(q sqlstore.Runner) error {
			var waiter int64
			if sessionQuery != "" {
				if err := q.QueryRowContext(writerCtx, sessionQuery).Scan(&waiter); err != nil {
					return fmt.Errorf("identify second transaction: %w", err)
				}
				started <- waiter
			}
			return r.DeliverInbox(writerCtx, q, []string{"u1", "u2"}, "system", "zero-1", "second", "second body", "")
		})
	}()

	if sessionQuery != "" {
		select {
		case waiter := <-started:
			waitForBlockedWriter(t, writerCtx, store, blocker, waiter)
		case err := <-done:
			t.Fatalf("second writer finished before reporting its session: %v", err)
		case <-writerCtx.Done():
			t.Fatalf("second writer did not start: %v", writerCtx.Err())
		}
	}
	if err = tx1.Commit(); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("same-source delivery did not converge: %v", err)
		}
	case <-writerCtx.Done():
		t.Fatalf("second writer did not finish: %v", writerCtx.Err())
	}
	if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE type='system' AND source_id='zero-1'"); got != 2 {
		t.Fatalf("want one row per recipient after the controlled race, got %d", got)
	}
	var winner string
	if err = store.DB.QueryRowContext(ctx, "SELECT title FROM unicore_inbox_messages WHERE source_id='zero-1' AND recipient_id='u1'").Scan(&winner); err != nil {
		t.Fatal(err)
	}
	if winner != "second" {
		t.Fatalf("converged row took the insert path instead of the update path: %q", winner)
	}
}

// Wait for these two transactions to contend. SQLite serializes these
// transactions on one connection and does not expose a lock-wait view.
// MySQL can report the requesting thread on both sides of data_lock_waits.
// Match the engine transaction IDs to the connections through INNODB_TRX.
func waitForBlockedWriter(t *testing.T, ctx context.Context, store *sqlstore.Store, blocker, waiter int64) {
	t.Helper()
	query := map[string]string{
		"postgres": "SELECT CAST(? AS integer) = ANY(pg_blocking_pids(CAST(? AS integer)))",
		"mysql": `SELECT EXISTS (
			SELECT 1 FROM performance_schema.data_lock_waits AS waits
			JOIN information_schema.INNODB_TRX AS blocker ON blocker.trx_id = waits.BLOCKING_ENGINE_TRANSACTION_ID
			JOIN information_schema.INNODB_TRX AS waiter ON waiter.trx_id = waits.REQUESTING_ENGINE_TRANSACTION_ID
			WHERE blocker.trx_mysql_thread_id = ? AND waiter.trx_mysql_thread_id = ?
		)`,
	}[store.Dialect]
	waitCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	ticker := time.NewTicker(25 * time.Millisecond)
	defer ticker.Stop()
	for {
		var blocked bool
		if err := store.Row(waitCtx, store.DB, query, blocker, waiter).Scan(&blocked); err != nil {
			t.Fatalf("inspect %s delivery lock wait: %v", store.Dialect, err)
		}
		if blocked {
			return
		}
		select {
		case <-waitCtx.Done():
			t.Fatalf("%s session %d never waited on session %d: %v", store.Dialect, waiter, blocker, waitCtx.Err())
		case <-ticker.C:
		}
	}
}

// testDistinctTriplesStayIndependent pins the platform@3 fix: the two triples
// below shared the retired MySQL pipe-concatenation key "a|b|t|s", so the
// second delivery silently overwrote the first row's content instead of
// adding its own row.
func testDistinctTriplesStayIndependent(t *testing.T, ctx context.Context, store *sqlstore.Store, r *Repository) {
	t.Helper()
	if err := r.DeliverInbox(ctx, store.DB, []string{"a|b"}, "t", "s", "left", "left body", ""); err != nil {
		t.Fatal(err)
	}
	if err := r.DeliverInbox(ctx, store.DB, []string{"a"}, "b|t", "s", "right", "right body", ""); err != nil {
		t.Fatal(err)
	}
	title := func(recipient string) string {
		t.Helper()
		var got string
		if err := r.Store.Row(ctx, store.DB, "SELECT title FROM unicore_inbox_messages WHERE recipient_id=? AND type IN ('t','b|t') AND source_id='s'", recipient).Scan(&got); err != nil {
			t.Fatal(err)
		}
		return got
	}
	if got := title("a|b"); got != "left" {
		t.Fatalf("distinct triple was overwritten by the second delivery: %q", got)
	}
	if got := title("a"); got != "right" {
		t.Fatalf("distinct triple lost its own row: %q", got)
	}
	if err := r.DeliverInbox(ctx, store.DB, []string{"a|b"}, "t", "s", "left-2", "left body 2", ""); err != nil {
		t.Fatal(err)
	}
	if got := title("a|b"); got != "left-2" {
		t.Fatalf("stable-source refresh failed: %q", got)
	}
	if got := title("a"); got != "right" {
		t.Fatalf("refreshing one triple touched the other: %q", got)
	}
	// An empty-source row whose id matches the non-empty ("a","t","s") key
	// shape must coexist with that triple: empty sources sit outside the
	// unique key (NULL), while the retired draft mapped them to their id and
	// died with 1062 during the @2 to @3 rebuild.
	if _, err := store.Exec(ctx, store.DB, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('01:a|01:t|01:s','crafted','t','','crafted','crafted body','',13)"); err != nil {
		t.Fatal(err)
	}
	if err := r.DeliverInbox(ctx, store.DB, []string{"a"}, "t", "s", "encoded", "encoded body", ""); err != nil {
		t.Fatal(err)
	}
	if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='01:a|01:t|01:s' AND title='crafted'"); got != 1 {
		t.Fatalf("empty-source row with overlapping id was lost or rewritten, got %d", got)
	}
	var encoded string
	if err := r.Store.Row(ctx, store.DB, "SELECT title FROM unicore_inbox_messages WHERE recipient_id=? AND type=? AND source_id=?", "a", "t", "s").Scan(&encoded); err != nil || encoded != "encoded" {
		t.Fatalf("encoded triple delivery: %q %v", encoded, err)
	}
	// MySQL's per-field ai_ci key keeps platform@1/@2 equivalence: a source
	// differing only by a combining accent refreshes the original row with its
	// id and read state intact. The exact-comparison dialects store it as a
	// second independent row.
	if err := r.DeliverInbox(ctx, store.DB, []string{"accent-user"}, "t", "e", "accent one", "accent body", ""); err != nil {
		t.Fatal(err)
	}
	var originalID string
	if err := r.Store.Row(ctx, store.DB, "SELECT id FROM unicore_inbox_messages WHERE recipient_id=? AND type=? AND source_id=?", "accent-user", "t", "e").Scan(&originalID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Exec(ctx, store.DB, "UPDATE unicore_inbox_messages SET read_at=42 WHERE id=?", originalID); err != nil {
		t.Fatal(err)
	}
	if err := r.DeliverInbox(ctx, store.DB, []string{"accent-user"}, "t", "e\u0301", "accent two", "accent body", ""); err != nil {
		t.Fatal(err)
	}
	if r.Store.Dialect == "mysql" {
		if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE recipient_id='accent-user' AND type='t'"); got != 1 {
			t.Fatalf("accent-equivalent source split into %d rows", got)
		}
		var id string
		var readAt int64
		if err := r.Store.Row(ctx, store.DB, "SELECT id,read_at FROM unicore_inbox_messages WHERE recipient_id=? AND type=?", "accent-user", "t").Scan(&id, &readAt); err != nil || id != originalID || readAt != 42 {
			t.Fatalf("accent refresh lost the original row identity: id=%q read_at=%d %v", id, readAt, err)
		}
	} else if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE recipient_id='accent-user' AND type='t'"); got != 2 {
		t.Fatalf("exact dialects must store the accent variant independently, got %d rows", got)
	}
}

// failingRunner delegates to the transaction and fails one chosen statement,
// which keeps the batch-rollback scenario deterministic on every dialect.
type failingRunner struct {
	sqlstore.Runner
	calls  int
	failAt int
}

func (f *failingRunner) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	f.calls++
	if f.calls == f.failAt {
		return nil, errors.New("injected statement failure")
	}
	return f.Runner.ExecContext(ctx, query, args...)
}

func testBatchFailureRollsBack(t *testing.T, ctx context.Context, store *sqlstore.Store, r *Repository) {
	t.Helper()
	err := store.WithinTx(ctx, func(q sqlstore.Runner) error {
		return r.DeliverInbox(ctx, &failingRunner{Runner: q, failAt: 3}, []string{"rb-1", "rb-2", "rb-3"}, "system", "rb-source", "rolled", "back", "")
	})
	if err == nil {
		t.Fatal("injected statement failure did not surface")
	}
	if got := r.countInbox(t, store, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE type='system' AND source_id='rb-source'"); got != 0 {
		t.Fatalf("earlier batch writes survived the failure, got %d rows", got)
	}
}

func (r *Repository) countInbox(t *testing.T, store *sqlstore.Store, query string) int {
	t.Helper()
	var got int
	if err := store.DB.QueryRowContext(context.Background(), query).Scan(&got); err != nil {
		t.Fatal(err)
	}
	return got
}

// disposableDatabase creates a randomly named database on the DSN's server so
// a run owns its whole schema and drops it afterwards; the configured DSN only
// contributes credentials and connectivity, never a shared database name.
func disposableDatabase(t *testing.T, dialect, dsn string) string {
	t.Helper()
	suffix := make([]byte, 4)
	if _, err := rand.Read(suffix); err != nil {
		t.Fatal(err)
	}
	name := "inbox_race_" + hex.EncodeToString(suffix)
	switch dialect {
	case "postgres":
		u, err := url.Parse(dsn)
		if err != nil {
			t.Fatalf("parse postgres DSN: %v", err)
		}
		admin := *u
		admin.Path = "/postgres"
		adminDB, err := sql.Open("pgx", admin.String())
		if err != nil {
			t.Fatal(err)
		}
		if _, err = adminDB.ExecContext(t.Context(), "CREATE DATABASE "+name); err != nil {
			adminDB.Close()
			t.Fatalf("create disposable postgres database: %v", err)
		}
		u.Path = "/" + name
		t.Cleanup(func() {
			if _, err := adminDB.ExecContext(context.Background(), "DROP DATABASE "+name); err != nil {
				t.Logf("drop disposable database %s: %v", name, err)
			}
			adminDB.Close()
		})
		return u.String()
	case "mysql":
		cfg, err := mysql.ParseDSN(dsn)
		if err != nil {
			t.Fatalf("parse mysql DSN: %v", err)
		}
		server := *cfg
		server.DBName = ""
		adminDB, err := sql.Open("mysql", server.FormatDSN())
		if err != nil {
			t.Fatal(err)
		}
		if _, err = adminDB.ExecContext(t.Context(), "CREATE DATABASE `"+name+"`"); err != nil {
			adminDB.Close()
			t.Fatalf("create disposable mysql database: %v", err)
		}
		cfg.DBName = name
		t.Cleanup(func() {
			if _, err := adminDB.ExecContext(context.Background(), "DROP DATABASE `"+name+"`"); err != nil {
				t.Logf("drop disposable database %s: %v", name, err)
			}
			adminDB.Close()
		})
		return cfg.FormatDSN()
	default:
		t.Fatalf("no disposable database support for %s", dialect)
		return ""
	}
}
