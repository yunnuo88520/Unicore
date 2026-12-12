// Author: yunnuo <ymz@ebox.vip>
// Description: Scoped, read-only explanation of the complete account's current authorization.
package platformsql

import (
	"context"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

func (r *Repository) UserAccess(ctx context.Context, id, actorID string) (contracts.UserAccess, error) {
	result := contracts.UserAccess{Roles: []contracts.Role{}, Scopes: []contracts.UserAccessScope{}}
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return result, err
	}
	actor, err := r.actor(ctx, tx, actorID, "users:read")
	if err != nil {
		return result, err
	}
	if !platform.Has(actor, "roles:read") || !platform.OperationAllowed(actor, "userAccess") {
		return result, platform.ErrForbidden
	}
	scope, err := r.dataScope(ctx, tx, actor, "users:read")
	if err != nil {
		return result, err
	}
	if !scope.Contains(id) {
		return result, platform.ErrForbidden
	}
	result.User, err = r.user(ctx, tx, id)
	if err != nil {
		return result, err
	}
	for _, roleID := range result.User.Roles {
		role, err := r.role(ctx, tx, roleID)
		if err != nil {
			return result, err
		}
		result.Roles = append(result.Roles, role)
	}
	// Actor checks above preserve PAT binding. This projection explains the target
	// account, including when it is the same account as the restricted actor.
	targetCtx := platform.WithTokenRole(ctx, "", "")
	for _, point := range result.User.Permissions {
		scope, err := r.resolveDataScope(targetCtx, tx, result.User, point, false)
		if err != nil {
			return result, err
		}
		departments := scope.DepartmentIDs
		if departments == nil {
			departments = []string{}
		}
		result.Scopes = append(result.Scopes, contracts.UserAccessScope{Permission: point, All: scope.All, DepartmentIds: departments})
	}
	result.LoginAllowed = result.User.Status == "active"
	if result.User.DepartmentID != nil && *result.User.DepartmentID != "" {
		allowed, err := r.departmentEffectiveEnabled(ctx, tx, *result.User.DepartmentID)
		if err != nil {
			return result, err
		}
		result.LoginAllowed = result.LoginAllowed && allowed
	}
	navigation, err := r.readNavigation(ctx, tx)
	if err != nil {
		return result, err
	}
	result.UserNavigation = platform.NavigationFor(navigation, result.User, "user")
	result.AdministratorNavigation = platform.NavigationFor(navigation, result.User, "administrator")
	return result, tx.Commit()
}
