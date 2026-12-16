// Author: yunnuo <ymz@ebox.vip>
// Description: Role catalog profile invariants, disabled-role revocation and the platform@4→@5 backfill on every dialect.
package platformsql

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/migrations/catalogdata"
	"github.com/yunnuo/unicore/migrations/runner"
)

// TestRoleCatalogMetadataAndStatus pins the catalog fields, code conflict,
// disabled-role permission projection, session revocation and assignment
// boundaries. Disabled roles retain their stored grants for the editor but
// cannot grant access, be newly assigned or back a PAT/MCP role.
func TestRoleCatalogMetadataAndStatus(t *testing.T) {
	ctx := t.Context()
	_, repo, owner := navigationFixture(t, ctx)
	code := "AUDITORS"
	description := "只读审计"
	sortValue := 7
	all := platform.ScopeAll
	role, err := repo.CreateRole(ctx, contracts.RoleSaveInput{
		Name: "审计员", Code: &code, Description: &description, Sort: &sortValue,
		DataScope: &all, Permissions: []string{"notes:access"},
	}, owner.ID)
	if err != nil {
		t.Fatal("create role", err)
	}
	if role.Code != "AUDITORS" || role.Description != "只读审计" || role.Sort != 7 || !role.Enabled || role.CreatedAt == 0 || role.UpdatedAt == 0 {
		t.Fatalf("catalog projection: %+v", role)
	}
	if _, err = repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "重复编码", Code: &code, Permissions: []string{}}, owner.ID); !errors.Is(err, platform.ErrRoleConflict) {
		t.Fatalf("duplicate code: %v", err)
	}
	badCode := "bad code"
	if _, err = repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "非法编码", Code: &badCode, Permissions: []string{}}, owner.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatalf("invalid code: %v", err)
	}
	fallback, err := repo.CreateRole(ctx, contracts.RoleSaveInput{Name: "自动编码", Permissions: []string{}}, owner.ID)
	if err != nil || !strings.HasPrefix(fallback.Code, "ROLE-") {
		t.Fatalf("generated code: %+v %v", fallback, err)
	}

	member, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "role-status-member", Email: "role-status@example.test", RoleIds: &[]string{role.ID}}, "hash", owner.ID)
	if err != nil {
		t.Fatal("member create", err)
	}
	if !platform.Has(member, "notes:access") {
		t.Fatal("role grant missing before disable")
	}
	source := platform.Hash("role-status-source")
	if err = repo.CreateSession(ctx, source, member.ID, int(time.Now().Add(time.Hour).Unix()), "", false); err != nil {
		t.Fatal("source session", err)
	}
	credential := platform.APICredential{ID: platform.Token(), UserID: member.ID, Kind: "pat", Name: "status", SessionHash: platform.Hash("role-status-pat"), RoleID: role.ID, CreatedAt: int(time.Now().Unix())}
	if _, err = repo.CreatePersonalToken(ctx, source, credential); err != nil {
		t.Fatal("pat before disable", err)
	}

	scopeBefore, err := repo.DataScope(ctx, member, "notes:access")
	if err != nil || !scopeBefore.All {
		t.Fatalf("scope before disable: %+v %v", scopeBefore, err)
	}
	disabled := false
	after, err := repo.UpdateRole(ctx, role.ID, contracts.RoleSaveInput{Name: role.Name, Version: &role.Version, Permissions: role.Permissions, Enabled: &disabled}, owner.ID)
	if err != nil || after.Enabled {
		t.Fatalf("disable role: %+v %v", after, err)
	}
	var sessions int
	if err = repo.Store.Row(ctx, repo.Store.DB, "SELECT COUNT(*) FROM unicore_sessions WHERE user_id=?", member.ID).Scan(&sessions); err != nil || sessions != 0 {
		t.Fatalf("member sessions after disable: %d %v", sessions, err)
	}
	refreshed, err := repo.user(ctx, repo.Store.DB, member.ID)
	if err != nil {
		t.Fatal("reload member", err)
	}
	if platform.Has(refreshed, "notes:access") {
		t.Fatal("disabled role still grants permission")
	}
	if len(refreshed.Roles) != 1 || refreshed.Roles[0] != role.ID {
		t.Fatalf("membership lost during disable: %v", refreshed.Roles)
	}
	if scopeAfter, err := repo.DataScope(ctx, refreshed, "notes:access"); err != nil || scopeAfter.All {
		t.Fatalf("scope after disable: %+v %v", scopeAfter, err)
	}
	if _, err = repo.GrantActor(ctx, member.ID, role.ID); !errors.Is(err, platform.ErrCredentials) {
		t.Fatalf("disabled role backed an MCP actor: %v", err)
	}
	options, err := repo.RoleOptions(ctx, owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, option := range options.Items {
		if option.ID == role.ID && option.Assignable {
			t.Fatal("disabled role marked assignable")
		}
	}
	if _, err = repo.CreateUser(ctx, contracts.UserCreate{Username: "new-disabled", Email: "new-disabled@example.test", RoleIds: &[]string{role.ID}}, "hash", owner.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatalf("new assignment of disabled role: %v", err)
	}
	// Retaining an existing disabled membership stays possible so editors can
	// update other fields and later clear it or wait for re-enable.
	if _, err = repo.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repo, ctx, "users", member.ID), Status: "active", RoleIds: &[]string{role.ID}}, owner.ID); err != nil {
		t.Fatal("retain disabled membership", err)
	}
	// PAT issuance against a disabled role is refused even when the account
	// still has a valid browser session.
	disabledSource := platform.Hash("role-status-source-disabled")
	if err = repo.CreateSession(ctx, disabledSource, member.ID, int(time.Now().Add(time.Hour).Unix()), "", false); err != nil {
		t.Fatal("source session after disable", err)
	}
	if _, err = repo.CreatePersonalToken(ctx, disabledSource, platform.APICredential{ID: platform.Token(), UserID: member.ID, Kind: "pat", Name: "disabled", SessionHash: platform.Hash("role-status-pat-disabled"), RoleID: role.ID, CreatedAt: int(time.Now().Unix())}); !errors.Is(err, platform.ErrForbidden) {
		t.Fatalf("disabled role backed a PAT: %v", err)
	}
	// Re-enabling restores the grants without rebuilding the membership.
	enabled := true
	reenabled, err := repo.UpdateRole(ctx, role.ID, contracts.RoleSaveInput{Name: role.Name, Version: &after.Version, Permissions: role.Permissions, Enabled: &enabled}, owner.ID)
	if err != nil || !reenabled.Enabled {
		t.Fatalf("enable role: %+v %v", reenabled, err)
	}
	restored, err := repo.user(ctx, repo.Store.DB, member.ID)
	if err != nil || !platform.Has(restored, "notes:access") {
		t.Fatalf("re-enabled role grants: %+v %v", restored, err)
	}
	if scopeRestored, err := repo.DataScope(ctx, restored, "notes:access"); err != nil || !scopeRestored.All {
		t.Fatalf("scope after enable: %+v %v", scopeRestored, err)
	}
	if _, err = repo.GrantActor(ctx, member.ID, role.ID); err != nil {
		t.Fatal("re-enabled MCP actor", err)
	}
	if _, err = repo.CreateUser(ctx, contracts.UserCreate{Username: "new-enabled", Email: "new-enabled@example.test", RoleIds: &[]string{role.ID}}, "hash", owner.ID); err != nil {
		t.Fatal("new assignment after enable", err)
	}
	// Builtin roles keep their enabled state even when an editor submits false.
	userRole, err := repo.role(ctx, repo.Store.DB, "user")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateRole(ctx, "user", contracts.RoleSaveInput{Name: "user", Version: &userRole.Version, Permissions: userRole.Permissions, Enabled: &disabled}, owner.ID); !errors.Is(err, platform.ErrForbidden) {
		t.Fatalf("builtin role disabled: %v", err)
	}
}

// Renaming the registration role changes its label without changing identity,
// grants or the builtin restrictions. Startup must keep the chosen label.
func TestBuiltinUserRoleRename(t *testing.T) {
	ctx := t.Context()
	store, repo, owner := navigationFixture(t, ctx)
	if err := repo.EnsureNavigation(ctx); err != nil {
		t.Fatal(err)
	}
	before, err := repo.role(ctx, store.DB, "user")
	if err != nil {
		t.Fatal(err)
	}
	after, err := repo.UpdateRole(ctx, "user", contracts.RoleSaveInput{Name: "普通成员", Version: &before.Version, Permissions: before.Permissions}, owner.ID)
	if err != nil {
		t.Fatal("rename user role", err)
	}
	if after.Name != "普通成员" || after.Code != before.Code || !after.Enabled || !after.Builtin || after.DataScope != platform.ScopeSelf || after.Version != before.Version+1 || !slices.Equal(after.Permissions, before.Permissions) || !slices.Equal(after.OperationIds, before.OperationIds) || !slices.Equal(after.MenuIds, before.MenuIds) || !slices.Equal(after.ActionIds, before.ActionIds) {
		t.Fatalf("rename changed protected fields or lost grants: %+v", after)
	}
	for _, mutate := range []func(*contracts.RoleSaveInput){
		func(input *contracts.RoleSaveInput) { code := "MEMBER"; input.Code = &code },
		func(input *contracts.RoleSaveInput) { enabled := false; input.Enabled = &enabled },
		func(input *contracts.RoleSaveInput) { input.Permissions = []string{"users:read"} },
	} {
		input := contracts.RoleSaveInput{Name: after.Name, Version: &after.Version, Permissions: after.Permissions}
		mutate(&input)
		if _, err := repo.UpdateRole(ctx, "user", input, owner.ID); !errors.Is(err, platform.ErrForbidden) {
			t.Fatalf("rename bypassed builtin restrictions: %v", err)
		}
	}
	restarted := &Repository{Store: store}
	if err := restarted.EnsurePermissions(ctx); err != nil {
		t.Fatal(err)
	}
	if err := restarted.EnsureNavigation(ctx); err != nil {
		t.Fatal(err)
	}
	member, err := restarted.CreateUser(ctx, contracts.UserCreate{Username: "renamed-member", Email: "renamed-member@example.test", Role: "user"}, "hash", owner.ID)
	if err != nil || !slices.Equal(member.Roles, []string{"user"}) || member.RoleNames == nil || !slices.Equal(*member.RoleNames, []string{"普通成员"}) {
		t.Fatalf("default membership did not keep renamed label: %+v %v", member, err)
	}
	options, err := restarted.RoleOptions(ctx, owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, option := range options.Items {
		if option.ID == "user" && option.Name != after.Name {
			t.Fatalf("role option lost renamed label: %+v", option)
		}
	}
}

// TestBuiltinUserRoleDataScope pins the registration role's data scope as an
// operator decision (issue #162): a roles:write actor may widen it to any
// stored scope, custom departments persist, unknown ones stay rejected and a
// scope change revokes member sessions exactly like custom roles.
func TestBuiltinUserRoleDataScope(t *testing.T) {
	ctx := t.Context()
	store, repo, owner := navigationFixture(t, ctx)
	root, err := repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "研发部"}, owner.ID)
	if err != nil {
		t.Fatal("department", err)
	}
	member, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "scope-member", Email: "scope-member@example.test", Role: "user"}, "hash", owner.ID)
	if err != nil {
		t.Fatal("member", err)
	}
	if err = repo.CreateSession(ctx, platform.Hash("scope-member-session"), member.ID, int(time.Now().Add(time.Hour).Unix()), "", false); err != nil {
		t.Fatal("session", err)
	}
	dept := platform.ScopeDept
	after, err := repo.UpdateRole(ctx, "user", contracts.RoleSaveInput{Name: "user", Version: currentRoleVersion(t, ctx, repo, "user"), Permissions: []string{"notes:access"}, DataScope: &dept}, owner.ID)
	if err != nil || !after.Builtin || after.DataScope != platform.ScopeDept {
		t.Fatalf("widen user scope: %+v %v", after, err)
	}
	var sessions int
	if err = repo.Store.Row(ctx, repo.Store.DB, "SELECT COUNT(*) FROM unicore_sessions WHERE user_id=?", member.ID).Scan(&sessions); err != nil || sessions != 0 {
		t.Fatalf("sessions after scope change: %d %v", sessions, err)
	}
	custom := platform.ScopeCustom
	if _, err = repo.UpdateRole(ctx, "user", contracts.RoleSaveInput{Name: "user", Version: currentRoleVersion(t, ctx, repo, "user"), Permissions: []string{"notes:access"}, DataScope: &custom, DepartmentIds: &[]string{root.ID}}, owner.ID); err != nil {
		t.Fatal("custom scope", err)
	}
	stored, err := repo.role(ctx, store.DB, "user")
	if err != nil || stored.DataScope != platform.ScopeCustom || !slices.Equal(stored.DepartmentIds, []string{root.ID}) {
		t.Fatalf("custom scope persisted: %+v %v", stored, err)
	}
	unknown := contracts.RoleSaveInput{Name: "user", Version: currentRoleVersion(t, ctx, repo, "user"), Permissions: []string{"notes:access"}, DataScope: &custom, DepartmentIds: &[]string{"missing-department"}}
	if _, err = repo.UpdateRole(ctx, "user", unknown, owner.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatalf("unknown custom department accepted: %v", err)
	}
}

// TestRoleProfileBackfillsLegacyRows upgrades a platform@4 schema with existing
// roles: every row gets a stable code, enabled=1 and timestamps, the existing
// grants/version survive and the global code index starts enforcing.
func TestRoleProfileBackfillsLegacyRows(t *testing.T) {
	for _, dialect := range []string{"sqlite", "postgres", "mysql"} {
		t.Run(dialect, func(t *testing.T) {
			dsn := os.Getenv("UNICORE_TEST_" + map[string]string{"postgres": "POSTGRES_DSN", "mysql": "MYSQL_DSN"}[dialect])
			if dialect != "sqlite" && dsn == "" {
				t.Skip("isolated DB DSN not provided")
			}
			ctx := context.Background()
			store, err := webdb.Open(ctx, dialect, dsn, filepath.Join(t.TempDir(), "test.db"))
			if err != nil {
				t.Fatal(err)
			}
			if count, err := store.TableCount(ctx); err != nil || count != 0 {
				t.Fatalf("test database must be empty: %d %v", count, err)
			}
			dropAllObjects(ctx, t, store)
			legacy := catalogdata.Catalog
			legacy.Namespaces = append([]catalogdata.Namespace(nil), legacy.Namespaces...)
			for i := range legacy.Namespaces {
				if legacy.Namespaces[i].Id != "platform" {
					continue
				}
				namespace := legacy.Namespaces[i]
				migrations := make([]catalogdata.Migration, 0, len(namespace.Migrations))
				for _, migration := range namespace.Migrations {
					if migration.Version <= 4 {
						migrations = append(migrations, migration)
					}
				}
				namespace.Migrations = migrations
				legacy.Namespaces[i] = namespace
			}
			if err = runner.ApplyDescriptor(ctx, store.DB, legacy, runner.Options{Dialect: store.Dialect, Profile: "web-platform"}); err != nil {
				t.Fatal("legacy schema", err)
			}
			tx, err := store.DB.BeginTx(ctx, nil)
			if err != nil {
				t.Fatal(err)
			}
			for _, input := range []struct {
				id, name, realm, scope string
				version                int
			}{
				{"super_admin", "super_admin", "administrator", platform.ScopeSelf, 1},
				{"user", "user", "user", platform.ScopeSelf, 1},
				{"legacy-role-id", "历史角色", "user", platform.ScopeAll, 3},
			} {
				if _, err = store.Exec(ctx, tx, "INSERT INTO unicore_roles(id,name,realm,data_scope,version) VALUES(?,?,?,?,?)", input.id, input.name, input.realm, input.scope, input.version); err != nil {
					t.Fatal("legacy role", input.id, err)
				}
			}
			if err = tx.Commit(); err != nil {
				t.Fatal(err)
			}
			if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: "web-platform"}); err != nil {
				t.Fatal("profile upgrade", err)
			}
			rows, err := store.DB.QueryContext(ctx, "SELECT id,code,enabled,created_at,version,data_scope FROM unicore_roles ORDER BY id")
			if err != nil {
				t.Fatal(err)
			}
			defer rows.Close()
			type roleRow struct {
				code, scope string
				enabled     int
				created     int
				version     int
			}
			got := map[string]roleRow{}
			for rows.Next() {
				var id string
				var row roleRow
				if err = rows.Scan(&id, &row.code, &row.enabled, &row.created, &row.version, &row.scope); err != nil {
					t.Fatal(err)
				}
				got[id] = row
			}
			if err = rows.Err(); err != nil {
				t.Fatal(err)
			}
			if got["super_admin"].code != "SUPER_ADMIN" || got["user"].code != "USER" || got["legacy-role-id"].code != "ROLE-LEGACY-ROLE-ID" {
				t.Fatalf("backfilled codes: %+v", got)
			}
			for id, row := range got {
				if row.enabled != 1 || row.created == 0 {
					t.Fatalf("backfilled status/time for %s: %+v", id, row)
				}
			}
			if got["legacy-role-id"].version != 3 || got["legacy-role-id"].scope != platform.ScopeAll {
				t.Fatalf("legacy role fields changed: %+v", got["legacy-role-id"])
			}
			_, duplicateErr := store.Exec(ctx, store.DB, "INSERT INTO unicore_roles(id,code,name,realm,data_scope,version) VALUES(?,?,?,?,?,?)", "legacy-duplicate", got["legacy-role-id"].code, "重复编码", "user", platform.ScopeSelf, 1)
			if duplicateErr == nil {
				t.Fatal("duplicate role code accepted after upgrade")
			}
			message := strings.ToLower(duplicateErr.Error())
			if !strings.Contains(message, "unique") && !strings.Contains(message, "duplicate") {
				t.Fatalf("unexpected duplicate-code error: %v", duplicateErr)
			}
			list, err := (&Repository{Store: store}).ListRoles(ctx)
			if err != nil || len(list.Items) != 3 {
				t.Fatalf("upgraded role projection: %+v %v", list, err)
			}
			for _, role := range list.Items {
				if role.Code == "" || !role.Enabled || role.CreatedAt == 0 {
					t.Fatalf("upgraded catalog row: %+v", role)
				}
			}
		})
	}
}
