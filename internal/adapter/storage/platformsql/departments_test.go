// Author: yunnuo <ymz@ebox.vip>
// Description: Department tree invariants and the role data-scope visibility matrix, per dialect.
package platformsql

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/filesql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/files"
	"github.com/yunnuo/unicore/internal/modules/notes/storage/notessql"
	notesusecase "github.com/yunnuo/unicore/internal/modules/notes/usecase"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/migrations/catalogdata"
	"github.com/yunnuo/unicore/migrations/runner"
)

func ptrString(v string) *string   { return &v }
func ptrInt(v int) *int            { return &v }
func ptrBool(v bool) *bool         { return &v }
func scopeString(v string) *string { return &v }

// TestDepartmentProfileBackfillsLegacyRows upgrades a platform@3 schema with
// existing departments: every row gets a stable generated code and enabled=1,
// the hierarchy survives and the sibling-code constraint starts enforcing.
func TestDepartmentProfileBackfillsLegacyRows(t *testing.T) {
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
			// Apply the previous catalog generation to create the legacy table,
			// then write departments with only the pre-profile columns.
			legacy := catalogdata.Catalog
			legacy.Namespaces = append([]catalogdata.Namespace(nil), legacy.Namespaces...)
			for i := range legacy.Namespaces {
				if legacy.Namespaces[i].Id != "platform" {
					continue
				}
				namespace := legacy.Namespaces[i]
				migrations := make([]catalogdata.Migration, 0, len(namespace.Migrations))
				for _, migration := range namespace.Migrations {
					if migration.Version <= 3 {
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
			now := time.Now().Unix()
			for _, input := range []struct {
				id, name string
				parent   any
				sort     int
			}{
				{"legacy-root-id", "研发部", nil, 1},
				{"legacy-child-id", "后端组", "legacy-root-id", 2},
			} {
				if _, err = store.Exec(ctx, tx, "INSERT INTO unicore_departments(id,name,parent_id,sort,created_at,updated_at) VALUES(?,?,?,?,?,?)", input.id, input.name, input.parent, input.sort, now, now); err != nil {
					t.Fatal("legacy department", input.id, err)
				}
			}
			if err = tx.Commit(); err != nil {
				t.Fatal(err)
			}
			if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: "web-platform"}); err != nil {
				t.Fatal("profile upgrade", err)
			}
			rows, err := store.DB.QueryContext(ctx, "SELECT id,code,enabled,parent_id FROM unicore_departments ORDER BY id")
			if err != nil {
				t.Fatal(err)
			}
			defer rows.Close()
			parents := map[string]*string{}
			codes := map[string]string{}
			enabled := map[string]int{}
			for rows.Next() {
				var id, value string
				var flag int
				var parent sql.NullString
				if err = rows.Scan(&id, &value, &flag, &parent); err != nil {
					t.Fatal(err)
				}
				codes[id] = value
				enabled[id] = flag
				parents[id] = nil
				if parent.Valid {
					parents[id] = ptrString(parent.String)
				}
			}
			if err = rows.Err(); err != nil {
				t.Fatal(err)
			}
			if codes["legacy-root-id"] != "DEPT-LEGACY-ROOT-ID" || codes["legacy-child-id"] != "DEPT-LEGACY-CHILD-ID" {
				t.Fatal("legacy codes", codes)
			}
			if enabled["legacy-root-id"] != 1 || enabled["legacy-child-id"] != 1 {
				t.Fatal("legacy enabled state", enabled)
			}
			if parents["legacy-child-id"] == nil || *parents["legacy-child-id"] != "legacy-root-id" {
				t.Fatal("legacy hierarchy", parents["legacy-child-id"])
			}
			// The upgraded sibling-code index refuses a duplicate at root.
			_, duplicateErr := store.Exec(ctx, store.DB, "INSERT INTO unicore_departments(id,name,code,parent_id,sort,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", "legacy-duplicate", "重复编码", codes["legacy-root-id"], nil, 3, now, now)
			if duplicateErr == nil {
				t.Fatal("duplicate sibling code accepted after upgrade")
			}
			message := strings.ToLower(duplicateErr.Error())
			if !strings.Contains(message, "unique") && !strings.Contains(message, "duplicate") {
				t.Fatal("unexpected duplicate-code error", duplicateErr)
			}
			list, err := (&Repository{Store: store}).ListDepartments(ctx)
			if err != nil || list.Total != 2 || len(list.Items) != 2 || list.Items[0].Code == "" || !list.Items[0].Enabled || list.Items[0].MemberCount != 0 {
				t.Fatal("upgraded list projection", list, err)
			}
		})
	}
}

// mustUser re-reads one identity row; same-package tests reach the lowercase reader.
func mustUser(t *testing.T, ctx context.Context, repository *Repository, id string) contracts.User {
	t.Helper()
	user, err := repository.user(ctx, repository.Store.DB, id)
	if err != nil {
		t.Fatal("reload user", id, err)
	}
	return user
}

// exerciseDepartments covers the department tree: stable flat list, sibling-name
// uniqueness, parent validation, cycle rejection and the delete guards.
func exerciseDepartments(t *testing.T, ctx context.Context, store *sqlstore.Store, repository *Repository, admin contracts.User) {
	t.Helper()
	root, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "研发部", Sort: ptrInt(1)}, admin.ID)
	if err != nil || root.ParentID != nil {
		t.Fatal("create root", root, err)
	}
	other, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "市场部"}, admin.ID)
	if err != nil {
		t.Fatal("create second root", err)
	}
	child, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "后端组", ParentID: &root.ID}, admin.ID)
	if err != nil || child.ParentID == nil || *child.ParentID != root.ID {
		t.Fatal("create child", child, err)
	}
	grandchild, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "平台组", ParentID: &child.ID}, admin.ID)
	if err != nil {
		t.Fatal("create grandchild", err)
	}
	// Same-parent uniqueness: the root name repeats only under another parent.
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "研发部"}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("duplicate sibling accepted", err)
	}
	duplicated, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "后端组", ParentID: &other.ID}, admin.ID)
	if err != nil {
		t.Fatal("same name under different parent", err)
	}
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "   "}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("blank name accepted", err)
	}
	missing := "missing-department"
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "孤儿组", ParentID: &missing}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("unknown parent accepted", err)
	}
	// Cycle guards: a department can never move under itself or a descendant.
	if _, err = repository.UpdateDepartment(ctx, root.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", root.ID)), Name: "研发部", ParentID: &root.ID}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("self parent accepted", err)
	}
	if _, err = repository.UpdateDepartment(ctx, root.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", root.ID)), Name: "研发部", ParentID: &grandchild.ID}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("descendant parent accepted", err)
	}
	// The earlier same-name fixture under 市场部 must go first: it occupies the
	// sibling slot the move below needs.
	if _, err = repository.DeleteDepartment(ctx, duplicated.ID, admin.ID); err != nil {
		t.Fatal("delete leaf", err)
	}
	if _, err = repository.UpdateDepartment(ctx, child.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", child.ID)), Name: "后端组", ParentID: &other.ID, Sort: ptrInt(5)}, admin.ID); err != nil {
		t.Fatal("move under other root", err)
	}
	list, err := repository.ListDepartments(ctx)
	if err != nil || list.Total != 4 || len(list.Items) != 4 {
		t.Fatal("list", list.Total, err)
	}
	// Flat ordering is global (sort, name, id): the two sort-0 rows come first,
	// 研发部 (sort 1) follows, the moved 后端组 (sort 5) is last.
	if list.Items[0].Name != "市场部" || list.Items[1].Name != "平台组" || list.Items[2].ID != root.ID || list.Items[3].Sort != 5 {
		t.Fatal("sort order", list.Items)
	}
	// Delete guards: children block the removal; empty leaves go through.
	if _, err = repository.DeleteDepartment(ctx, child.ID, admin.ID); !errors.Is(err, platform.ErrDepartmentInUse) {
		t.Fatal("delete with children", err)
	}
	if _, err = repository.DeleteDepartment(ctx, grandchild.ID, admin.ID); err != nil {
		t.Fatal("delete leaf", err)
	}
	if _, err = repository.DeleteDepartment(ctx, child.ID, admin.ID); err != nil {
		t.Fatal("delete emptied parent", err)
	}
}

// exerciseDepartmentProfile covers the code/leader/remark/status profile,
// subtree member counts, sibling-code guards and disabled-subtree auth.
func exerciseDepartmentProfile(t *testing.T, ctx context.Context, store *sqlstore.Store, repository *Repository, admin contracts.User) {
	t.Helper()
	root, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{
		Name: "总部", Code: ptrString("hq"), LeaderName: ptrString(" 张明 "), Description: ptrString("集团总部"), Sort: ptrInt(1),
	}, admin.ID)
	if err != nil {
		t.Fatal("profile root", err)
	}
	if root.Code != "HQ" || root.LeaderName != "张明" || root.Description != "集团总部" || !root.Enabled || root.Sort != 1 {
		t.Fatal("profile echo", root)
	}
	child, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "研发中心", Code: ptrString("rd"), ParentID: &root.ID}, admin.ID)
	if err != nil || child.Code != "RD" || child.ParentID == nil || *child.ParentID != root.ID {
		t.Fatal("profile child", child, err)
	}
	grandchild, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "BMC 组", Code: ptrString("rd-bmc"), ParentID: &child.ID}, admin.ID)
	if err != nil || grandchild.Code != "RD-BMC" {
		t.Fatal("profile grandchild", grandchild, err)
	}
	// Generated codes keep the contract pattern and uniqueness for API-only rows.
	generated, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "自动编码组"}, admin.ID)
	if err != nil || generated.Code == "" || !departmentCodePattern.MatchString(generated.Code) {
		t.Fatal("generated code", generated, err)
	}
	// Sibling codes are unique; the same code is valid under another parent.
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "重复编码组", Code: ptrString("rd"), ParentID: &root.ID}, admin.ID); !errors.Is(err, platform.ErrDepartmentConflict) {
		t.Fatal("duplicate sibling code accepted", err)
	}
	otherRoot, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "分部", Code: ptrString("rd")}, admin.ID)
	if err != nil {
		t.Fatal("same code under another root", err)
	}
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "非法编码组", Code: ptrString("rd bmc"), ParentID: &root.ID}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("invalid code accepted", err)
	}
	// Member counts aggregate each department's subtree.
	hash, err := platform.HashPassword("test-password-strong")
	if err != nil {
		t.Fatal(err)
	}
	newUser := func(name string, department string) contracts.User {
		user, err := repository.CreateUser(ctx, contracts.UserCreate{Username: name, Email: name + "@example.test", Password: "test-password-strong", Role: "user", DepartmentID: &department}, hash, admin.ID)
		if err != nil {
			t.Fatal("user", name, err)
		}
		return user
	}
	newUser("profilechild", child.ID)
	grandMember := newUser("profilegrandchild", grandchild.ID)
	list, err := repository.ListDepartments(ctx)
	if err != nil {
		t.Fatal("profile list", err)
	}
	counts := map[string]int{}
	statuses := map[string]bool{}
	for _, item := range list.Items {
		counts[item.ID] = item.MemberCount
		statuses[item.ID] = item.Enabled
	}
	if counts[root.ID] != 2 || counts[child.ID] != 2 || counts[grandchild.ID] != 1 {
		t.Fatal("subtree member counts", counts)
	}
	if !statuses[root.ID] || !statuses[child.ID] {
		t.Fatal("new departments must start enabled", statuses)
	}
	// A member session and login are valid while the department is enabled.
	service := platform.New(repository)
	if grandMember.ID == "" {
		t.Fatal("missing member")
	}
	session, token, err := service.Login(ctx, contracts.LoginInput{Username: "profilegrandchild", Password: "test-password-strong"}, "local", false, false, 1)
	if err != nil || session.User.ID == "" {
		t.Fatal("profile login", err)
	}
	if _, err = service.Session(ctx, token); err != nil {
		t.Fatal("profile session", err)
	}
	// A named PAT anchored to that session works before the status change.
	patRaw := "ucp_" + platform.Token()
	if _, err = repository.CreatePersonalToken(ctx, platform.Hash(token), platform.APICredential{ID: platform.Token(), UserID: grandMember.ID, Kind: "pat", Name: "profile-pat", RoleID: "user", SessionHash: platform.Hash(patRaw), CreatedAt: int(time.Now().Unix())}); err != nil {
		t.Fatal("profile pat", err)
	}
	if _, _, err = repository.ResolveCredential(ctx, "pat", platform.Hash(patRaw)); err != nil {
		t.Fatal("profile pat before disable", err)
	}
	if actor, err := repository.GrantActor(ctx, grandMember.ID, "user"); err != nil || actor.User.ID != grandMember.ID {
		t.Fatal("profile mcp actor before disable", actor, err)
	}
	// Disabling the root cascades to the subtree: member sessions die, login and
	// new assignments/child creation are refused, while the row stays editable.
	disabled, err := repository.UpdateDepartment(ctx, root.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", root.ID)), Name: "总部", Enabled: ptrBool(false)}, admin.ID)
	if err != nil || disabled.Enabled {
		t.Fatal("disable root", disabled, err)
	}
	if _, err = service.Session(ctx, token); err == nil {
		t.Fatal("disabled subtree session survived")
	}
	if _, _, err = repository.ResolveCredential(ctx, "pat", platform.Hash(patRaw)); !errors.Is(err, platform.ErrCredentials) {
		t.Fatal("disabled subtree pat", err)
	}
	if _, err = repository.GrantActor(ctx, grandMember.ID, "user"); !errors.Is(err, platform.ErrCredentials) {
		t.Fatal("disabled subtree mcp actor", err)
	}
	if _, _, err = service.Login(ctx, contracts.LoginInput{Username: "profilegrandchild", Password: "test-password-strong"}, "local", false, false, 1); !errors.Is(err, platform.ErrCredentials) {
		t.Fatal("disabled subtree login", err)
	}
	if _, err = repository.CreateUser(ctx, contracts.UserCreate{Username: "profiledisabled", Email: "profiledisabled@example.test", Password: "test-password-strong", Role: "user", DepartmentID: &grandchild.ID}, hash, admin.ID); !errors.Is(err, platform.ErrDepartmentDisabled) {
		t.Fatal("disabled assignment accepted", err)
	}
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "停用下级", ParentID: &child.ID}, admin.ID); !errors.Is(err, platform.ErrDepartmentDisabled) {
		t.Fatal("disabled parent accepted", err)
	}
	if _, err = repository.UpdateDepartment(ctx, otherRoot.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", otherRoot.ID)), Name: "分部", ParentID: &root.ID}, admin.ID); !errors.Is(err, platform.ErrDepartmentDisabled) {
		t.Fatal("move into disabled parent accepted", err)
	}
	if _, err = repository.UpdateDepartment(ctx, child.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", child.ID)), Name: "研发中心改名", Code: ptrString("rd"), ParentID: &root.ID, Enabled: ptrBool(true)}, admin.ID); err != nil {
		t.Fatal("edit inside disabled subtree", err)
	}
	// Re-enabling restores assignment and login; revoked sessions stay revoked.
	if _, err = repository.UpdateDepartment(ctx, root.ID, contracts.DepartmentSaveInput{Version: ptrInt(identityFixtureVersion(t, repository, ctx, "departments", root.ID)), Name: "总部", Enabled: ptrBool(true)}, admin.ID); err != nil {
		t.Fatal("re-enable root", err)
	}
	if _, err = repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "恢复下级", ParentID: &child.ID}, admin.ID); err != nil {
		t.Fatal("re-enabled parent rejected", err)
	}
	if _, _, err = service.Login(ctx, contracts.LoginInput{Username: "profilegrandchild", Password: "test-password-strong"}, "local", false, false, 1); err != nil {
		t.Fatal("re-enabled login", err)
	}
	if _, _, err = repository.ResolveCredential(ctx, "pat", platform.Hash(patRaw)); !errors.Is(err, platform.ErrCredentials) {
		t.Fatal("revoked pat revived", err)
	}
	if actor, err := repository.GrantActor(ctx, grandMember.ID, "user"); err != nil || actor.User.ID != grandMember.ID {
		t.Fatal("mcp actor after re-enable", actor, err)
	}
	// Member rows still block deletion; empty leaves remain deletable.
	if _, err = repository.DeleteDepartment(ctx, grandchild.ID, admin.ID); !errors.Is(err, platform.ErrDepartmentInUse) {
		t.Fatal("member department deleted", err)
	}
	_ = store
}

// exerciseDataScopes runs the five-scope visibility matrix over notes and files:
// all, self, dept, dept_and_below and custom, plus the fail-closed paths.
func exerciseDataScopes(t *testing.T, ctx context.Context, store *sqlstore.Store, repository *Repository, admin contracts.User) {
	t.Helper()
	hash, err := platform.HashPassword("test-password-strong")
	if err != nil {
		t.Fatal(err)
	}
	newUser := func(name string, department *string) contracts.User {
		input := contracts.UserCreate{Username: name, Email: name + "@example.test", Password: "test-password-strong", Role: "user", DepartmentID: department}
		user, err := repository.CreateUser(ctx, input, hash, admin.ID)
		if err != nil {
			t.Fatal(name, err)
		}
		return user
	}
	// Departments: root -> A, B; A -> A1.
	root, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "范围根部门"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	deptA, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "范围A组", ParentID: &root.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	deptB, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "范围B组", ParentID: &root.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	deptA1, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "范围A1组", ParentID: &deptA.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	memberA := newUser("scopea", &deptA.ID)
	memberA1 := newUser("scopea1", &deptA1.ID)
	memberB := newUser("scopeb", &deptB.ID)

	notes := &notesusecase.Notes{Repo: &notessql.Repository{Store: store}}
	filesRepo := &filesql.Repository{Store: store}
	now := int(time.Now().Unix())
	newNote := func(user contracts.User) {
		if _, err = notes.Create(ctx, "user/"+user.ID, contracts.NoteInput{Title: "note of " + user.Username, Body: "body", Status: "open", AttachmentIds: &[]string{}}); err != nil {
			t.Fatal("note", user.Username, err)
		}
		if err = filesRepo.Create(ctx, files.Record{
			FileEntry: contracts.FileEntry{FileID: "file-" + user.ID, OriginalName: user.Username + ".txt", StorageType: "local", LocationID: "local", MimeType: "text/plain", Size: 8, CreatorID: user.ID, CreatorRealm: "user", CreatedAt: now, State: "ready"},
			Purpose:   "user",
		}, nil); err != nil {
			t.Fatal("file", user.Username, err)
		}
	}
	newNote(memberA)
	newNote(memberA1)
	newNote(memberB)

	newRole := func(name, scope string, departments []string) contracts.Role {
		role, err := repository.CreateRole(ctx, contracts.RoleSaveInput{Name: name, Permissions: []string{"notes:access", "files:access"}, DataScope: scopeString(scope), DepartmentIds: &departments}, admin.ID)
		if err != nil {
			t.Fatal(name, err)
		}
		return role
	}
	holder := func(name string, department *string, roleID string) contracts.User {
		user := newUser(name, department)
		if _, err = repository.UpdateUser(ctx, user.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", user.ID), Role: &roleID, Status: "active"}, admin.ID); err != nil {
			t.Fatal(name, err)
		}
		return mustUser(t, ctx, repository, user.ID)
	}
	resolve := func(user contracts.User) platform.ScopeFilter {
		filter, err := repository.DataScope(ctx, user, "notes:access")
		if err != nil {
			t.Fatal("resolve", user.Username, err)
		}
		return filter
	}
	userIDs := func(filter platform.ScopeFilter) map[string]bool {
		set := map[string]bool{}
		for _, id := range filter.UserIDs {
			set[id] = true
		}
		return set
	}
	expectUserSet := func(label string, filter platform.ScopeFilter, expected ...string) {
		if filter.All || len(filter.UserIDs) != len(expected) {
			t.Fatal(label, filter, expected)
		}
		want := map[string]bool{}
		for _, id := range expected {
			want[id] = true
		}
		for id := range want {
			if !userIDs(filter)[id] {
				t.Fatal(label, "missing", id, filter.UserIDs)
			}
		}
	}
	noteVisibility := func(filter platform.ScopeFilter) notesusecase.NoteVisibility {
		visibility := notesusecase.NoteVisibility{}
		if filter.All {
			visibility.All = true
			return visibility
		}
		for _, id := range filter.UserIDs {
			visibility.Scopes = append(visibility.Scopes, "user/"+id)
		}
		return visibility
	}
	countNotes := func(self string, filter platform.ScopeFilter) int {
		list, err := notes.List(ctx, "user/"+self, contracts.NoteQuery{Page: 1, Sort: "title", Direction: "asc"}, noteVisibility(filter))
		if err != nil {
			t.Fatal("notes list", err)
		}
		return list.Total
	}
	countFiles := func(self string, filter platform.ScopeFilter) int {
		list, err := filesRepo.List(ctx, files.Actor{ID: self, Realm: "user"}, "", 1, files.ScopeFilter{All: filter.All, CreatorIDs: filter.UserIDs})
		if err != nil {
			t.Fatal("files list", err)
		}
		return list.Total
	}
	// all: the holder sees every user-realm row; the filter carries no set.
	roleAll := newRole("全量范围角色", platform.ScopeAll, nil)
	holderAll := holder("scopeall", nil, roleAll.ID)
	self := holderAll.ID
	filter := resolve(holderAll)
	if !filter.All {
		t.Fatal("all scope", filter)
	}
	if countNotes(holderAll.ID, filter) != 3 || countFiles(holderAll.ID, filter) != 3 {
		t.Fatal("all visibility", countNotes(self, filter), countFiles(self, filter))
	}

	// self: the builtin behaviour - only the session user.
	roleSelf := newRole("本人范围角色", platform.ScopeSelf, nil)
	holderSelf := holder("scopeself", nil, roleSelf.ID)
	self = holderSelf.ID
	filter = resolve(holderSelf)
	expectUserSet("self", filter, holderSelf.ID)
	if countNotes(holderSelf.ID, filter) != 0 || countFiles(holderSelf.ID, filter) != 0 {
		t.Fatal("self visibility", countNotes(self, filter), countFiles(self, filter))
	}

	// Holders create no personal rows; the counts below come from the members.
	roleDept := newRole("本部门范围角色", platform.ScopeDept, nil)
	holderDept := holder("scopedept", &deptA.ID, roleDept.ID)
	self = holderDept.ID
	filter = resolve(holderDept)
	expectUserSet("dept", filter, holderDept.ID, memberA.ID)
	if countNotes(holderDept.ID, filter) != 1 || countFiles(holderDept.ID, filter) != 1 {
		t.Fatal("dept visibility", countNotes(self, filter), countFiles(self, filter))
	}

	// dept_and_below: the own department plus its subtree. holderDept also sits
	// in deptA from the previous block, so it is part of the visible set.
	roleBelow := newRole("部门及以下范围角色", platform.ScopeDeptBelow, nil)
	holderBelow := holder("scopebelow", &deptA.ID, roleBelow.ID)
	self = holderBelow.ID
	filter = resolve(holderBelow)
	expectUserSet("dept_and_below", filter, holderBelow.ID, holderDept.ID, memberA.ID, memberA1.ID)
	if countNotes(holderBelow.ID, filter) != 2 || countFiles(holderBelow.ID, filter) != 2 {
		t.Fatal("dept_and_below visibility", countNotes(self, filter), countFiles(self, filter))
	}

	// custom: exactly the configured departments, no subtree expansion.
	roleCustom := newRole("自定义范围角色", platform.ScopeCustom, []string{deptB.ID, deptA1.ID})
	holderCustom := holder("scopecustom", nil, roleCustom.ID)
	self = holderCustom.ID
	filter = resolve(holderCustom)
	expectUserSet("custom", filter, holderCustom.ID, memberB.ID, memberA1.ID)
	if countNotes(holderCustom.ID, filter) != 2 || countFiles(holderCustom.ID, filter) != 2 {
		t.Fatal("custom visibility", countNotes(self, filter), countFiles(self, filter))
	}
	echoed, err := repository.ListRoles(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, role := range echoed.Items {
		switch role.ID {
		case roleCustom.ID:
			if role.DataScope != platform.ScopeCustom || len(role.DepartmentIds) != 2 {
				t.Fatal("custom echo", role)
			}
		case roleAll.ID:
			if role.DataScope != platform.ScopeAll || len(role.DepartmentIds) != 0 {
				t.Fatal("all echo", role)
			}
		case roleDept.ID:
			if role.DataScope != platform.ScopeDept || len(role.DepartmentIds) != 0 {
				t.Fatal("dept echo", role)
			}
		}
	}

	// Fail-closed: an unknown persisted scope value must degrade to self. The
	// sqlite CHECK refuses the row outright; dialects without the CHECK rely on
	// the resolver default branch, which the assertion below exercises.
	unknown := sqlstore.ID()
	if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_roles(id,name,realm,data_scope) VALUES(?,?,?,?)", unknown, "未知范围", "user", "weird"); err == nil {
		unknownHolder := holder("scopeunknown", &deptA.ID, unknown)
		filter = resolve(unknownHolder)
		expectUserSet("unknown fail-closed", filter, unknownHolder.ID)
		if countNotes(unknownHolder.ID, filter) != 0 {
			t.Fatal("unknown scope visibility", countNotes(unknownHolder.ID, filter))
		}
	}

	// Super administrators are unrestricted regardless of workspace adapter.
	adminFilter, err := (&Repository{Store: store, Administrators: true}).DataScope(ctx, admin, "notes:access")
	if err != nil || !adminFilter.All {
		t.Fatal("administrator scope", adminFilter, err)
	}

	// Multi-role union: all swallows every restriction, custom adds members.
	both := holder("scopeunion", &deptB.ID, roleSelf.ID)
	if _, err = repository.UpdateUser(ctx, both.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", both.ID), Role: &roleCustom.ID, Status: "active"}, admin.ID); err != nil {
		t.Fatal(err)
	}
	filter = resolve(mustUser(t, ctx, repository, both.ID))
	expectUserSet("custom after reassign", filter, both.ID, memberB.ID, memberA1.ID)
	if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_user_roles(user_id,role_id) VALUES(?,?)", both.ID, roleAll.ID); err != nil {
		t.Fatal(err)
	}
	filter = resolve(mustUser(t, ctx, repository, both.ID))
	if !filter.All {
		t.Fatal("all swallows union", filter)
	}
}

// exerciseDepartmentScopeValidation covers the role-side data-scope guards that
// do not need the visibility matrix.
func exerciseDepartmentScopeValidation(t *testing.T, ctx context.Context, repository *Repository, admin contracts.User) {
	t.Helper()
	userRealm := "user"
	administratorRealm := "administrator"
	if _, err := repository.CreateRole(ctx, contracts.RoleSaveInput{Name: "非法范围", Realm: &userRealm, DataScope: scopeString("department")}, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("invalid scope accepted", err)
	}
	if _, err := repository.CreateRole(ctx, contracts.RoleSaveInput{Name: "管理员越权范围", Realm: &administratorRealm, DataScope: scopeString(platform.ScopeDept)}, admin.ID); err != nil {
		t.Fatal("management role department scope rejected", err)
	}
	missing := contracts.RoleSaveInput{Name: "未知部门范围", Realm: &userRealm, DataScope: scopeString(platform.ScopeCustom), DepartmentIds: &[]string{"missing-department"}}
	if _, err := repository.CreateRole(ctx, missing, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("unknown custom department accepted", err)
	}
	// The builtin user role's data scope is an operator decision (issue #162);
	// widening and narrowing reuse the custom-role validation path. Grants and
	// the suite's baseline state stay untouched.
	current, err := repository.role(ctx, repository.Store.DB, "user")
	if err != nil {
		t.Fatal(err)
	}
	widened, err := repository.UpdateRole(ctx, "user", contracts.RoleSaveInput{Version: currentRoleVersion(t, ctx, repository, "user"), Name: current.Name, Permissions: current.Permissions, DataScope: scopeString(platform.ScopeAll)}, admin.ID)
	if err != nil {
		t.Fatal("builtin scope widening rejected", err)
	}
	if _, err = repository.UpdateRole(ctx, "user", contracts.RoleSaveInput{Version: &widened.Version, Name: widened.Name, Permissions: widened.Permissions, DataScope: scopeString(platform.ScopeSelf)}, admin.ID); err != nil {
		t.Fatal("restore builtin scope", err)
	}
	// Non-custom scopes clear the configured departments.
	role, err := repository.CreateRole(ctx, contracts.RoleSaveInput{Name: "切换范围", Realm: &userRealm, DataScope: scopeString(platform.ScopeCustom), DepartmentIds: &[]string{}}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if role.DataScope != platform.ScopeCustom || len(role.DepartmentIds) != 0 {
		t.Fatal("empty custom", role)
	}
	if _, err = repository.UpdateRole(ctx, role.ID, contracts.RoleSaveInput{Version: currentRoleVersion(t, ctx, repository, role.ID), Name: "切换范围", Permissions: []string{}, DataScope: scopeString(platform.ScopeSelf), DepartmentIds: &[]string{}}, admin.ID); err != nil {
		t.Fatal("switch to self", err)
	}
	after, err := repository.role(ctx, repository.Store.DB, role.ID)
	if err != nil || after.DataScope != platform.ScopeSelf || len(after.DepartmentIds) != 0 {
		t.Fatal("cleared custom departments", after, err)
	}
}

// exerciseUserDepartments covers the department projection on user payloads.
func exerciseUserDepartments(t *testing.T, ctx context.Context, repository *Repository, admin contracts.User) {
	t.Helper()
	hash, err := platform.HashPassword("test-password-strong")
	if err != nil {
		t.Fatal(err)
	}
	root, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "归属部门"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	other, err := repository.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "其他部门"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	user, err := repository.CreateUser(ctx, contracts.UserCreate{Username: "deptuser", Email: "deptuser@example.test", Password: "test-password-strong", Role: "user", DepartmentID: &root.ID}, hash, admin.ID)
	if err != nil || user.DepartmentID == nil || *user.DepartmentID != root.ID {
		t.Fatal("create with department", user, err)
	}
	if _, err = repository.CreateUser(ctx, contracts.UserCreate{Username: "deptbad", Email: "deptbad@example.test", Password: "test-password-strong", Role: "user", DepartmentID: ptrString("missing-department")}, hash, admin.ID); !errors.Is(err, platform.ErrInput) {
		t.Fatal("unknown department accepted", err)
	}
	// Omit keeps, empty clears, another id moves.
	if _, err = repository.UpdateUser(ctx, user.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", user.ID), Status: "active"}, admin.ID); err != nil {
		t.Fatal(err)
	}
	kept := mustUser(t, ctx, repository, user.ID)
	if kept.DepartmentID == nil || *kept.DepartmentID != root.ID {
		t.Fatal("department not kept", kept)
	}
	if _, err = repository.UpdateUser(ctx, user.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", user.ID), Status: "active", DepartmentID: &other.ID}, admin.ID); err != nil {
		t.Fatal("move department", err)
	}
	if _, err = repository.UpdateUser(ctx, user.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", user.ID), Status: "active", DepartmentID: ptrString("")}, admin.ID); err != nil {
		t.Fatal("clear department", err)
	}
	cleared := mustUser(t, ctx, repository, user.ID)
	if cleared.DepartmentID != nil {
		t.Fatal("department not cleared", cleared)
	}
	list, err := repository.ListUsers(ctx, platform.UserListQuery{Search: "deptuser", Page: 1, Size: 20})
	if err != nil || list.Total != 1 || list.Items[0].DepartmentID != nil {
		t.Fatal("list projection", list, err)
	}
	// Administrator accounts ignore departments entirely.
	admins := &Repository{Store: repository.Store, Administrators: true}
	created, err := admins.CreateUser(ctx, contracts.UserCreate{Username: "admindept", Email: "admindept@example.test", Password: "test-password-strong", Role: "super_admin", DepartmentID: &root.ID}, hash, admin.ID)
	if err != nil || created.DepartmentID == nil || *created.DepartmentID != root.ID {
		t.Fatal("administrator department", created, err)
	}
}

// TestDepartmentLeaderUpgrade keeps legacy text unbound and verifies the
// shared schema transition and repeated startup on all three SQLite profiles.
func TestDepartmentLeaderUpgrade(t *testing.T) {
	for _, profile := range []string{"web-platform", "web-standalone", "desktop"} {
		t.Run(profile, func(t *testing.T) {
			ctx := t.Context()
			store, err := webdb.Open(ctx, "sqlite", "", filepath.Join(t.TempDir(), "leader.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer store.Close()
			prior := catalogdata.Catalog
			prior.Namespaces = append([]catalogdata.Namespace(nil), prior.Namespaces...)
			for i, namespace := range prior.Namespaces {
				if namespace.Id != "platform" {
					continue
				}
				migrations := []catalogdata.Migration{}
				for _, migration := range namespace.Migrations {
					if migration.Version <= 6 {
						migrations = append(migrations, migration)
					}
				}
				namespace.Migrations = migrations
				prior.Namespaces[i] = namespace
			}
			options := runner.Options{Dialect: store.Dialect, Profile: profile}
			if err = runner.ApplyDescriptor(ctx, store.DB, prior, options); err != nil {
				t.Fatal(err)
			}
			_, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_departments(id,name,code,leader_name,created_at,updated_at) VALUES('legacy','Legacy','LEGACY','Same Name',1,1)")
			if err != nil {
				t.Fatal(err)
			}
			for i := 0; i < 2; i++ {
				if err = runner.Apply(ctx, store.DB, options); err != nil {
					t.Fatal("upgrade/restart", err)
				}
			}
			repo := &Repository{Store: store}
			list, err := repo.ListDepartments(ctx)
			if err != nil || list.Total != 1 {
				t.Fatal("legacy department lost", list, err)
			}
			if d := list.Items[0]; d.LeaderUserID != nil || d.Leader != nil || d.LeaderName != "Same Name" || d.Version != 1 {
				t.Fatal("legacy responsibility changed", d)
			}
			// The appended reference rejects unknown accounts at the DB boundary.
			if _, err = store.Exec(ctx, store.DB, "UPDATE unicore_departments SET leader_user_id='missing' WHERE id='legacy'"); err == nil {
				t.Fatal("invalid leader reference accepted")
			}
		})
	}
}

func exerciseDepartmentLeader(t *testing.T, ctx context.Context, store *sqlstore.Store, repo *Repository, admin contracts.User) {
	t.Helper()
	service := platform.New(repo)
	owner, err := service.Create(ctx, contracts.UserCreate{Username: "leader.person", Email: "leader.person@example.test", Password: "test-password-strong", Role: "user"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	d, err := repo.CreateDepartment(ctx, contracts.DepartmentSaveInput{Name: "Leader assignment", LeaderUserID: &owner.ID}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if d.Leader == nil || d.LeaderName != owner.Username {
		t.Fatal("leader identity", d)
	}
	if _, err = repo.DepartmentLeaderOptions(ctx, owner.ID, "", 1); !errors.Is(err, platform.ErrForbidden) {
		t.Fatal("unprivileged lookup", err)
	}
	// A display-name change is projected live rather than copied to the department.
	if _, err = repo.UpdateUser(ctx, owner.ID, contracts.UserUpdate{Version: owner.Version, Status: "active", DisplayName: ptrString("负责人同名")}, admin.ID); err != nil {
		t.Fatal(err)
	}
	fresh, err := repo.department(ctx, store.DB, d.ID)
	if err != nil || fresh.LeaderName != "负责人同名" || fresh.Version != d.Version {
		t.Fatal("live identity", fresh, err)
	}
	found, err := repo.DepartmentLeaderOptions(ctx, admin.ID, "负责人同名", 1)
	if err != nil || found.Total != 1 || found.Items[0].ID != owner.ID {
		t.Fatal("display-name search", found, err)
	}
	var stored string
	if err = store.Row(ctx, store.DB, "SELECT leader_name FROM unicore_departments WHERE id=?", d.ID).Scan(&stored); err != nil || stored != "" {
		t.Fatal("copied account name", stored, err)
	}
	// Client-supplied text cannot replace or spoof a linked identity.
	fresh, err = repo.UpdateDepartment(ctx, d.ID, contracts.DepartmentSaveInput{Version: &d.Version, Name: d.Name, LeaderName: ptrString("spoofed")}, admin.ID)
	if err != nil || fresh.LeaderName != "负责人同名" {
		t.Fatal("spoofed leader name", fresh, err)
	}
	if _, err = repo.UpdateDepartment(ctx, d.ID, contracts.DepartmentSaveInput{Version: &d.Version, Name: d.Name, LeaderUserID: ptrString("")}, admin.ID); !errors.Is(err, platform.ErrConflict) {
		t.Fatal("stale responsibility overwrite", err)
	}
	// Paging is bounded and totals count the same active candidate set.
	for i := 0; i < 22; i++ {
		name := fmt.Sprintf("leader.page.%02d", i)
		if _, err = store.Exec(ctx, store.DB, "INSERT INTO unicore_users(id,username,email,password_hash,status,created_at,updated_at,last_login_at) VALUES(?,?,?,'','active',1,1,0)", name, name, name+"@example.test"); err != nil {
			t.Fatal(err)
		}
	}
	first, err := repo.DepartmentLeaderOptions(ctx, admin.ID, "leader.page.", 1)
	if err != nil || len(first.Items) != 20 || first.Total != 22 {
		t.Fatal("first candidate page", first, err)
	}
	second, err := repo.DepartmentLeaderOptions(ctx, admin.ID, "leader.page.", 2)
	if err != nil || len(second.Items) != 2 || second.Total != 22 || first.Items[19].ID == second.Items[0].ID {
		t.Fatal("second candidate page", second, err)
	}
}
