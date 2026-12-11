// Author: yunnuo <ymz@ebox.vip>
// Description: HTTP department profile boundary: response fields, sibling-code
// conflict mapping and the disabled-parent rejection code.
package httpadapter

import (
	"encoding/json"
	"net/http"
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
