// Author: yunnuo <ymz@ebox.vip>
// Description: Recovery-account invariants shared by account and organization mutations.
package platformsql

import (
	"context"
	"database/sql"

	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/platform"
)

type recoveryAdminCount struct{ enabled, local int }

// Callers hold LockInstallation. Count actual login eligibility, including all
// department ancestors, rather than only the stored account status.
func (r *Repository) recoveryAdmins(ctx context.Context, q sqlstore.Runner) (recoveryAdminCount, error) {
	rows, err := r.Store.Rows(ctx, q, "SELECT u.department_id,u.password_hash FROM unicore_users u JOIN unicore_user_roles ur ON ur.user_id=u.id WHERE ur.role_id='super_admin' AND u.status='active'")
	if err != nil {
		return recoveryAdminCount{}, err
	}
	type candidate struct {
		department sql.NullString
		password   string
	}
	candidates := []candidate{}
	for rows.Next() {
		var c candidate
		if err = rows.Scan(&c.department, &c.password); err != nil {
			rows.Close()
			return recoveryAdminCount{}, err
		}
		candidates = append(candidates, c)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return recoveryAdminCount{}, err
	}
	result := recoveryAdminCount{}
	for _, c := range candidates {
		if c.department.Valid && c.department.String != "" {
			allowed, err := r.departmentEffectiveEnabled(ctx, q, c.department.String)
			if err != nil {
				return result, err
			}
			if !allowed {
				continue
			}
		}
		result.enabled++
		if c.password != "" {
			result.local++
		}
	}
	return result, nil
}

func (r *Repository) preserveRecoveryAdmins(ctx context.Context, q sqlstore.Runner, before recoveryAdminCount) error {
	after, err := r.recoveryAdmins(ctx, q)
	if err != nil {
		return err
	}
	if (before.enabled > 0 && after.enabled == 0) || (before.local > 0 && after.local == 0) {
		return platform.ErrLastAdmin
	}
	return nil
}

// Department authority must not become an indirect way to disable a protected
// super administrator, even when another recovery account would remain.
func (r *Repository) protectDepartmentAdmins(ctx context.Context, q sqlstore.Runner, id string) error {
	ids, err := r.subtreeDepartmentsWith(ctx, q, id)
	if err != nil {
		return err
	}
	for _, department := range ids {
		var count int
		if err = r.Store.Row(ctx, q, "SELECT COUNT(*) FROM unicore_users u JOIN unicore_user_roles ur ON ur.user_id=u.id WHERE ur.role_id='super_admin' AND u.department_id=?", department).Scan(&count); err != nil {
			return err
		}
		if count > 0 {
			return platform.ErrForbidden
		}
	}
	return nil
}
