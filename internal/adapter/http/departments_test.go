// Author: yunnuo <ymz@ebox.vip>
// Description: HTTP department profile boundary: response fields, sibling-code
// conflict mapping and the disabled-parent rejection code.
package httpadapter

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
)

func TestDepartmentProfileHTTPBoundary(t *testing.T) {
	_, request := actionRouter(t)
	adminCookie, adminCSRF := actionInstall(t, request)

	w := request("POST", "/api/v1/admin/departments", map[string]any{
		"name": "总部", "code": "hq", "leader_name": "张明", "description": "集团总部", "sort": 7,
	}, adminCookie, adminCSRF)
	if w.Code != http.StatusOK {
		t.Fatal("create root", w.Code, w.Body.String())
	}
	var rootResponse contracts.DepartmentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &rootResponse); err != nil {
		t.Fatal(err)
	}
	root := rootResponse.Data
	if root.ID == "" || root.Code != "HQ" || !root.Enabled || root.LeaderName != "张明" ||
		root.Description != "集团总部" || root.Sort != 7 || root.MemberCount != 0 || root.ParentID != nil {
		t.Fatalf("root profile payload: %+v", root)
	}

	w = request("POST", "/api/v1/admin/departments", map[string]any{
		"name": "研发中心", "code": "RD", "parent_id": root.ID,
	}, adminCookie, adminCSRF)
	if w.Code != http.StatusOK {
		t.Fatal("create child", w.Code, w.Body.String())
	}
	var childResponse contracts.DepartmentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &childResponse); err != nil {
		t.Fatal(err)
	}
	if childResponse.Data.ParentID == nil || *childResponse.Data.ParentID != root.ID {
		t.Fatal("child parent missing", childResponse.Data.ParentID)
	}

	// A sibling duplicate is a profile conflict, not a generic validation error.
	w = request("POST", "/api/v1/admin/departments", map[string]any{
		"name": "重复编码", "code": "rd", "parent_id": root.ID,
	}, adminCookie, adminCSRF)
	if w.Code != http.StatusConflict {
		t.Fatal("sibling code conflict", w.Code, w.Body.String())
	}
	var conflict contracts.ErrorResponse
	if err := json.Unmarshal(w.Body.Bytes(), &conflict); err != nil || conflict.Code != "DEPARTMENT_CODE_CONFLICT" {
		t.Fatal("sibling code error code", conflict.Code, w.Body.String(), err)
	}

	// Disabling the parent makes the subtree unavailable for new children and
	// members; the HTTP layer carries the dedicated disabled-department code.
	w = request("PUT", "/api/v1/admin/departments/"+root.ID, map[string]any{"version": 1,
		"name": "总部", "code": "HQ", "enabled": false,
	}, adminCookie, adminCSRF)
	if w.Code != http.StatusOK {
		t.Fatal("disable root", w.Code, w.Body.String())
	}
	var disabled contracts.DepartmentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &disabled); err != nil || disabled.Data.Enabled {
		t.Fatal("disabled root payload", w.Body.String(), err)
	}
	w = request("POST", "/api/v1/admin/departments", map[string]any{
		"name": "停用下级", "code": "RD-OPS", "parent_id": root.ID,
	}, adminCookie, adminCSRF)
	if w.Code != http.StatusBadRequest {
		t.Fatal("create under disabled parent", w.Code, w.Body.String())
	}
	var rejected contracts.ErrorResponse
	if err := json.Unmarshal(w.Body.Bytes(), &rejected); err != nil || rejected.Code != "DEPARTMENT_DISABLED" {
		t.Fatal("disabled department error code", rejected.Code, w.Body.String(), err)
	}
}

// The selector is a separate minimal directory: organization editors can use it
// without users:read, and losing its operation grant makes it inaccessible.
func TestDepartmentLeaderAccountsHTTP(t *testing.T) {
	manager, request := actionRouter(t)
	cookie, csrf := actionInstall(t, request)
	ctx := t.Context()
	_, _, identity, _ := manager.Services()
	admin := adminUser(t, manager)
	role := actionRole(t, request, cookie, csrf, "Organization editor", "administrator", []string{"departments:read", "departments:write"})
	create := func(username string, roles ...string) contracts.User {
		t.Helper()
		input := contracts.UserCreate{Username: username, Email: username + "@example.test", Password: "test-password-strong", Role: "user"}
		if len(roles) != 0 {
			input.RoleIds = &roles
			input.Role = ""
		}
		u, err := identity.Create(ctx, input, admin.ID)
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	editor := create("org.editor", role)
	owner := create("org.owner")
	userCookie, _ := issueSession(t, manager, false, owner)
	editorCookie, editorCSRF := issueSession(t, manager, true, editor)
	path := "/api/v1/admin/departments/leader-options"
	if w := request("GET", path, nil, nil, ""); w.Code != 401 {
		t.Fatal("anonymous selector", w.Code)
	}
	if w := request("GET", path, nil, userCookie, ""); w.Code != 403 {
		t.Fatal("unauthorized selector", w.Code, w.Body.String())
	}
	if w := request("GET", "/api/v1/admin/users", nil, editorCookie, ""); w.Code != 403 {
		t.Fatal("full directory leaked", w.Code)
	}
	w := request("GET", path+"?search=org.owner&page=1", nil, editorCookie, "")
	if w.Code != 200 {
		t.Fatal("minimal selector", w.Code, w.Body.String())
	}
	var candidates contracts.DepartmentLeaderOptionsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &candidates); err != nil {
		t.Fatal(err)
	}
	if candidates.Data.Total != 1 || len(candidates.Data.Items) != 1 || candidates.Data.Items[0].ID != owner.ID {
		t.Fatal("search", w.Body.String())
	}
	for _, field := range []string{"email", "phone", "roles", "permissions", "credentials_protected", "totp_enabled"} {
		if strings.Contains(w.Body.String(), `"`+field+`"`) {
			t.Fatal("selector exposed", field)
		}
	}
	for _, query := range []string{"?page=0", "?page=bad", "?page=1000001", "?search=" + strings.Repeat("x", 129)} {
		if w := request("GET", path+query, nil, editorCookie, ""); w.Code != 400 {
			t.Fatal("invalid selector input", query, w.Code)
		}
	}
	body := map[string]any{"name": "Managed department", "leader_user_id": owner.ID}
	if w := request("POST", "/api/v1/admin/departments", body, editorCookie, ""); w.Code != 403 {
		t.Fatal("missing CSRF", w.Code)
	}
	w = request("POST", "/api/v1/admin/departments", body, editorCookie, editorCSRF)
	if w.Code != 200 {
		t.Fatal("bind leader", w.Code, w.Body.String())
	}
	var department contracts.DepartmentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &department); err != nil {
		t.Fatal(err)
	}
	d := department.Data
	if d.LeaderUserID == nil || *d.LeaderUserID != owner.ID || d.Leader == nil || d.Leader.Username != owner.Username || d.LeaderName != owner.Username {
		t.Fatal("leader projection", w.Body.String())
	}
	if got, err := identity.Store.FindAccount(ctx, owner.Username); err != nil || len(got.User.Roles) != 1 || got.User.Roles[0] != "user" || got.User.DepartmentID != nil {
		t.Fatal("responsibility changed membership or authorization", got, err)
	}
	w = request("POST", "/api/v1/admin/departments", map[string]any{"name": "Invalid leader", "leader_user_id": "nonexistent"}, editorCookie, editorCSRF)
	if w.Code != 400 || !strings.Contains(w.Body.String(), "DEPARTMENT_LEADER_INVALID") {
		t.Fatal("invalid leader", w.Code, w.Body.String())
	}
	// A candidate may be suspended after it was loaded; writes recheck state.
	if _, err := identity.Store.UpdateUser(ctx, owner.ID, contracts.UserUpdate{Version: owner.Version, Status: "disabled"}, admin.ID); err != nil {
		t.Fatal(err)
	}
	w = request("GET", path+"?search=org.owner", nil, editorCookie, "")
	if err := json.Unmarshal(w.Body.Bytes(), &candidates); err != nil || candidates.Data.Total != 0 {
		t.Fatal("inactive candidate", w.Body.String(), err)
	}
	w = request("POST", "/api/v1/admin/departments", body, editorCookie, editorCSRF)
	if w.Code != 400 || !strings.Contains(w.Body.String(), "DEPARTMENT_LEADER_INVALID") {
		t.Fatal("inactive assignment", w.Code, w.Body.String())
	}
	// Existing inactive responsibility survives unrelated edits and can be cleared.
	w = request("PUT", "/api/v1/admin/departments/"+d.ID, map[string]any{"version": d.Version, "name": d.Name, "leader_user_id": owner.ID}, editorCookie, editorCSRF)
	if w.Code != 200 {
		t.Fatal("retain inactive leader", w.Code, w.Body.String())
	}
	if err := json.Unmarshal(w.Body.Bytes(), &department); err != nil {
		t.Fatal(err)
	}
	if department.Data.Leader.Status != "disabled" {
		t.Fatal("inactive status omitted")
	}
	w = request("PUT", "/api/v1/admin/departments/"+d.ID, map[string]any{"version": department.Data.Version, "name": d.Name, "leader_user_id": ""}, editorCookie, editorCSRF)
	if w.Code != 200 {
		t.Fatal("clear leader", w.Code, w.Body.String())
	}
	department = contracts.DepartmentResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &department); err != nil || department.Data.LeaderUserID != nil || department.Data.Leader != nil || department.Data.LeaderName != "" {
		t.Fatal("clear projection", w.Body.String(), err)
	}
	// Merely holding the permission does not bypass an explicit missing grant.
	w = request("POST", "/api/v1/admin/roles", map[string]any{"name": "No leader lookup", "realm": "administrator", "permissions": []string{"departments:write"}, "operation_ids": []string{"createDepartment"}}, cookie, csrf)
	var noLookup contracts.RoleResponse
	if err := json.Unmarshal(w.Body.Bytes(), &noLookup); err != nil || w.Code != 200 {
		t.Fatal("role without lookup", w.Code, w.Body.String(), err)
	}
	limited := create("org.limited", noLookup.Data.ID)
	limitedCookie, _ := issueSession(t, manager, true, limited)
	if w := request("GET", path, nil, limitedCookie, ""); w.Code != 403 {
		t.Fatal("missing operation accepted", w.Code, w.Body.String())
	}
}
