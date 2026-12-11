// Author: yunnuo <ymz@ebox.vip>
// Description: Role catalog HTTP fields, code conflicts and the user login-method/department/status filters.
package httpadapter

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
)

func TestRoleCodeEmptyHTTP(t *testing.T) {
	_, request := actionRouter(t)
	cookie, csrf := actionInstall(t, request)
	for _, tc := range []struct {
		name string
		code any
	}{{"omitted", nil}, {"empty", ""}, {"whitespace", "   "}} {
		t.Run(tc.name, func(t *testing.T) {
			body := map[string]any{"name": "Blank code " + tc.name, "permissions": []string{}}
			if tc.code != nil {
				body["code"] = tc.code
			}
			w := request("POST", "/api/v1/admin/roles", body, cookie, csrf)
			var created contracts.RoleResponse
			if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || w.Code != 200 || !strings.HasPrefix(created.Data.Code, "ROLE-") {
				t.Fatalf("create blank role code: %d %s %v", w.Code, w.Body.String(), err)
			}
			body["version"] = created.Data.Version
			w = request("PUT", "/api/v1/admin/roles/"+created.Data.ID, body, cookie, csrf)
			var updated contracts.RoleResponse
			if err := json.Unmarshal(w.Body.Bytes(), &updated); err != nil || w.Code != 200 || updated.Data.Code != created.Data.Code || updated.Data.Version != created.Data.Version+1 {
				t.Fatalf("keep blank role code: %d %s %v", w.Code, w.Body.String(), err)
			}
			for _, code := range []string{"bad code", "-BAD", "a.b"} {
				body["code"] = code
				body["version"] = updated.Data.Version
				for _, method := range []string{"POST", "PUT"} {
					path := "/api/v1/admin/roles"
					if method == "PUT" {
						path += "/" + created.Data.ID
					}
					if w = request(method, path, body, cookie, csrf); w.Code != 400 {
						t.Fatalf("invalid nonempty code %q %s: %d %s", code, method, w.Code, w.Body.String())
					}
				}
			}
		})
	}
}

// TestRoleCatalogHTTPAndUserFilters pins the operator-facing contract: role
// metadata survives the wire, duplicate codes map to their dedicated error,
// status toggles preserve grants and the account list reports derived login
// methods plus the server-side department/status/login filters.
func TestRoleCatalogHTTPAndUserFilters(t *testing.T) {
	_, request := actionRouter(t)
	adminCookie, adminCSRF := actionInstall(t, request)

	w := request("POST", "/api/v1/admin/roles", map[string]any{
		"name": "审计运营", "code": "audit_ops", "description": "只读审计", "sort": 7,
		"permissions": []string{"notes:access"},
	}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("role create", w.Code, w.Body.String())
	}
	var created contracts.RoleResponse
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	role := created.Data
	if role.Code != "AUDIT_OPS" || role.Description != "只读审计" || role.Sort != 7 || !role.Enabled || role.CreatedAt == 0 || role.UpdatedAt == 0 {
		t.Fatalf("role catalog fields: %+v", role)
	}
	if w = request("POST", "/api/v1/admin/roles", map[string]any{
		"name": "另一个审计", "code": "audit_ops", "permissions": []string{},
	}, adminCookie, adminCSRF); w.Code != 409 {
		t.Fatalf("duplicate role code status: %d %s", w.Code, w.Body.String())
	}
	var conflict contracts.ErrorResponse
	if err := json.Unmarshal(w.Body.Bytes(), &conflict); err != nil || conflict.Code != "ROLE_CODE_CONFLICT" {
		t.Fatalf("duplicate role code body: %s %v", w.Body.String(), err)
	}

	// The status toggle is a normal versioned role update; it keeps the stored
	// grants and members while stopping the role's permission contribution.
	w = request("PUT", "/api/v1/admin/roles/"+role.ID, map[string]any{
		"name": role.Name, "code": role.Code, "description": role.Description, "sort": role.Sort,
		"enabled": false, "version": role.Version, "permissions": role.Permissions,
		"data_scope": role.DataScope, "department_ids": role.DepartmentIds,
		"menu_ids": role.MenuIds, "action_ids": role.ActionIds, "operation_ids": role.OperationIds,
	}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("role disable", w.Code, w.Body.String())
	}
	var disabled contracts.RoleResponse
	if err := json.Unmarshal(w.Body.Bytes(), &disabled); err != nil || disabled.Data.Enabled || disabled.Data.Version != role.Version+1 {
		t.Fatalf("disabled role echo: %s %v", w.Body.String(), err)
	}
	w = request("GET", "/api/v1/admin/users/role-options", nil, adminCookie, "")
	if w.Code != 200 {
		t.Fatal("role options", w.Code, w.Body.String())
	}
	var options contracts.RoleOptionsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &options); err != nil {
		t.Fatal(err)
	}
	for _, option := range options.Data.Items {
		if option.ID == role.ID && option.Assignable {
			t.Fatal("disabled role option assignable")
		}
	}

	// Fresh accounts carry the derived path, not a fabricated provisioning
	// source. Enterprise-only filtering excludes them truthfully.
	w = request("POST", "/api/v1/admin/users", map[string]any{
		"username": "login-path-member", "email": "login-path-member@example.test", "password": "test-password-strong", "role": "user",
	}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("user create", w.Code, w.Body.String())
	}
	var user contracts.UserResponse
	if err := json.Unmarshal(w.Body.Bytes(), &user); err != nil {
		t.Fatal(err)
	}
	if user.Data.LoginMethods == nil || len(*user.Data.LoginMethods) != 1 || (*user.Data.LoginMethods)[0] != "local_password" {
		t.Fatalf("login methods: %+v", user.Data.LoginMethods)
	}
	if user.Data.CredentialsProtected == nil || *user.Data.CredentialsProtected {
		t.Fatalf("ordinary account credential protection: %+v", user.Data)
	}
	type listCase struct {
		path  string
		total int
	}
	for _, tc := range []listCase{
		{"/api/v1/admin/users?search=login-path-member&login_method=local_password", 1},
		{"/api/v1/admin/users?search=login-path-member&login_method=enterprise_sso", 0},
		{"/api/v1/admin/users?search=login-path-member&login_method=invalid", 400},
	} {
		w = request("GET", tc.path, nil, adminCookie, "")
		if tc.total == 400 {
			if w.Code != 400 {
				t.Fatalf("%s: %d %s", tc.path, w.Code, w.Body.String())
			}
			continue
		}
		var list contracts.UserListResponse
		if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || w.Code != 200 || list.Data.Total != tc.total {
			t.Fatalf("%s: %d total=%d %v %s", tc.path, w.Code, list.Data.Total, err, w.Body.String())
		}
	}

	// Department and status filters are server-side, so pagination and totals
	// stay coherent beyond the current page.
	w = request("POST", "/api/v1/admin/departments", map[string]any{"name": "筛选部", "code": "FILTER"}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("department create", w.Code, w.Body.String())
	}
	var department contracts.DepartmentResponse
	if err := json.Unmarshal(w.Body.Bytes(), &department); err != nil {
		t.Fatal(err)
	}
	w = request("POST", "/api/v1/admin/users", map[string]any{
		"username": "dept-scope-member", "email": "dept-scope-member@example.test", "password": "test-password-strong",
		"role": "user", "department_id": department.Data.ID,
	}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("department user create", w.Code, w.Body.String())
	}
	w = request("GET", "/api/v1/admin/users?search=dept-scope-member&department_id="+department.Data.ID, nil, adminCookie, "")
	var departmentList contracts.UserListResponse
	if err := json.Unmarshal(w.Body.Bytes(), &departmentList); err != nil || w.Code != 200 || departmentList.Data.Total != 1 {
		t.Fatalf("department filter: %d %+v %v %s", w.Code, departmentList.Data, err, w.Body.String())
	}
	w = request("PATCH", "/api/v1/admin/users/"+user.Data.ID, contracts.UserUpdate{Version: 1, Status: "disabled"}, adminCookie, adminCSRF)
	if w.Code != 200 {
		t.Fatal("user disable", w.Code, w.Body.String())
	}
	w = request("GET", "/api/v1/admin/users?search=login-path-member&status=disabled", nil, adminCookie, "")
	var disabledList contracts.UserListResponse
	if err := json.Unmarshal(w.Body.Bytes(), &disabledList); err != nil || w.Code != 200 || disabledList.Data.Total != 1 {
		t.Fatalf("status filter: %d %+v %v %s", w.Code, disabledList.Data, err, w.Body.String())
	}
	w = request("GET", "/api/v1/admin/users?search=login-path-member&status=active", nil, adminCookie, "")
	var activeList contracts.UserListResponse
	if err := json.Unmarshal(w.Body.Bytes(), &activeList); err != nil || w.Code != 200 || activeList.Data.Total != 0 {
		t.Fatalf("active filter: %d %+v %v %s", w.Code, activeList.Data, err, w.Body.String())
	}
}
