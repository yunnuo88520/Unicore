// Author: yunnuo <ymz@ebox.vip>
// Description: Revision validation, scoped access explanations and identical list/export filters through real HTTP policies.
package httpadapter

import (
	"bytes"
	"encoding/json"
	"net/url"
	"testing"

	"github.com/xuri/excelize/v2"
	"github.com/yunnuo/unicore/internal/contracts"
)

func TestIdentityRevisionHTTP(t *testing.T) {
	manager, request := actionRouter(t)
	cookie, csrf := actionInstall(t, request)
	admin := adminUser(t, manager)
	identity := manager.Identity(false)
	user, err := identity.Create(t.Context(), contracts.UserCreate{Username: "http-draft", Email: "http-draft@example.test", Password: "test-password-strong", Role: "user"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/admin/users/" + user.ID
	for _, version := range []any{nil, 0, -1, 1.5, "1"} {
		body := map[string]any{"status": "active"}
		if version != nil {
			body["version"] = version
		}
		if w := request("PATCH", path, body, cookie, csrf); w.Code != 400 {
			t.Fatalf("invalid revision %v: %d %s", version, w.Code, w.Body.String())
		}
	}
	if w := request("PATCH", path, contracts.UserUpdate{Version: user.Version, Status: "disabled"}, cookie, ""); w.Code != 403 {
		t.Fatal("missing CSRF", w.Code, w.Body.String())
	}
	if w := request("PATCH", path, contracts.UserUpdate{Version: user.Version, Status: "disabled"}, cookie, csrf); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := request("PATCH", path, contracts.UserUpdate{Version: user.Version, Status: "active"}, cookie, csrf); w.Code != 409 {
		t.Fatal("stale status overwritten", w.Code, w.Body.String())
	}
	// Read-only access still requires session, both read points, operation and scope.
	if w := request("GET", path+"/access", nil, nil, ""); w.Code != 401 {
		t.Fatal("anonymous access", w.Code)
	}
	if w := request("GET", path+"/access", nil, cookie, ""); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	for _, tc := range []struct {
		name               string
		points, operations []string
		scope              string
		want               int
	}{
		{"no-role-read", []string{"users:read"}, []string{"listUsers"}, "all", 403},
		{"no-operation", []string{"users:read", "roles:read"}, []string{"listUsers"}, "all", 403},
		{"outside-scope", []string{"users:read", "roles:read"}, []string{"userAccess"}, "self", 403},
		{"allowed", []string{"users:read", "roles:read"}, []string{"userAccess"}, "all", 200},
	} {
		role, err := identity.Store.CreateRole(t.Context(), contracts.RoleSaveInput{Name: tc.name, Permissions: tc.points, OperationIds: &tc.operations, DataScope: &tc.scope}, admin.ID)
		if err != nil {
			t.Fatal(err)
		}
		operator, err := identity.Create(t.Context(), contracts.UserCreate{Username: tc.name, Email: tc.name + "@example.test", Password: "test-password-strong", RoleIds: &[]string{role.ID}}, admin.ID)
		if err != nil {
			t.Fatal(err)
		}
		session, _ := issueSession(t, manager, false, operator)
		if w := request("GET", path+"/access", nil, session, ""); w.Code != tc.want {
			t.Fatal(tc.name, w.Code, w.Body.String())
		}
	}
}

func TestUserExportKeepsAllMemberFilters(t *testing.T) {
	manager, request := actionRouter(t)
	cookie, _ := actionInstall(t, request)
	admin := adminUser(t, manager)
	identity := manager.Identity(false)
	ctx := t.Context()
	root, err := identity.Store.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Export root"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	leaf, err := identity.Store.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Export leaf", ParentID: &root.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	role, err := identity.Store.CreateRole(ctx, contracts.RoleSaveInput{Name: "Export role", Permissions: []string{"notes:access"}}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	post, err := identity.Store.CreatePost(ctx, contracts.PostSaveInput{Code: "export", Name: "Export post"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	create := func(name string) contracts.User {
		t.Helper()
		u, err := identity.Create(ctx, contracts.UserCreate{Username: name, Email: name + "@example.test", Password: "test-password-strong", RoleIds: &[]string{role.ID}, PostIds: &[]string{post.ID}, DepartmentID: &leaf.ID}, admin.ID)
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	match := create("filter-match")
	create("filter-active")
	if _, err = identity.Store.UpdateUser(ctx, match.ID, contracts.UserUpdate{Version: match.Version, Status: "disabled"}, admin.ID); err != nil {
		t.Fatal(err)
	}
	query := url.Values{"search": {"filter-"}, "department_id": {root.ID}, "include_descendants": {"true"}, "role_id": {role.ID}, "post_id": {post.ID}, "status": {"disabled"}, "login_method": {"local_password"}}
	w := request("GET", "/api/v1/admin/users?"+query.Encode(), nil, cookie, "")
	var list contracts.UserListResponse
	if err = json.Unmarshal(w.Body.Bytes(), &list); err != nil || w.Code != 200 || list.Data.Total != 1 || list.Data.Items[0].ID != match.ID {
		t.Fatal("member filters", w.Code, w.Body.String(), err)
	}
	w = request("GET", "/api/v1/admin/users/export.xlsx?"+query.Encode(), nil, cookie, "")
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	book, err := excelize.OpenReader(bytes.NewReader(w.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	defer book.Close()
	rows, err := book.GetRows(book.GetSheetName(0))
	if err != nil || len(rows) != 2 || rows[1][0] != match.Username {
		t.Fatal("export ignored filters", rows, err)
	}
	query.Set("include_descendants", "false")
	w = request("GET", "/api/v1/admin/users?"+query.Encode(), nil, cookie, "")
	if err = json.Unmarshal(w.Body.Bytes(), &list); err != nil || list.Data.Total != 0 {
		t.Fatal("exact department included descendants", w.Body.String(), err)
	}
}
