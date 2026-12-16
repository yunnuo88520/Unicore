// Author: yunnuo <ymz@ebox.vip>
// Description: Module preset role seeding: create-missing-only, operator edits respected, deterministic rejections.
package platformsql

import (
	"slices"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

// TestEnsureRolesSeedsOnceAndRespectsEdits pins the issue #162 seeding
// contract: a module declaration writes its role exactly once with points,
// unlocked operations and the declared scope; later runs never rewrite the
// row, and genuinely new declarations join without touching existing roles.
func TestEnsureRolesSeedsOnceAndRespectsEdits(t *testing.T) {
	ctx := t.Context()
	store, repo, owner := navigationFixture(t, ctx)
	seeds := []RoleSeed{{
		ID: "dept_admin", Code: "DEPT_ADMIN", Name: "部门管理员", Description: "管理部门资源",
		Realm: "user", DataScope: platform.ScopeDeptBelow, Sort: 3,
		Permissions: []string{"notes:access"},
	}}
	if err := repo.EnsureRoles(ctx, seeds); err != nil {
		t.Fatal("seed", err)
	}
	role, err := repo.role(ctx, store.DB, "dept_admin")
	if err != nil || !slices.Equal(role.Permissions, []string{"notes:access"}) || role.DataScope != platform.ScopeDeptBelow || role.Code != "DEPT_ADMIN" || role.Sort != 3 || !role.Enabled {
		t.Fatalf("seeded role: %+v %v", role, err)
	}
	if len(role.OperationIds) == 0 {
		t.Fatal("seeded operations missing")
	}
	// Operator edits survive the next seeding run unchanged.
	version := currentRoleVersion(t, ctx, repo, "dept_admin")
	renamed, err := repo.UpdateRole(ctx, "dept_admin", contracts.RoleSaveInput{Name: "资产管理员", Version: version, Permissions: []string{}}, owner.ID)
	if err != nil {
		t.Fatal("edit", err)
	}
	if err = repo.EnsureRoles(ctx, seeds); err != nil {
		t.Fatal("reseed", err)
	}
	after, err := repo.role(ctx, store.DB, "dept_admin")
	if err != nil || after.Name != "资产管理员" || len(after.Permissions) != 0 || after.Version != renamed.Version {
		t.Fatalf("reseed rewrote operator edits: %+v %v", after, err)
	}
	// A new declaration joins existing roles without touching them.
	if err = repo.EnsureRoles(ctx, append(slices.Clone(seeds), RoleSeed{ID: "auditor", Name: "审计员", Realm: "administrator", Permissions: []string{"logs:read"}})); err != nil {
		t.Fatal("second seed", err)
	}
	added, err := repo.role(ctx, store.DB, "auditor")
	if err != nil || added.Realm != "administrator" || added.Code != "AUDITOR" {
		t.Fatalf("second seed: %+v %v", added, err)
	}
}

// TestEnsureRolesRejectsInvalidSeeds keeps every rejection deterministic:
// definitions and the catalogue ship in one binary, so a bad declaration is a
// build-level bug and must fail the startup instead of seeding a partial role.
func TestEnsureRolesRejectsInvalidSeeds(t *testing.T) {
	ctx := t.Context()
	_, repo, _ := navigationFixture(t, ctx)
	for _, seed := range []RoleSeed{
		{ID: "user", Name: "保留标识"},
		{ID: "", Name: "空标识"},
		{ID: "valid_id", Name: " "},
		{ID: "valid_id", Name: "未知域", Realm: "guest"},
		{ID: "valid_id", Name: "自定义范围", DataScope: platform.ScopeCustom},
		{ID: "valid_id", Name: "非法编码", Code: "bad code"},
		{ID: "valid_id", Name: "保留点", Permissions: []string{"roles:write"}},
		{ID: "valid_id", Name: "未知点", Permissions: []string{"not-in-catalogue"}},
	} {
		if err := repo.EnsureRoles(ctx, []RoleSeed{seed}); err == nil {
			t.Fatalf("invalid seed accepted: %+v", seed)
		}
	}
	var count int
	if err := repo.Store.Row(ctx, repo.Store.DB, "SELECT COUNT(*) FROM unicore_roles WHERE id='valid_id'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("rejected seed left rows: %d %v", count, err)
	}
}
