// Author: yunnuo <ymz@ebox.vip>
// Description: SQL identity adapter; isolated from local/Desktop storage composition.
package platformsql

import (
	"sync"

	"context"
	"database/sql"
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/audit"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/mailer"
	"github.com/yunnuo/unicore/internal/platform"
)

type Repository struct {
	Store *sqlstore.Store
	// Administrators selects the legacy management API alias, never a different account store.
	Administrators      bool
	NotificationSecrets mailer.Secrets
	// navCache memoizes the persisted navigation tree between the session
	// resolutions that re-read it on every authenticated request; the version
	// row stays the single invalidation source (every write bumps it).
	navMu      sync.Mutex
	navVersion int
	navHas     bool
	navCache   contracts.Navigation
}

func accountError(err error) error {
	if err != nil && (strings.Contains(strings.ToLower(err.Error()), "unique") || strings.Contains(strings.ToLower(err.Error()), "duplicate")) {
		return platform.ErrConflict
	}
	return err
}

// user is an account resource projection; role restrictions belong to actors,
// never the target account (including when the actor edits their own account).
func (r *Repository) user(ctx context.Context, q sqlstore.Runner, id string) (contracts.User, error) {
	return r.readUser(ctx, q, id, "")
}
func (r *Repository) principalUser(ctx context.Context, q sqlstore.Runner, id string) (contracts.User, error) {
	return r.readUser(ctx, q, id, platform.TokenRole(ctx, id))
}
func (r *Repository) readUser(ctx context.Context, q sqlstore.Runner, id, roleFilter string) (contracts.User, error) {
	user := contracts.User{Roles: []string{}, Permissions: []string{}, MenuIds: &[]string{}, ActionIds: &[]string{}, OperationIds: &[]string{}, PostIds: &[]string{}}
	query := "SELECT u.id,u.version,u.username,u.email,u.phone,u.password_hash,u.status,u.created_at,u.last_login_at,u.department_id,CASE WHEN EXISTS(SELECT 1 FROM unicore_external_identities e WHERE e.user_id=u.id) THEN 1 ELSE 0 END FROM unicore_users u WHERE u.id=?"
	var department *string
	var passwordHash string
	var linked int
	if err := r.row(ctx, q, query, id).Scan(&user.ID, &user.Version, &user.Username, &user.Email, &user.Phone, &passwordHash, &user.Status, &user.CreatedAt, &user.LastLoginAt, &department, &linked); err != nil {
		return user, err
	}
	user.DepartmentID = department
	if department != nil {
		var name string
		if err := r.row(ctx, q, "SELECT name FROM unicore_departments WHERE id=?", *department).Scan(&name); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return user, err
		}
		user.DepartmentName = &name
	}
	loginMethods := []string{}
	if passwordHash != "" {
		loginMethods = append(loginMethods, "local_password")
	}
	if linked != 0 {
		loginMethods = append(loginMethods, "enterprise_sso")
	}
	user.LoginMethods = &loginMethods
	// The account nickname lives on the personal profile row (the same field
	// the account settings page edits); accounts without a profile row fall
	// back to the username at every display point.
	var displayName string
	if err := r.row(ctx, q, "SELECT display_name FROM unicore_personal_accounts WHERE user_id=?", id).Scan(&displayName); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return user, err
	}
	user.DisplayName = &displayName
	state, err := r.personalState(ctx, q, id)
	if err != nil {
		return user, err
	}
	user.TotpEnabled = state.Secret != ""
	// One namespace-tagged scan reads the role list, catalogue names,
	// permission points, three grant tables and credential classification in
	// one round trip. The Go side keeps the exact
	// projection semantics — per-namespace dedup, catalogue-bounded permission
	// points and id ordering inside each namespace — so sessions, listings and
	// the account menu read identically.
	roleScope := "(SELECT ur.role_id FROM unicore_user_roles ur WHERE ur.user_id=? AND (?='' OR ur.role_id=?))"
	// Disabled roles keep their stored grants for the editor but contribute no
	// effective permission, menu, action or operation to a principal.
	grantScope := "(SELECT ur.role_id FROM unicore_user_roles ur JOIN unicore_roles gr ON gr.id=ur.role_id AND gr.enabled=1 WHERE ur.user_id=? AND (?='' OR ur.role_id=?))"
	merged := "SELECT 'role' AS ns, ur.role_id AS id, '' AS name FROM unicore_user_roles ur WHERE ur.user_id=? AND (?='' OR ur.role_id=?)"
	merged += " UNION ALL SELECT 'role_name', r.id, r.name FROM unicore_roles r WHERE r.id IN " + roleScope
	merged += " UNION ALL SELECT 'permission', rp.permission_id, '' FROM unicore_user_roles ur JOIN unicore_roles r ON r.id=ur.role_id AND r.enabled=1 JOIN unicore_role_permissions rp ON rp.role_id=ur.role_id WHERE ur.user_id=? AND (?='' OR ur.role_id=?)"
	merged += " UNION ALL SELECT 'menu', rm.menu_id, '' FROM unicore_role_menus rm WHERE rm.role_id IN " + grantScope
	merged += " UNION ALL SELECT 'action', ra.action_id, '' FROM unicore_role_actions ra WHERE ra.role_id IN " + grantScope
	merged += " UNION ALL SELECT 'operation', ro.operation_id, '' FROM unicore_role_operations ro WHERE ro.role_id IN " + grantScope
	// Credential protection follows the full account's stored assignments,
	// including disabled roles. This classification never supplies actor grants.
	merged += " UNION ALL SELECT 'credential', ur.role_id, COALESCE(rp.permission_id,'') FROM unicore_user_roles ur LEFT JOIN unicore_role_permissions rp ON rp.role_id=ur.role_id WHERE ur.user_id=?"
	merged += " ORDER BY ns, id"
	args := make([]any, 0, 19)
	for i := 0; i < 6; i++ {
		args = append(args, id, roleFilter, roleFilter)
	}
	args = append(args, id)
	rows, err := r.rows(ctx, q, merged, args...)
	if err != nil {
		return user, err
	}
	defer rows.Close()
	roles, permissions := []string{}, []string{}
	menuIDs, actionIDs, operationIDs := []string{}, []string{}, []string{}
	seenRoles, seenPermissions := map[string]bool{}, map[string]bool{}
	seenMenus, seenActions, seenOperations := map[string]bool{}, map[string]bool{}, map[string]bool{}
	catalogue := map[string]string{}
	protected := false
	governance := map[string]bool{}
	for _, definition := range platform.PermissionCatalog() {
		if definition.Governance {
			governance[definition.ID] = true
		}
	}
	for rows.Next() {
		var namespace, value, name string
		if err = rows.Scan(&namespace, &value, &name); err != nil {
			return user, err
		}
		switch namespace {
		case "credential":
			if value == "super_admin" || governance[name] {
				protected = true
			}
		case "role":
			if !seenRoles[value] {
				seenRoles[value] = true
				roles = append(roles, value)
			}
		case "role_name":
			catalogue[value] = name
		case "permission":
			if !seenPermissions[value] && platform.CatalogPermission(value) {
				seenPermissions[value] = true
				permissions = append(permissions, value)
			}
		case "menu":
			if !seenMenus[value] {
				seenMenus[value] = true
				menuIDs = append(menuIDs, value)
			}
		case "action":
			if !seenActions[value] {
				seenActions[value] = true
				actionIDs = append(actionIDs, value)
			}
		case "operation":
			if !seenOperations[value] {
				seenOperations[value] = true
				operationIDs = append(operationIDs, value)
			}
		}
	}
	if err = rows.Err(); err != nil {
		return user, err
	}
	// User-realm roles are data: echo the assigned user_roles rows so custom
	// roles surface in listings and sessions instead of the hardcoded builtin.
	user.Roles = roles
	if roleFilter != "" {
		if len(user.Roles) != 1 {
			return user, platform.ErrCredentials
		}
		var enabled int
		if err = r.row(ctx, q, "SELECT enabled FROM unicore_roles WHERE id=?", roleFilter).Scan(&enabled); err != nil {
			return user, err
		}
		if enabled == 0 {
			return user, platform.ErrCredentials
		}
	}
	// Display names ride parallel to the role ids so listings and the account
	// menu render catalogue names without a roles:read grant; a missing row
	// falls back to the raw id instead of hiding the assignment.
	roleNames := make([]string, len(user.Roles))
	for index, role := range user.Roles {
		roleNames[index] = catalogue[role]
		if roleNames[index] == "" {
			roleNames[index] = role
		}
	}
	user.RoleNames = &roleNames
	user.CredentialsProtected = &protected
	user.Permissions = permissions
	user.MenuIds, user.ActionIds, user.OperationIds = &menuIDs, &actionIDs, &operationIDs
	// The session projection reads stored authorization only: the permission
	// points saved with the role are the single source for API checks and the
	// DataScope row filter, so no menu or action rebind can silently widen a
	// role (ADR-0050). super_admin keeps the whole catalogue.
	if platform.IsSuper(user) {
		user.Permissions = append([]string{}, platform.Permissions()...)
	}
	posts, err := r.userPostIDs(ctx, q, id)
	if err != nil {
		return user, err
	}
	user.PostIds = &posts
	postNames := []string{}
	for _, postID := range posts {
		var name string
		if err := r.row(ctx, q, "SELECT name FROM unicore_posts WHERE id=?", postID).Scan(&name); err != nil {
			return user, err
		}
		postNames = append(postNames, name)
	}
	user.PostNames = &postNames
	return user, nil
}

func deref(ids *[]string) []string {
	if ids == nil {
		return nil
	}
	return *ids
}
func (r *Repository) FindAccount(ctx context.Context, login string) (platform.Account, error) {
	var id, hash string
	err := r.row(ctx, r.Store.DB, "SELECT id,password_hash FROM unicore_users WHERE username=? OR email=?", login, login).Scan(&id, &hash)
	if err != nil {
		return platform.Account{}, err
	}
	user, err := r.user(ctx, r.Store.DB, id)
	if err != nil {
		return platform.Account{}, err
	}
	if err = r.authDepartmentAllowed(ctx, r.Store.DB, user); err != nil {
		return platform.Account{}, err
	}
	return platform.Account{User: user, PasswordHash: hash}, nil
}

// Seed only runs inside the install transaction, before the unique installation marker is committed.
func (r *Repository) Seed(ctx context.Context, tx *sql.Tx, input contracts.UserCreate, hash string) (contracts.User, error) {
	now := time.Now().Unix()
	for _, role := range []struct {
		id, name, realm, code string
		sort                  int
	}{{"super_admin", "super_admin", "administrator", "SUPER_ADMIN", 0}, {"user", "user", "user", "USER", 1}} {
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_roles(id,code,name,realm,sort,enabled,created_at,updated_at) SELECT ?,?,?,?,?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM unicore_roles WHERE id=?)", role.id, role.code, role.name, role.realm, role.sort, now, now, role.id); err != nil {
			return contracts.User{}, err
		}
	}
	for _, permission := range platform.Permissions() {
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_permissions(id) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM unicore_permissions WHERE id=?)", permission, permission); err != nil {
			return contracts.User{}, err
		}
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_role_permissions(role_id,permission_id) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM unicore_role_permissions WHERE role_id=? AND permission_id=?)", "super_admin", permission, "super_admin", permission); err != nil {
			return contracts.User{}, err
		}
	}
	// The builtin user role starts with every assignable permission point plus
	// the delegable operations those points already unlock: the install writes
	// this explicit default once, and later startup never widens it (ADR-0050).
	assignable := []string{}
	for _, permission := range platform.PermissionCatalog() {
		if !permission.Assignable {
			continue
		}
		assignable = append(assignable, permission.ID)
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_role_permissions(role_id,permission_id) SELECT 'user',? WHERE NOT EXISTS (SELECT 1 FROM unicore_role_permissions WHERE role_id='user' AND permission_id=?)", permission.ID, permission.ID); err != nil {
			return contracts.User{}, err
		}
	}
	for _, operation := range platform.DefaultOperations("user", assignable) {
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_role_operations(role_id,operation_id) SELECT 'user',? WHERE NOT EXISTS (SELECT 1 FROM unicore_role_operations WHERE role_id='user' AND operation_id=?)", operation, operation); err != nil {
			return contracts.User{}, err
		}
	}
	return r.insert(ctx, tx, input, hash, "bootstrap")
}
func (r *Repository) insert(ctx context.Context, tx *sql.Tx, input contracts.UserCreate, hash, actor string) (contracts.User, error) {
	// Creation callers hold the installation transaction lock and CreateUser
	// validated the realm-bound role. Check each field for useful feedback,
	// retaining UNIQUE constraints for competing writers.
	for _, field := range []struct{ name, value string }{{"username", input.Username}, {"email", input.Email}} {
		var count int
		if err := r.row(ctx, tx, "SELECT COUNT(*) FROM unicore_users WHERE "+field.name+"=?", field.value).Scan(&count); err != nil {
			return contracts.User{}, err
		}
		if count != 0 {
			return contracts.User{}, &platform.AccountConflict{Field: field.name}
		}
	}
	if input.Phone != nil && *input.Phone != "" {
		var count int
		if err := r.row(ctx, tx, "SELECT COUNT(*) FROM unicore_users WHERE phone=?", *input.Phone).Scan(&count); err != nil {
			return contracts.User{}, err
		}
		if count != 0 {
			return contracts.User{}, &platform.AccountConflict{Field: "phone"}
		}
	}
	id := sqlstore.ID()
	now := time.Now().Unix()
	// Every account can belong to a department, regardless of its roles.
	values := []any{id, input.Username, input.Email, input.Phone, hash, "active", now, now, 0}
	columns := "id,username,email,phone,password_hash,status,created_at,updated_at,last_login_at"
	holders := "?,?,?,?,?,?,?,?,?"
	if input.DepartmentID != nil && *input.DepartmentID != "" {
		columns += ",department_id"
		holders += ",?"
		values = append(values, *input.DepartmentID)
	}
	if _, err := r.exec(ctx, tx, "INSERT INTO unicore_users("+columns+") VALUES("+holders+")", values...); err != nil {
		return contracts.User{}, accountError(err)
	}
	roles := []string{input.Role}
	if input.RoleIds != nil {
		roles = *input.RoleIds
	}
	for _, role := range roles {
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_user_roles(user_id,role_id) VALUES(?,?)", id, role); err != nil {
			return contracts.User{}, err
		}
	}
	// Post membership is validated and written in the account transaction.
	if input.PostIds != nil && len(*input.PostIds) > 0 {
		ids, err := r.validateUserPosts(ctx, tx, "", *input.PostIds)
		if err != nil {
			return contracts.User{}, err
		}
		if err = r.writeUserPosts(ctx, tx, id, ids); err != nil {
			return contracts.User{}, err
		}
	}
	// An initial nickname seeds the same personal profile row the account
	// settings page edits later; the row otherwise appears on first profile save.
	if input.DisplayName != nil && strings.TrimSpace(*input.DisplayName) != "" {
		if _, err := r.exec(ctx, tx, "INSERT INTO unicore_personal_accounts(user_id,display_name,totp_secret,recovery_digests,last_step,setup_secret,setup_session,setup_expires,setup_attempts) SELECT ?,?,'','',-1,'','',0,0 WHERE NOT EXISTS (SELECT 1 FROM unicore_personal_accounts WHERE user_id=?)", id, strings.TrimSpace(*input.DisplayName), id); err != nil {
			return contracts.User{}, err
		}
	}
	action := "users.created"
	if r.Administrators {
		action = "administrators.created"
	}
	if err := r.audit(audit.Target(ctx, r.roleID()+"/"+id, "roles="+strings.Join(roles, ",")+"; status=active"), tx, actor, action); err != nil {
		return contracts.User{}, err
	}
	return r.user(ctx, tx, id)
}
func (r *Repository) CreateUser(ctx context.Context, input contracts.UserCreate, hash, actor string) (contracts.User, error) {
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.User{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.User{}, err
	}
	permission := "users:create"
	if r.Administrators {
		permission = "administrators:create"
	}
	current, err := r.actor(ctx, tx, actor, permission)
	if err != nil {
		return contracts.User{}, err
	}
	roles, err := r.assignment(ctx, tx, input.Role, input.RoleIds, nil, current)
	if err != nil {
		return contracts.User{}, err
	}
	input.Role = ""
	input.RoleIds = &roles
	// Departments exist only for user accounts; a bad or effective disabled id
	// is rejected before any user row is written.
	if input.DepartmentID != nil && *input.DepartmentID != "" {
		if _, err = r.requireEnabledDepartment(ctx, tx, *input.DepartmentID); err != nil {
			return contracts.User{}, err
		}
	}
	if err = r.checkDestination(ctx, tx, current, permission, input.DepartmentID); err != nil {
		return contracts.User{}, err
	}
	user, err := r.insert(ctx, tx, input, hash, actor)
	if err != nil {
		return user, err
	}
	return user, tx.Commit()
}
func (r *Repository) UpdateUser(ctx context.Context, id string, input contracts.UserUpdate, actor string) (contracts.User, error) {
	// Omitted assignments preserve roles; role_ids replaces the entire set.
	role := ""
	if input.Role != nil {
		role = *input.Role
	}
	if input.Version <= 0 || (input.Status != "active" && input.Status != "disabled" && input.Status != "pending") {
		return contracts.User{}, platform.ErrInput
	}
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.User{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.User{}, err
	}
	permission := "users:update"
	if r.Administrators {
		permission = "administrators:update"
	}
	if _, err = r.actor(ctx, tx, actor, permission); err != nil {
		return contracts.User{}, err
	}
	before, err := r.user(ctx, tx, id)
	if errors.Is(err, sql.ErrNoRows) {
		return contracts.User{}, platform.ErrInput
	}
	if err != nil {
		return contracts.User{}, err
	}
	if input.Status == "pending" && before.Status != "pending" {
		return contracts.User{}, platform.ErrInput
	}
	current, err := r.principalUser(ctx, tx, actor)
	if err != nil {
		return contracts.User{}, err
	}
	if platform.IsSuper(before) && !platform.IsSuper(current) {
		return contracts.User{}, platform.ErrForbidden
	}
	scope, err := r.dataScope(ctx, tx, current, permission)
	if err != nil {
		return contracts.User{}, err
	}
	if !scope.Contains(id) {
		return contracts.User{}, platform.ErrForbidden
	}
	if before.Version != input.Version {
		return contracts.User{}, platform.ErrConflict
	}
	if input.DepartmentID != nil && *input.DepartmentID != text(before.DepartmentID) {
		if actor == id && !platform.IsSuper(current) {
			return contracts.User{}, platform.ErrForbidden
		}
		// A changed destination must exist and stay effectively enabled; the
		// unchanged stored department can still be edited and cleared.
		if *input.DepartmentID != "" {
			if _, err = r.requireEnabledDepartment(ctx, tx, *input.DepartmentID); err != nil {
				return contracts.User{}, err
			}
		}
		if err = r.checkDestination(ctx, tx, current, permission, input.DepartmentID); err != nil {
			return contracts.User{}, err
		}
	}
	roles, err := r.assignment(ctx, tx, role, input.RoleIds, before.Roles, current)
	if err != nil {
		return contracts.User{}, err
	}
	recovery, err := r.recoveryAdmins(ctx, tx)
	if err != nil {
		return contracts.User{}, err
	}
	// The email is a login credential: omitted keeps the address, a
	// replacement must parse and stay unique across every account.
	email := before.Email
	emailChanged := false
	if input.Email != nil {
		candidate := strings.ToLower(strings.TrimSpace(*input.Email))
		if candidate == "" || !platform.ValidEmail(candidate) {
			return contracts.User{}, platform.ErrInput
		}
		if candidate != before.Email {
			// Credential grants and their scope are additional to users:update;
			// both checks use the current actor and target inside this transaction.
			if _, err = r.credentialActor(ctx, tx, actor, before); err != nil {
				return contracts.User{}, err
			}
			var count int
			if err = r.row(ctx, tx, "SELECT COUNT(*) FROM unicore_users WHERE email=? AND id<>?", candidate, id).Scan(&count); err != nil {
				return contracts.User{}, err
			}
			if count != 0 {
				return contracts.User{}, &platform.AccountConflict{Field: "email"}
			}
			email = candidate
			emailChanged = true
		}
	}
	result, err := r.exec(ctx, tx, "UPDATE unicore_users SET status=?,email=?,updated_at=?,version=version+1 WHERE id=? AND version=?", input.Status, email, time.Now().Unix(), id, input.Version)
	if err != nil {
		return contracts.User{}, accountError(err)
	}
	if count, err := result.RowsAffected(); err != nil {
		return contracts.User{}, err
	} else if count != 1 {
		return contracts.User{}, platform.ErrConflict
	}
	// The nickname rides the personal profile row: omitted retains it, an
	// empty string clears it back to the username fallback.
	if input.DisplayName != nil {
		name := strings.TrimSpace(*input.DisplayName)
		updated, err := r.exec(ctx, tx, "UPDATE unicore_personal_accounts SET display_name=? WHERE user_id=?", name, id)
		if err != nil {
			return contracts.User{}, err
		}
		if affected, err := updated.RowsAffected(); err == nil && affected == 0 && name != "" {
			if _, err = r.exec(ctx, tx, "INSERT INTO unicore_personal_accounts(user_id,display_name,totp_secret,recovery_digests,last_step,setup_secret,setup_session,setup_expires,setup_attempts) SELECT ?,?,'','',-1,'','',0,0 WHERE NOT EXISTS (SELECT 1 FROM unicore_personal_accounts WHERE user_id=?)", id, name, id); err != nil {
				return contracts.User{}, err
			}
		}
	}
	if _, err = r.exec(ctx, tx, "DELETE FROM unicore_user_roles WHERE user_id=?", id); err != nil {
		return contracts.User{}, err
	}
	for _, assigned := range roles {
		if _, err = r.exec(ctx, tx, "INSERT INTO unicore_user_roles(user_id,role_id) VALUES(?,?)", id, assigned); err != nil {
			return contracts.User{}, err
		}
	}
	// Omitted posts preserve membership; explicit posts replace the set.
	if input.PostIds != nil {
		if _, err = r.validateUserPosts(ctx, tx, id, *input.PostIds); err != nil {
			return contracts.User{}, err
		}
		if err = r.writeUserPosts(ctx, tx, id, *input.PostIds); err != nil {
			return contracts.User{}, err
		}
	}
	// Omitted departments are retained; empty clears; a non-empty id must exist.
	if input.DepartmentID != nil {
		if *input.DepartmentID == "" {
			if _, err = r.exec(ctx, tx, "UPDATE unicore_users SET department_id=NULL,updated_at=? WHERE id=?", time.Now().Unix(), id); err != nil {
				return contracts.User{}, err
			}
		} else {
			if _, err = r.department(ctx, tx, *input.DepartmentID); err != nil {
				return contracts.User{}, err
			}
			if _, err = r.exec(ctx, tx, "UPDATE unicore_users SET department_id=?,updated_at=? WHERE id=?", *input.DepartmentID, time.Now().Unix(), id); err != nil {
				return contracts.User{}, err
			}
		}
	}
	if _, err = r.exec(ctx, tx, "DELETE FROM unicore_sessions WHERE user_id=?", id); err != nil {
		return contracts.User{}, err
	}
	if err = r.cancelTokens(ctx, tx, id, ""); err != nil {
		return contracts.User{}, err
	}
	action := "users.updated"
	if r.Administrators {
		action = "administrators.updated"
	}
	detail := "status=" + before.Status + "->" + input.Status + "; roles=" + strings.Join(before.Roles, ",") + "->" + strings.Join(roles, ",") + "; sessions=revoked"
	if emailChanged {
		detail += "; email=updated"
	}
	if input.DisplayName != nil {
		detail += "; display_name=updated"
	}
	if err = r.preserveRecoveryAdmins(ctx, tx, recovery); err != nil {
		return contracts.User{}, err
	}
	if err = r.audit(audit.Target(ctx, r.roleID()+"/"+id, detail), tx, actor, action); err != nil {
		return contracts.User{}, err
	}
	user, err := r.user(ctx, tx, id)
	if err != nil {
		return user, err
	}
	return user, tx.Commit()
}

// credentialActor checks delegated credential access without widening the
// requesting PAT's principal or narrowing the complete target account. A PAT
// cannot perform management credential changes, even against its own account.
// The caller holds the installation lock for this entire mutation.
func (r *Repository) credentialActor(ctx context.Context, tx *sql.Tx, actor string, target contracts.User) (contracts.User, error) {
	if platform.TokenRole(ctx, actor) != "" {
		return contracts.User{}, platform.ErrForbidden
	}
	current, err := r.actor(ctx, tx, actor, "users:credentials:write")
	if err != nil {
		return contracts.User{}, err
	}
	if !platform.IsSuper(current) && (target.CredentialsProtected == nil || *target.CredentialsProtected) {
		return contracts.User{}, platform.ErrForbidden
	}
	scope, err := r.dataScope(ctx, tx, current, "users:credentials:write")
	if err != nil {
		return contracts.User{}, err
	}
	if !scope.Contains(target.ID) {
		return contracts.User{}, platform.ErrForbidden
	}
	return current, nil
}

// ResetUserPassword replaces a password using the current credential grant and
// its scope, protects management targets, and revokes sessions and tokens with
// a dedicated audit action in the same transaction.
func (r *Repository) ResetUserPassword(ctx context.Context, id, hash, actor string) (contracts.User, error) {
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return contracts.User{}, err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return contracts.User{}, err
	}
	if r.Administrators {
		if _, err = r.actor(ctx, tx, actor, "administrators:update"); err != nil {
			return contracts.User{}, err
		}
	}
	before, err := r.user(ctx, tx, id)
	if errors.Is(err, sql.ErrNoRows) {
		return contracts.User{}, platform.ErrInput
	}
	if err != nil {
		return contracts.User{}, err
	}
	if _, err = r.credentialActor(ctx, tx, actor, before); err != nil {
		return contracts.User{}, err
	}
	if _, err = r.exec(ctx, tx, "UPDATE unicore_users SET password_hash=?,updated_at=? WHERE id=?", hash, time.Now().Unix(), id); err != nil {
		return contracts.User{}, err
	}
	if _, err = r.exec(ctx, tx, "DELETE FROM unicore_sessions WHERE user_id=?", id); err != nil {
		return contracts.User{}, err
	}
	if err = r.cancelTokens(ctx, tx, id, ""); err != nil {
		return contracts.User{}, err
	}
	action := "users.password.reset"
	if r.Administrators {
		action = "administrators.password.reset"
	}
	if err = r.audit(audit.Target(ctx, r.roleID()+"/"+id, "sessions=revoked"), tx, actor, action); err != nil {
		return contracts.User{}, err
	}
	user, err := r.user(ctx, tx, id)
	if err != nil {
		return contracts.User{}, err
	}
	return user, tx.Commit()
}

func (r *Repository) prepareUserListQuery(ctx context.Context, q platform.UserListQuery) (platform.UserListQuery, error) {
	if len(q.Search) > 128 || len(q.RoleID) > 64 || len(q.PostID) > 64 || len(q.DepartmentID) > 64 {
		return q, platform.ErrInput
	}
	if q.IncludeDescendants && q.DepartmentID != "" {
		ids, err := r.subtreeDepartments(ctx, q.DepartmentID)
		if err != nil {
			return q, err
		}
		q.DepartmentIDs = ids
	}
	return q, validateUserListQuery(q)
}

func validateUserListQuery(q platform.UserListQuery) error {
	if q.Page < 1 || q.Size < 1 || q.Size > 100 {
		return platform.ErrInput
	}
	switch q.Status {
	case "", "active", "pending", "disabled":
	default:
		return platform.ErrInput
	}
	switch q.LoginMethod {
	case "", "local_password", "enterprise_sso":
	default:
		return platform.ErrInput
	}
	return nil
}

// userListConditions keeps count, pages and scoped batches on the same filter
// semantics. Login methods describe currently usable credential paths; a
// dual-path account matches both single-value filters.
func userListConditions(q platform.UserListQuery) ([]string, []any) {
	filter := "%" + strings.ToLower(q.Search) + "%"
	conditions := []string{"(u.username LIKE ? OR u.email LIKE ?)"}
	args := []any{filter, filter}
	if q.PostID != "" {
		conditions = append(conditions, "EXISTS (SELECT 1 FROM unicore_user_posts p WHERE p.user_id=u.id AND p.post_id=?)")
		args = append(args, q.PostID)
	}
	if q.RoleID != "" {
		conditions = append(conditions, "EXISTS (SELECT 1 FROM unicore_user_roles ur WHERE ur.user_id=u.id AND ur.role_id=?)")
		args = append(args, q.RoleID)
	}
	if len(q.DepartmentIDs) > 0 {
		conditions = append(conditions, "u.department_id IN (?"+strings.Repeat(",?", len(q.DepartmentIDs)-1)+")")
		for _, id := range q.DepartmentIDs {
			args = append(args, id)
		}
	} else if q.DepartmentID != "" {
		conditions = append(conditions, "u.department_id=?")
		args = append(args, q.DepartmentID)
	}
	if q.Status != "" {
		conditions = append(conditions, "u.status=?")
		args = append(args, q.Status)
	}
	switch q.LoginMethod {
	case "local_password":
		conditions = append(conditions, "u.password_hash<>''")
	case "enterprise_sso":
		conditions = append(conditions, "EXISTS (SELECT 1 FROM unicore_external_identities e WHERE e.user_id=u.id)")
	}
	return conditions, args
}

// ListUsers lists the identity realm's users with the shared search and
// catalog filters.
func (r *Repository) ListUsers(ctx context.Context, q platform.UserListQuery) (contracts.UserList, error) {
	result := contracts.UserList{Items: []contracts.User{}, Page: q.Page, PageSize: q.Size}
	var filterErr error
	q, filterErr = r.prepareUserListQuery(ctx, q)
	if filterErr != nil {
		return result, filterErr
	}
	conditions, args := userListConditions(q)
	where := " WHERE " + strings.Join(conditions, " AND ")
	if err := r.row(ctx, r.Store.DB, "SELECT COUNT(*) FROM unicore_users u"+where, args...).Scan(&result.Total); err != nil {
		return result, err
	}
	pageArgs := append(append([]any{}, args...), q.Size, (q.Page-1)*q.Size)
	rows, err := r.rows(ctx, r.Store.DB, "SELECT u.id FROM unicore_users u"+where+" ORDER BY u.created_at DESC,u.id LIMIT ? OFFSET ?", pageArgs...)
	if err != nil {
		return result, err
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	rowsErr := rows.Err()
	_ = rows.Close()
	if err != nil {
		return result, err
	}
	if rowsErr != nil {
		return result, rowsErr
	}
	for _, id := range ids {
		user, err := r.user(ctx, r.Store.DB, id)
		if err != nil {
			return result, err
		}
		result.Items = append(result.Items, user)
	}
	return result, nil
}
func (r *Repository) CreateSession(ctx context.Context, hash, userID string, expires int, credentialHash string, administrator bool) error {
	tx, err := r.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = r.Store.LockInstallation(ctx, tx); err != nil {
		return err
	}
	var status, passwordHash string
	var department sql.NullString
	if err = r.row(ctx, tx, "SELECT status,password_hash,department_id FROM unicore_users WHERE id=?", userID).Scan(&status, &passwordHash, &department); err != nil {
		return err
	}
	if status != "active" || (credentialHash != "" && credentialHash != passwordHash) {
		return platform.ErrCredentials
	}
	if department.Valid {
		member := contracts.User{ID: userID, DepartmentID: &department.String}
		if err = r.authDepartmentAllowed(ctx, tx, member); err != nil {
			return err
		}
	}
	if administrator {
		user, err := r.user(ctx, tx, userID)
		if err != nil {
			return err
		}
		if !platform.HasManagementAccess(user) {
			return platform.ErrForbidden
		}
	}
	if _, err = r.exec(ctx, tx, "DELETE FROM unicore_sessions WHERE expires_at<=?", time.Now().Unix()); err != nil {
		return err
	}
	if _, err = r.exec(ctx, tx, "INSERT INTO unicore_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)", hash, userID, expires); err != nil {
		return err
	}
	if err = r.recordDevice(ctx, tx, hash, userID, 0); err != nil {
		return err
	}
	if _, err = r.exec(ctx, tx, "UPDATE unicore_users SET last_login_at=? WHERE id=?", time.Now().Unix(), userID); err != nil {
		return err
	}
	if err = r.audit(ctx, tx, userID, "auth.login"); err != nil {
		return err
	}
	return tx.Commit()
}
func (r *Repository) Session(ctx context.Context, hash string) (contracts.User, int, error) {
	s, err := r.PersonalSession(ctx, hash)
	if err != nil {
		return contracts.User{}, 0, err
	}
	if err = fullFactor(s); err != nil {
		return contracts.User{}, 0, err
	}
	if !platform.DeviceFrom(ctx).Passive {
		// Throttle the sliding-expiry touch to one write per minute: an exact
		// last_seen costs a committed write (fsync) on every authenticated
		// request, while idle timeouts count in minutes.
		if _, err = r.exec(ctx, r.Store.DB, "UPDATE unicore_session_details SET last_seen_at=? WHERE token_hash=? AND last_seen_at<?", time.Now().Unix(), hash, time.Now().Add(-time.Minute).Unix()); err != nil {
			return contracts.User{}, 0, err
		}
	}
	return s.User, s.Expires, nil
}
func (r *Repository) DeleteSession(ctx context.Context, hash string) error {
	_, err := r.exec(ctx, r.Store.DB, "DELETE FROM unicore_sessions WHERE token_hash=?", hash)
	return err
}

// assignment validates the entire set before any writes. Account editors cannot grant roles.
func (r *Repository) assignment(ctx context.Context, tx *sql.Tx, single string, ids *[]string, previous []string, actor contracts.User) ([]string, error) {
	if ids != nil && single != "" {
		return nil, platform.ErrInput
	}
	if ids == nil && single == "" {
		if previous != nil {
			return previous, nil
		}
		return []string{"user"}, nil
	}
	roles := []string{single}
	if ids != nil {
		roles = *ids
	}
	if len(roles) == 0 || len(roles) > 64 {
		return nil, platform.ErrInput
	}
	same := len(roles) == len(previous)
	old := map[string]bool{}
	for _, id := range previous {
		old[id] = true
	}
	for _, id := range roles {
		if !old[id] {
			same = false
		}
	}
	if !same && !(previous == nil && len(roles) == 1 && roles[0] == "user") && !platform.IsSuper(actor) {
		return nil, platform.ErrForbidden
	}
	seen := map[string]bool{}
	for _, id := range roles {
		if seen[id] {
			return nil, platform.ErrInput
		}
		seen[id] = true
		role, err := r.role(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		// A disabled role cannot be added; retaining an existing assignment is
		// allowed so editors can clear it or keep the historical link.
		if !role.Enabled && !old[id] {
			return nil, platform.ErrInput
		}
	}
	return roles, nil
}

// ListUsersScoped applies the actor's users:read scope before pagination/export.
func (r *Repository) ListUsersScoped(ctx context.Context, actor contracts.User, q platform.UserListQuery) (contracts.UserList, error) {
	scope, err := r.DataScope(ctx, actor, "users:read")
	if err != nil {
		return contracts.UserList{}, err
	}
	if scope.All {
		return r.ListUsers(ctx, q)
	}
	result := contracts.UserList{Items: []contracts.User{}, Page: q.Page, PageSize: q.Size}
	var filterErr error
	q, filterErr = r.prepareUserListQuery(ctx, q)
	if filterErr != nil {
		return result, filterErr
	}
	conditions, filters := userListConditions(q)
	where := strings.Join(conditions, " AND ")
	type entry struct {
		id      string
		created int
	}
	entries := []entry{}
	for start := 0; start < len(scope.UserIDs); start += platform.MaxScopeUserIDs {
		end := start + platform.MaxScopeUserIDs
		if end > len(scope.UserIDs) {
			end = len(scope.UserIDs)
		}
		batch := scope.UserIDs[start:end]
		args := append([]any{}, filters...)
		for _, id := range batch {
			args = append(args, id)
		}
		query := "SELECT u.id,u.created_at FROM unicore_users u WHERE " + where + " AND u.id IN (?" + strings.Repeat(",?", len(batch)-1) + ")"
		rows, e := r.rows(ctx, r.Store.DB, query, args...)
		if e != nil {
			return result, e
		}
		for rows.Next() {
			var item entry
			if e = rows.Scan(&item.id, &item.created); e != nil {
				rows.Close()
				return result, e
			}
			entries = append(entries, item)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return result, e
		}
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].created != entries[j].created {
			return entries[i].created > entries[j].created
		}
		return entries[i].id < entries[j].id
	})
	result.Total = len(entries)
	start := (q.Page - 1) * q.Size
	end := start + q.Size
	if end > len(entries) {
		end = len(entries)
	}
	for i := start; i < end && i >= 0; i++ {
		user, e := r.user(ctx, r.Store.DB, entries[i].id)
		if e != nil {
			return result, e
		}
		result.Items = append(result.Items, user)
	}
	return result, nil
}
