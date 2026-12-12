// Author: yunnuo <ymz@ebox.vip>
// Description: Stale authorization drafts, usable recovery administrators and scoped effective-access explanations.
package platformsql

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

func TestIdentityDraftsRejectStaleVersions(t *testing.T) {
	ctx := t.Context()
	store, repo, admin := navigationFixture(t, ctx)
	role, err := repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "Temporary manager", Permissions: []string{"users:read"}}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	member, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "draft-member", Email: "draft-member@example.test", RoleIds: &[]string{"user", role.ID}}, "local-hash", admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	revoked, err := repo.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: member.Version, Status: "active", RoleIds: &[]string{"user"}}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: member.Version, Status: "active", RoleIds: &member.Roles, DisplayName: ptrString("Stale nickname")}, admin.ID); !errors.Is(err, platform.ErrConflict) {
		t.Fatalf("stale authorization restored: %v", err)
	}
	for _, v := range []int{0, -1} {
		if _, err = repo.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: v, Status: "disabled"}, admin.ID); !errors.Is(err, platform.ErrInput) {
			t.Fatal("invalid revision", err)
		}
	}
	persisted, err := repo.user(ctx, store.DB, member.ID)
	if err != nil || persisted.Version != revoked.Version || !slices.Equal(persisted.Roles, []string{"user"}) || text(persisted.DisplayName) != "" {
		t.Fatalf("stale mutation wrote fields: %+v %v", persisted, err)
	}
	d, err := repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Draft department"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	stopped, err := repo.UpdateDepartment(ctx, d.ID, contracts.DepartmentSaveInput{Version: &d.Version, Name: d.Name, Enabled: ptrBool(false)}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateDepartment(ctx, d.ID, contracts.DepartmentSaveInput{Version: &d.Version, Name: d.Name, Enabled: ptrBool(true), Description: ptrString("stale")}, admin.ID); !errors.Is(err, platform.ErrConflict) {
		t.Fatal("stale department enabled", err)
	}
	got, err := repo.department(ctx, store.DB, d.ID)
	if err != nil || got.Enabled || got.Version != stopped.Version || got.Description != "" {
		t.Fatal(got, err)
	}
	if _, err = repo.UpdateDepartment(ctx, d.ID, contracts.DepartmentSaveInput{Name: d.Name}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("department missing revision", err)
	}
	post, err := repo.CreatePost(ctx, contracts.PostSaveInput{Code: "draft", Name: "Draft post"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	input := contracts.PostSaveInput{Version: &post.Version, Code: post.Code, Name: post.Name, Enabled: ptrBool(false)}
	if _, err = repo.UpdatePost(ctx, post.ID, input, admin.ID); err != nil {
		t.Fatal(err)
	}
	input.Enabled = ptrBool(true)
	if _, err = repo.UpdatePost(ctx, post.ID, input, admin.ID); !errors.Is(err, platform.ErrConflict) {
		t.Fatal("stale post enabled", err)
	}
}

func TestDepartmentAndAccountMutationsPreserveUsableRecovery(t *testing.T) {
	ctx := t.Context()
	store, repo, admin := navigationFixture(t, ctx)
	root, err := repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Recovery root"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	leaf, err := repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Recovery leaf", ParentID: &root.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	admin, err = repo.UpdateUser(ctx, admin.ID, contracts.UserUpdate{Version: admin.Version, Status: "active", DepartmentID: &leaf.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	// A passwordless super administrator cannot replace local recovery.
	_, err = repo.CreateUser(ctx, contracts.UserCreate{Username: "sso-super", Email: "sso-super@example.test", RoleIds: &[]string{"super_admin"}}, "", admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = repo.CreateSession(ctx, "recovery-session", admin.ID, int(time.Now().Unix())+3600, "", true); err != nil {
		t.Fatal(err)
	}
	disable := contracts.DepartmentSaveInput{Version: &root.Version, Name: root.Name, Enabled: ptrBool(false)}
	if _, err = repo.UpdateDepartment(ctx, root.ID, disable, admin.ID); !errors.Is(err, platform.ErrLastAdmin) {
		t.Fatal("last local recovery blocked by department", err)
	}
	if _, _, err = repo.Session(ctx, "recovery-session"); err != nil {
		t.Fatal("rejected department mutation revoked session", err)
	}
	role, err := repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "Department operator", Permissions: []string{"departments:write"}}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	operator, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "department-operator", Email: "department-operator@example.test", RoleIds: &[]string{role.ID}}, "operator-hash", admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateDepartment(ctx, root.ID, disable, operator.ID); !errors.Is(err, platform.ErrForbidden) {
		t.Fatal("delegated department write disabled super", err)
	}
	backup, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "local-backup", Email: "local-backup@example.test", RoleIds: &[]string{"super_admin"}}, "backup-hash", admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateDepartment(ctx, root.ID, disable, backup.ID); err != nil {
		t.Fatal("safe subtree disable refused", err)
	}
	// A request admitted before the department was disabled must also fail
	// when its actor is rechecked inside the write transaction.
	if _, err = repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Blocked in-flight write"}, admin.ID); !errors.Is(err, platform.ErrCredentials) {
		t.Fatal("disabled-department actor retained write access", err)
	}
	// The other active super is in a disabled subtree and cannot satisfy recovery.
	if _, err = repo.UpdateUser(ctx, backup.ID, contracts.UserUpdate{Version: backup.Version, Status: "disabled"}, backup.ID); !errors.Is(err, platform.ErrLastAdmin) {
		t.Fatal("disabled-department super counted as recovery", err)
	}
	persisted, err := repo.user(ctx, store.DB, backup.ID)
	if err != nil || persisted.Status != "active" || persisted.Version != backup.Version {
		t.Fatal("failed recovery mutation wrote state", persisted, err)
	}
}

func TestEffectiveAccessUsesOnlyRelevantEnabledRoles(t *testing.T) {
	ctx := t.Context()
	_, repo, admin := navigationFixture(t, ctx)
	broad, err := repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "Broad users", Permissions: []string{"users:read"}, DataScope: ptrString("all")}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	own, err := repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "Own notes", Permissions: []string{"notes:access"}, DataScope: ptrString("self")}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	member, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "access-member", Email: "access-member@example.test", RoleIds: &[]string{broad.ID, own.ID}}, "member-hash", admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	access, err := repo.UserAccess(ctx, member.ID, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, scope := range access.Scopes {
		if scope.Permission == "notes:access" {
			found = true
			if scope.All || len(scope.DepartmentIds) != 0 {
				t.Fatal("unrelated scope widened notes", scope)
			}
		}
	}
	if !found || !access.LoginAllowed || len(access.Roles) != 2 {
		t.Fatal(access)
	}
	if _, err = repo.UpdateRole(ctx, broad.ID, contracts.RoleSaveInput{Version: &broad.Version, Name: broad.Name, Permissions: broad.Permissions, Enabled: ptrBool(false)}, admin.ID); err != nil {
		t.Fatal(err)
	}
	access, err = repo.UserAccess(ctx, member.ID, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if slices.Contains(access.User.Permissions, "users:read") {
		t.Fatal("disabled role grants remain effective")
	}
	// The target is a full account resource; the requesting PAT must still hold
	// both read points in its single bound role and the target's users:read scope.
	if _, err = repo.UserAccess(platform.WithTokenRole(ctx, member.ID, own.ID), member.ID, member.ID); !errors.Is(err, platform.ErrForbidden) {
		t.Fatal("PAT re-expanded actor", err)
	}
}
