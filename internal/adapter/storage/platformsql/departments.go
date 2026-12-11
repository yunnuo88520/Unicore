// Author: yunnuo <ymz@ebox.vip>
// Description: Department organization tree: profile fields, code/status guards, subtree member counts and disabled-subtree session revocation.
package platformsql

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/audit"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

var departmentCodePattern = regexp.MustCompile(`^[A-Z0-9][A-Z0-9_-]*$`)

// departmentError normalizes driver uniqueness failures. Sibling codes carry a
// dedicated conflict code; sibling names keep the generic input rejection.
func departmentError(err error) error {
	if err != nil {
		message := strings.ToLower(err.Error())
		if strings.Contains(message, "sibling_code") {
			return platform.ErrDepartmentConflict
		}
		if strings.Contains(message, "unique") || strings.Contains(message, "duplicate") {
			return platform.ErrInput
		}
	}
	return err
}

func departmentEnabledInt(enabled bool) int {
	if enabled {
		return 1
	}
	return 0
}

// generatedDepartmentCode supplies a stable create fallback: the raw id is
// already unique, so a shortened uppercase form cannot collide across rows
// without also sharing the same id.
func generatedDepartmentCode(id string) string {
	value := id
	if len(value) > 20 {
		value = value[:20]
	}
	return "DEPT-" + strings.ToUpper(value)
}

func scanDepartment(row interface{ Scan(...any) error }, department *contracts.Department, direct *int) error {
	var parent sql.NullString
	var enabled int
	var leaderID, accountID, username, displayName, status sql.NullString
	args := []any{&department.ID, &department.Version, &department.Code, &department.Name, &department.LeaderName, &department.Description, &parent, &department.Sort, &enabled, &department.CreatedAt, &department.UpdatedAt, &leaderID, &accountID, &username, &displayName, &status}
	if direct != nil {
		args = append(args, direct)
	}
	if err := row.Scan(args...); err != nil {
		return err
	}
	if parent.Valid {
		department.ParentID = &parent.String
	}
	department.Enabled = enabled != 0
	if leaderID.Valid {
		department.LeaderUserID = &leaderID.String
	}
	if accountID.Valid {
		department.Leader = &contracts.DepartmentLeader{ID: accountID.String, Username: username.String, DisplayName: displayName.String, Status: status.String}
		department.LeaderName = strings.TrimSpace(displayName.String)
		if department.LeaderName == "" {
			department.LeaderName = username.String
		}
	}
	return nil
}

const departmentColumns = "d.id,d.version,d.code,d.name,d.leader_name,d.description,d.parent_id,d.sort,d.enabled,d.created_at,d.updated_at,d.leader_user_id,u.id,u.username,p.display_name,u.status"
const departmentFrom = " FROM unicore_departments d LEFT JOIN unicore_users u ON u.id=d.leader_user_id LEFT JOIN unicore_personal_accounts p ON p.user_id=u.id"

func (r *Repository) department(ctx context.Context, q sqlstore.Runner, id string) (contracts.Department, error) {
	var department contracts.Department
	err := scanDepartment(r.Store.Row(ctx, q, "SELECT "+departmentColumns+departmentFrom+" WHERE d.id=?", id), &department, nil)
	if errors.Is(err, sql.ErrNoRows) {
		return contracts.Department{}, platform.ErrInput
	}
	if err != nil {
		return contracts.Department{}, err
	}
	return department, nil
}

// ListDepartments returns the flat department table; clients assemble the tree
// from parent_id. Member counts aggregate the department and all descendants.
func (r *Repository) ListDepartments(ctx context.Context) (contracts.DepartmentList, error) {
	result := contracts.DepartmentList{Items: []contracts.Department{}}
	rows, err := r.Store.Rows(ctx, r.Store.DB, "SELECT "+departmentColumns+",(SELECT COUNT(*) FROM unicore_users members WHERE members.department_id=d.id)"+departmentFrom+" ORDER BY d.sort,d.name,d.id")
	if err != nil {
		return result, err
	}
	defer rows.Close()
	direct := []int{}
	for rows.Next() {
		var department contracts.Department
		var count int
		if err = scanDepartment(rows, &department, &count); err != nil {
			return result, err
		}
		result.Items = append(result.Items, department)
		direct = append(direct, count)
	}
	if err = rows.Err(); err != nil {
		return result, err
	}
	aggregateDepartmentMembers(result.Items, direct)
	result.Total = len(result.Items)
	return result, nil
}

// aggregateDepartmentMembers adds each department's direct member count to
// every ancestor. The depth bound mirrors the tree guards and keeps corrupted
// parent cycles finite.
func aggregateDepartmentMembers(items []contracts.Department, direct []int) {
	index := make(map[string]int, len(items))
	for i := range items {
		index[items[i].ID] = i
	}
	totals := append([]int(nil), direct...)
	for i := range items {
		cursor := items[i].ParentID
		for depth := 0; cursor != nil && depth < 64; depth++ {
			parent, ok := index[*cursor]
			if !ok {
				break
			}
			totals[parent] += direct[i]
			cursor = items[parent].ParentID
		}
	}
	for i := range items {
		items[i].MemberCount = totals[i]
	}
}

// departmentMemberCount sums users in the department and its subtree. Bounded
// batches keep the IN list below every dialect parameter limit.
func (r *Repository) departmentMemberCount(ctx context.Context, q sqlstore.Runner, id string) (int, error) {
	departments, err := r.subtreeDepartmentsWith(ctx, q, id)
	if err != nil {
		return 0, err
	}
	total := 0
	for start := 0; start < len(departments); start += 100 {
		end := start + 100
		if end > len(departments) {
			end = len(departments)
		}
		batch := departments[start:end]
		query := "SELECT COUNT(*) FROM unicore_users WHERE department_id IN (?" + strings.Repeat(",?", len(batch)-1) + ")"
		args := make([]any, 0, len(batch))
		for _, department := range batch {
			args = append(args, department)
		}
		var count int
		if err = r.Store.Row(ctx, q, query, args...).Scan(&count); err != nil {
			return 0, err
		}
		total += count
	}
	return total, nil
}

// departmentEffectiveEnabled resolves the stored status through the ancestor
// chain: disabling one department makes its whole subtree inactive without
// rewriting the descendants' own switches.
func (r *Repository) departmentEffectiveEnabled(ctx context.Context, q sqlstore.Runner, id string) (bool, error) {
	cursor := id
	seen := map[string]bool{}
	for depth := 0; cursor != ""; depth++ {
		if depth >= 64 || seen[cursor] {
			return false, platform.ErrInput
		}
		seen[cursor] = true
		var enabled int
		var parent sql.NullString
		err := r.Store.Row(ctx, q, "SELECT enabled,parent_id FROM unicore_departments WHERE id=?", cursor).Scan(&enabled, &parent)
		if errors.Is(err, sql.ErrNoRows) {
			return false, platform.ErrInput
		}
		if err != nil {
			return false, err
		}
		if enabled == 0 {
			return false, nil
		}
		if parent.Valid {
			cursor = parent.String
		} else {
			cursor = ""
		}
	}
	return true, nil
}

// requireEnabledDepartment resolves an existing department and rejects an
// effective disabled one. Login and assignment paths use it so a disabled
// subtree cannot receive new members while it can still be edited.
func (r *Repository) requireEnabledDepartment(ctx context.Context, q sqlstore.Runner, id string) (contracts.Department, error) {
	department, err := r.department(ctx, q, id)
	if err != nil {
		return contracts.Department{}, err
	}
	enabled, err := r.departmentEffectiveEnabled(ctx, q, id)
	if err != nil {
		return contracts.Department{}, err
	}
	if !enabled {
		return department, platform.ErrDepartmentDisabled
	}
	return department, nil
}

// authDepartmentAllowed keeps authentication generic: members of an effective
// disabled department fail exactly like invalid credentials, so login and
// session/token issuance do not reveal the organization state.
func (r *Repository) authDepartmentAllowed(ctx context.Context, q sqlstore.Runner, user contracts.User) error {
	if user.DepartmentID == nil || *user.DepartmentID == "" {
		return nil
	}
	enabled, err := r.departmentEffectiveEnabled(ctx, q, *user.DepartmentID)
	if err != nil {
		return err
	}
	if !enabled {
		return platform.ErrCredentials
	}
	return nil
}

// siblingTaken reports whether another department under the same parent already
// uses the name. NULL parents compare as "" to mirror the dialect indexes.
func (r *Repository) siblingTaken(ctx context.Context, q sqlstore.Runner, name string, parent *string, exclude string) (bool, error) {
	return r.siblingValueTaken(ctx, q, "name", name, parent, exclude)
}

func (r *Repository) siblingCodeTaken(ctx context.Context, q sqlstore.Runner, code string, parent *string, exclude string) (bool, error) {
	return r.siblingValueTaken(ctx, q, "code", code, parent, exclude)
}

func (r *Repository) siblingValueTaken(ctx context.Context, q sqlstore.Runner, column, value string, parent *string, exclude string) (bool, error) {
	var count int
	parentKey := ""
	if parent != nil {
		parentKey = *parent
	}
	query := "SELECT COUNT(*) FROM unicore_departments WHERE " + column + "=? AND COALESCE(parent_id,'')=?"
	args := []any{value, parentKey}
	if exclude != "" {
		query += " AND id<>?"
		args = append(args, exclude)
	}
	if err := r.Store.Row(ctx, q, query, args...).Scan(&count); err != nil {
		return false, err
	}
	return count != 0, nil
}

// sameDepartmentParent reports whether a rename-only update keeps the tree
// position; nil and the empty string both mean a root department.
func sameDepartmentParent(before *string, after *string) bool {
	if before == nil || after == nil {
		return before == nil && after == nil
	}
	return *before == *after
}

type departmentValues struct {
	code         string
	name         string
	leaderName   string
	leaderUserID *string
	description  string
	parent       *string
	sort         int
	enabled      bool
}

// validateDepartmentInput trims and bounds the profile, keeps omitted update
// fields, resolves the parent and validates sibling name/code uniqueness inside
// the caller's transaction.
func (r *Repository) validateDepartmentInput(ctx context.Context, q sqlstore.Runner, input contracts.DepartmentSaveInput, current *contracts.Department, fallbackCode string) (departmentValues, error) {
	values := departmentValues{enabled: true}
	if current != nil {
		values.code = current.Code
		values.leaderName = current.LeaderName
		values.leaderUserID = current.LeaderUserID
		if current.LeaderUserID != nil {
			values.leaderName = ""
		}
		values.description = current.Description
		values.parent = current.ParentID
		values.sort = current.Sort
		values.enabled = current.Enabled
	}
	values.name = strings.TrimSpace(input.Name)
	if values.name == "" || utf8.RuneCountInString(values.name) > 64 {
		return departmentValues{}, platform.ErrInput
	}
	if input.Code != nil && strings.TrimSpace(*input.Code) != "" {
		values.code = strings.ToUpper(strings.TrimSpace(*input.Code))
	} else if values.code == "" {
		values.code = fallbackCode
	}
	if values.code == "" || len(values.code) > 64 || !departmentCodePattern.MatchString(values.code) {
		return departmentValues{}, platform.ErrInput
	}
	if input.LeaderName != nil && values.leaderUserID == nil {
		values.leaderName = strings.TrimSpace(*input.LeaderName)
	}
	if utf8.RuneCountInString(values.leaderName) > 64 {
		return departmentValues{}, platform.ErrInput
	}
	if input.LeaderUserID != nil {
		id := strings.TrimSpace(*input.LeaderUserID)
		values.leaderUserID = nil
		values.leaderName = ""
		if id != "" {
			if len(id) > 64 {
				return departmentValues{}, platform.ErrInput
			}
			// Existing responsibility may be retained after account suspension;
			// every new assignment must reference a currently active account.
			if current == nil || current.LeaderUserID == nil || *current.LeaderUserID != id {
				var status string
				err := r.Store.Row(ctx, q, "SELECT status FROM unicore_users WHERE id=?", id).Scan(&status)
				if errors.Is(err, sql.ErrNoRows) || (err == nil && status != "active") {
					return departmentValues{}, platform.ErrDepartmentLeaderInvalid
				}
				if err != nil {
					return departmentValues{}, err
				}
			}
			values.leaderUserID = &id
		}
	}
	if input.Description != nil {
		values.description = strings.TrimSpace(*input.Description)
	}
	if utf8.RuneCountInString(values.description) > 500 {
		return departmentValues{}, platform.ErrInput
	}
	if input.Sort != nil {
		values.sort = *input.Sort
	}
	if values.sort < 0 || int64(values.sort) > 2147483647 {
		return departmentValues{}, platform.ErrInput
	}
	if input.Enabled != nil {
		values.enabled = *input.Enabled
	}
	// The contract treats an omitted parent on update as a root move, matching
	// the historical save shape; the console always sends the stored parent.
	values.parent = nil
	if input.ParentID != nil {
		parent := strings.TrimSpace(*input.ParentID)
		if parent != "" {
			if _, err := r.department(ctx, q, parent); err != nil {
				return departmentValues{}, err
			}
			values.parent = &parent
		}
	}
	parentChanged := current == nil || !sameDepartmentParent(current.ParentID, values.parent)
	if values.parent != nil && parentChanged {
		enabled, err := r.departmentEffectiveEnabled(ctx, q, *values.parent)
		if err != nil {
			return departmentValues{}, err
		}
		if !enabled {
			return departmentValues{}, platform.ErrDepartmentDisabled
		}
	}
	exclude := ""
	if current != nil {
		exclude = current.ID
	}
	taken, err := r.siblingTaken(ctx, q, values.name, values.parent, exclude)
	if err != nil {
		return departmentValues{}, err
	}
	if taken {
		return departmentValues{}, platform.ErrInput
	}
	codeTaken, err := r.siblingCodeTaken(ctx, q, values.code, values.parent, exclude)
	if err != nil {
		return departmentValues{}, err
	}
	if codeTaken {
		return departmentValues{}, platform.ErrDepartmentConflict
	}
	return values, nil
}

// CreateDepartment adds a root or child department after checking the parent,
// sibling-name and sibling-code uniqueness inside the install-locked transaction.
func (r *Repository) CreateDepartment(ctx context.Context, input contracts.DepartmentSaveInput, actor string) (contracts.Department, error) {
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.Department{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.Department{}, err
	}
	if err = r.AuthorizeAdministrator(ctx, tx, actor, "departments:write"); err != nil {
		return contracts.Department{}, err
	}
	id := sqlstore.ID()
	values, err := r.validateDepartmentInput(ctx, tx, input, nil, generatedDepartmentCode(id))
	if err != nil {
		return contracts.Department{}, err
	}
	now := time.Now().Unix()
	if _, err = r.Store.Exec(ctx, tx, "INSERT INTO unicore_departments(id,code,name,leader_name,leader_user_id,description,parent_id,sort,enabled,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)", id, values.code, values.name, values.leaderName, values.leaderUserID, values.description, values.parent, values.sort, departmentEnabledInt(values.enabled), now, now); err != nil {
		return contracts.Department{}, departmentError(err)
	}
	if err = r.audit(audit.Target(ctx, "department/"+id, "name="+values.name+"; code="+values.code+"; leader_user_id="+departmentLeaderID(values.leaderUserID)+"; sort="+strconv.Itoa(values.sort)+"; enabled="+strconv.Itoa(departmentEnabledInt(values.enabled))), tx, actor, "departments.created"); err != nil {
		return contracts.Department{}, err
	}
	department, err := r.department(ctx, tx, id)
	if err != nil {
		return contracts.Department{}, err
	}
	if department.MemberCount, err = r.departmentMemberCount(ctx, tx, id); err != nil {
		return contracts.Department{}, err
	}
	return department, tx.Commit()
}

// UpdateDepartment edits the profile, parent and status. The new parent chain
// must not pass through the department itself; disabling a department revokes
// the sessions and API credentials of every member in its subtree.
func (r *Repository) UpdateDepartment(ctx context.Context, id string, input contracts.DepartmentSaveInput, actor string) (contracts.Department, error) {
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.Department{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.Department{}, err
	}
	if err = r.AuthorizeAdministrator(ctx, tx, actor, "departments:write"); err != nil {
		return contracts.Department{}, err
	}
	before, err := r.department(ctx, tx, id)
	if err != nil {
		return contracts.Department{}, err
	}
	if input.Version == nil || *input.Version <= 0 {
		return contracts.Department{}, platform.ErrInput
	}
	if *input.Version != before.Version {
		return contracts.Department{}, platform.ErrConflict
	}
	recovery, err := r.recoveryAdmins(ctx, tx)
	if err != nil {
		return contracts.Department{}, err
	}
	values, err := r.validateDepartmentInput(ctx, tx, input, &before, "")
	if err != nil {
		return contracts.Department{}, err
	}
	if values.parent != nil {
		// Walk upwards from the new parent; reaching the department itself means
		// the move would create a cycle. The depth bound keeps a corrupted
		// self-referential table from looping forever.
		cursor := *values.parent
		seen := map[string]bool{}
		for depth := 0; cursor != ""; depth++ {
			if depth >= 64 || seen[cursor] || cursor == id {
				return contracts.Department{}, platform.ErrInput
			}
			seen[cursor] = true
			var next sql.NullString
			if err = r.Store.Row(ctx, tx, "SELECT parent_id FROM unicore_departments WHERE id=?", cursor).Scan(&next); err != nil {
				return contracts.Department{}, err
			}
			if !next.Valid {
				break
			}
			cursor = next.String
		}
	}
	if before.Enabled && !values.enabled {
		current, err := r.principalUser(ctx, tx, actor)
		if err != nil {
			return contracts.Department{}, err
		}
		if !platform.IsSuper(current) {
			if err = r.protectDepartmentAdmins(ctx, tx, id); err != nil {
				return contracts.Department{}, err
			}
		}
	}
	result, err := r.Store.Exec(ctx, tx, "UPDATE unicore_departments SET code=?,name=?,leader_name=?,leader_user_id=?,description=?,parent_id=?,sort=?,enabled=?,updated_at=?,version=version+1 WHERE id=? AND version=?", values.code, values.name, values.leaderName, values.leaderUserID, values.description, values.parent, values.sort, departmentEnabledInt(values.enabled), time.Now().Unix(), id, *input.Version)
	if err != nil {
		return contracts.Department{}, departmentError(err)
	}
	if count, err := result.RowsAffected(); err != nil {
		return contracts.Department{}, err
	} else if count != 1 {
		return contracts.Department{}, platform.ErrConflict
	}
	if err = r.preserveRecoveryAdmins(ctx, tx, recovery); err != nil {
		return contracts.Department{}, err
	}
	if !sameDepartmentParent(before.ParentID, values.parent) {
		// A move affects both old and new ancestor scopes, including custom role
		// unions. Conservatively revoke user sessions in the same transaction.
		if _, err = r.Store.Exec(ctx, tx, "DELETE FROM unicore_sessions"); err != nil {
			return contracts.Department{}, err
		}
	}
	if before.Enabled && !values.enabled {
		if err = r.revokeDepartmentMembers(ctx, tx, id); err != nil {
			return contracts.Department{}, err
		}
	}
	if err = r.audit(audit.Target(ctx, "department/"+id, "name="+values.name+"; code="+values.code+"; leader_user_id="+departmentLeaderID(values.leaderUserID)+"; sort="+strconv.Itoa(values.sort)+"; enabled="+strconv.Itoa(departmentEnabledInt(values.enabled))), tx, actor, "departments.updated"); err != nil {
		return contracts.Department{}, err
	}
	department, err := r.department(ctx, tx, id)
	if err != nil {
		return contracts.Department{}, err
	}
	if department.MemberCount, err = r.departmentMemberCount(ctx, tx, id); err != nil {
		return contracts.Department{}, err
	}
	return department, tx.Commit()
}

// revokeDepartmentMembers deletes sessions in bounded batches for users whose
// department sits in the disabled subtree; deleting the session anchor also
// invalidates every PAT and client credential that joins it.
func (r *Repository) revokeDepartmentMembers(ctx context.Context, tx *sql.Tx, id string) error {
	departments, err := r.subtreeDepartmentsWith(ctx, tx, id)
	if err != nil {
		return err
	}
	for start := 0; start < len(departments); start += 100 {
		end := start + 100
		if end > len(departments) {
			end = len(departments)
		}
		batch := departments[start:end]
		clause := "?" + strings.Repeat(",?", len(batch)-1)
		args := make([]any, 0, len(batch))
		for _, department := range batch {
			args = append(args, department)
		}
		if _, err = r.Store.Exec(ctx, tx, "DELETE FROM unicore_sessions WHERE user_id IN (SELECT id FROM unicore_users WHERE department_id IN ("+clause+"))", args...); err != nil {
			return err
		}
		if _, err = r.Store.Exec(ctx, tx, "UPDATE unicore_api_credentials SET revoked=1 WHERE kind IN ('pat','client') AND user_id IN (SELECT id FROM unicore_users WHERE department_id IN ("+clause+"))", args...); err != nil {
			return err
		}
	}
	return nil
}

// DeleteDepartment refuses departments that still have children or attached
// users, so no user silently loses their department scope anchor; the custom
// scope references of a removable department are cleaned up with it.
func (r *Repository) DeleteDepartment(ctx context.Context, id string, actor string) (contracts.Department, error) {
	before, err := r.department(ctx, r.Store.DB, id)
	if err != nil {
		return contracts.Department{}, err
	}
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.Department{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.Department{}, err
	}
	roleSnapshots, err := r.roleEditSnapshots(ctx, tx)
	if err != nil {
		return contracts.Department{}, err
	}
	if err = r.AuthorizeAdministrator(ctx, tx, actor, "departments:write"); err != nil {
		return contracts.Department{}, err
	}
	var dependent int
	if err = r.Store.Row(ctx, tx, "SELECT (SELECT COUNT(*) FROM unicore_departments WHERE parent_id=?)+(SELECT COUNT(*) FROM unicore_users WHERE department_id=?)", id, id).Scan(&dependent); err != nil {
		return contracts.Department{}, err
	}
	if dependent != 0 {
		return contracts.Department{}, platform.ErrDepartmentInUse
	}
	result, err := r.Store.Exec(ctx, tx, "DELETE FROM unicore_departments WHERE id=?", id)
	if err != nil {
		return contracts.Department{}, err
	}
	if affected, err := result.RowsAffected(); err == nil && affected == 0 {
		return contracts.Department{}, platform.ErrInput
	}
	if _, err = r.Store.Exec(ctx, tx, "DELETE FROM unicore_role_departments WHERE department_id=?", id); err != nil {
		return contracts.Department{}, err
	}
	// Custom scope references disappear with the department, so the resolved
	// data scope of every user-realm session is refreshed by revoking the
	// sessions in the same transaction; clients re-authenticate against the
	// new scope instead of caching the old one.
	if _, err = r.Store.Exec(ctx, tx, "DELETE FROM unicore_sessions"); err != nil {
		return contracts.Department{}, err
	}
	if err = r.audit(audit.Target(ctx, "department/"+id, "deleted"), tx, actor, "departments.deleted"); err != nil {
		return contracts.Department{}, err
	}
	if err = r.advanceChangedRoleVersions(ctx, tx, roleSnapshots); err != nil {
		return contracts.Department{}, err
	}
	if before.MemberCount, err = r.departmentMemberCount(ctx, tx, id); err != nil {
		return contracts.Department{}, err
	}
	return before, tx.Commit()
}

func departmentLeaderID(id *string) string {
	if id == nil {
		return ""
	}
	return *id
}

// DepartmentLeaderOptions exposes only the identities needed for global
// department governance, independently of the scoped full user directory.
func (r *Repository) DepartmentLeaderOptions(ctx context.Context, actor, search string, page int) (contracts.DepartmentLeaderOptions, error) {
	result := contracts.DepartmentLeaderOptions{Items: []contracts.DepartmentLeader{}, Page: page, PageSize: 20}
	if page < 1 || page > 1000000 || utf8.RuneCountInString(search) > 128 {
		return result, platform.ErrInput
	}
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = r.AuthorizeAdministrator(ctx, tx, actor, "departments:write"); err != nil {
		return result, err
	}
	filter := "%" + strings.ToLower(strings.TrimSpace(search)) + "%"
	from := " FROM unicore_users u LEFT JOIN unicore_personal_accounts p ON p.user_id=u.id WHERE u.status='active' AND (LOWER(u.username) LIKE ? OR LOWER(COALESCE(p.display_name,'')) LIKE ?)"
	if err = r.Store.Row(ctx, tx, "SELECT COUNT(*)"+from, filter, filter).Scan(&result.Total); err != nil {
		return result, err
	}
	rows, err := r.Store.Rows(ctx, tx, "SELECT u.id,u.username,COALESCE(p.display_name,''),u.status"+from+" ORDER BY u.username,u.id LIMIT ? OFFSET ?", filter, filter, result.PageSize, (page-1)*result.PageSize)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var user contracts.DepartmentLeader
		if err = rows.Scan(&user.ID, &user.Username, &user.DisplayName, &user.Status); err != nil {
			return result, err
		}
		result.Items = append(result.Items, user)
	}
	if err = rows.Err(); err != nil {
		return result, err
	}
	if err = rows.Close(); err != nil {
		return result, err
	}
	return result, tx.Commit()
}
