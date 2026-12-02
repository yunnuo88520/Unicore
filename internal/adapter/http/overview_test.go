//go:build !no_notes

// Author: yunnuo <ymz@ebox.vip>
// Description: Summary endpoints enforce super-only governance and exact note ownership.
package httpadapter

import (
	"net/http"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
)

func TestOverviewHTTPBoundaries(t *testing.T) {
	f := newTokenHTTP(t)
	tokenData[any](t, f.request(http.MethodGet, "/admin/dashboard", nil, "", "", false), 401)
	tokenData[any](t, f.request(http.MethodGet, "/admin/dashboard", nil, "", f.userRaw, false), 403)
	tokenData[contracts.Dashboard](t, f.request(http.MethodGet, "/admin/dashboard?days=30", nil, "", f.adminRaw, false), 200)
	tokenData[any](t, f.request(http.MethodGet, "/admin/dashboard?days=8", nil, "", f.adminRaw, false), 400)
	// Legacy explicit API grants must never bypass the new super-admin policy.
	db, _, _, _ := f.manager.Services()
	if _, err := db.DB.Exec("INSERT INTO unicore_roles(id,name,realm,version) VALUES('overview-operator','Operator','administrator',1)"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec("INSERT INTO unicore_role_permissions(role_id,permission_id) VALUES('overview-operator','admin:access')"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.DB.Exec("INSERT INTO unicore_role_operations(role_id,operation_id) VALUES('overview-operator','adminDashboard')"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(t.Context(), db.DB, "INSERT INTO unicore_user_roles(user_id,role_id) VALUES(?,'overview-operator')", f.user.ID); err != nil {
		t.Fatal(err)
	}
	tokenData[any](t, f.request(http.MethodGet, "/admin/dashboard", nil, "", f.userRaw, false), 403)
	tokenData[contracts.NoteEntry](t, f.request(http.MethodPost, "/notes", contracts.NoteInput{Title: "Member owned", Body: "private", Status: "open"}, "", f.userRaw, true), 200)
	tokenData[contracts.NoteEntry](t, f.request(http.MethodPost, "/notes", contracts.NoteInput{Title: "Admin owned", Body: "secret", Status: "open"}, "", f.adminRaw, true), 200)
	result := f.request(http.MethodGet, "/notes/overview?days=7", nil, "", f.userRaw, false)
	overview := tokenData[contracts.NoteOverview](t, result, 200)
	if overview.Total != 1 || overview.Created != 1 || len(overview.Recent) != 1 || overview.Recent[0].Title != "Member owned" || strings.Contains(result.Body.String(), "private") || strings.Contains(result.Body.String(), "secret") {
		t.Fatal("overview leaks", result.Body.String())
	}
	tokenData[any](t, f.request(http.MethodGet, "/notes/overview?days=365", nil, "", f.userRaw, false), 400)
	tokenData[any](t, f.request(http.MethodGet, "/notes/overview", nil, "", "", false), 401)
}
