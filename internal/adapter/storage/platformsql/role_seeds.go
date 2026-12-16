// Author: yunnuo <ymz@ebox.vip>
// Description: Module-provided preset roles: create-missing-only seeding under the installation lock.
package platformsql

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yunnuo/unicore/internal/audit"
	"github.com/yunnuo/unicore/internal/platform"
)

// RoleSeed is one module-declared preset role, mapped from
// module.RoleDefinition by the install manager.
type RoleSeed struct {
	ID          string
	Code        string
	Name        string
	Description string
	Realm       string
	DataScope   string
	Sort        int
	Permissions []string
}

// validateRoleSeed re-checks the declaration at seed time: the storage layer
// never trusts a caller outside the module registry, and same-binary
// definitions make every rejection deterministic.
func validateRoleSeed(seed RoleSeed) error {
	if seed.ID == "" || len(seed.ID) > 64 || seed.ID == "super_admin" || seed.ID == "user" {
		return platform.ErrInput
	}
	if strings.TrimSpace(seed.Name) == "" {
		return platform.ErrInput
	}
	if seed.Code != "" {
		if err := validateRoleCode(normalizeRoleCode(seed.Code)); err != nil {
			return err
		}
	}
	if utf8.RuneCountInString(seed.Description) > 500 {
		return platform.ErrInput
	}
	realm := seed.Realm
	if realm == "" {
		realm = "user"
	}
	if realm != "user" && realm != "administrator" {
		return platform.ErrInput
	}
	switch seed.DataScope {
	case "", platform.ScopeAll, platform.ScopeDept, platform.ScopeDeptBelow, platform.ScopeSelf:
	default:
		return platform.ErrInput
	}
	if seed.Sort < 0 || int64(seed.Sort) > 2147483647 {
		return platform.ErrInput
	}
	return nil
}

// EnsureRoles creates module-provided preset roles the instance has never
// seen. Existing rows are never rewritten: operator edits survive restarts
// and upgrades, and no startup widens an existing role (ADR-0050, issue
// #162). A seed writes the declared permission points, the delegable
// operations those points unlock (mirroring the builtin user role's install
// default) and the declared data scope; menu, button and further API grants
// stay operator decisions.
func (r *Repository) EnsureRoles(ctx context.Context, seeds []RoleSeed) error {
	if len(seeds) == 0 {
		return nil
	}
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return err
	}
	for _, seed := range seeds {
		if err = r.ensureRoleSeed(ctx, tx, seed); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *Repository) ensureRoleSeed(ctx context.Context, tx *sql.Tx, seed RoleSeed) error {
	if err := validateRoleSeed(seed); err != nil {
		return fmt.Errorf("role seed %q: %w", seed.ID, err)
	}
	for _, permission := range seed.Permissions {
		if !platform.CatalogPermission(permission) || platform.SuperOnlyPermission(permission) {
			return fmt.Errorf("role seed %q grants %q outside the assignable catalogue", seed.ID, permission)
		}
	}
	var exists int
	if err := r.Store.Row(ctx, tx, "SELECT COUNT(*) FROM unicore_roles WHERE id=?", seed.ID).Scan(&exists); err != nil {
		return err
	}
	if exists != 0 {
		return nil
	}
	realm := seed.Realm
	if realm == "" {
		realm = "user"
	}
	scope := seed.DataScope
	if scope == "" {
		scope = platform.ScopeSelf
	}
	code := seed.Code
	if code == "" {
		code = normalizeRoleCode(seed.ID)
	}
	if err := validateRoleCode(code); err != nil {
		return fmt.Errorf("role seed %q: %w", seed.ID, err)
	}
	if taken, err := r.roleCodeTaken(ctx, tx, code, ""); err != nil {
		return err
	} else if taken {
		// A custom role already owns the code; the generated fallback keeps
		// the seed deterministic instead of failing the whole startup.
		code = generatedRoleCode(seed.ID)
	}
	now := time.Now().Unix()
	if _, err := r.Store.Exec(ctx, tx, "INSERT INTO unicore_roles(id,code,name,realm,data_scope,description,sort,enabled,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)", seed.ID, code, seed.Name, realm, scope, seed.Description, seed.Sort, 1, now, now); err != nil {
		return roleError(err)
	}
	for _, permission := range seed.Permissions {
		if _, err := r.Store.Exec(ctx, tx, "INSERT INTO unicore_permissions(id) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM unicore_permissions WHERE id=?)", permission, permission); err != nil {
			return err
		}
		if _, err := r.Store.Exec(ctx, tx, "INSERT INTO unicore_role_permissions(role_id,permission_id) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM unicore_role_permissions WHERE role_id=? AND permission_id=?)", seed.ID, permission, seed.ID, permission); err != nil {
			return err
		}
	}
	for _, operation := range platform.DefaultOperations(realm, seed.Permissions) {
		if _, err := r.Store.Exec(ctx, tx, "INSERT INTO unicore_role_operations(role_id,operation_id) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM unicore_role_operations WHERE role_id=? AND operation_id=?)", seed.ID, operation, seed.ID, operation); err != nil {
			return err
		}
	}
	return r.audit(audit.Target(ctx, "role/"+seed.ID, "module seed; code="+code+"; realm="+realm+"; data_scope="+scope+"; permissions="+strings.Join(seed.Permissions, ",")), tx, "system", "roles.seeded")
}
