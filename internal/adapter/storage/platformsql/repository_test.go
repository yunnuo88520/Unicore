// Author: yunnuo <ymz@ebox.vip>
// Description: Run the same migration/identity invariants against each explicitly configured dialect.
package platformsql

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/internal/contracts"
	notesnotessql "github.com/yunnuo/unicore/internal/modules/notes/storage/notessql"
	notesusecase "github.com/yunnuo/unicore/internal/modules/notes/usecase"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/settings"
	"github.com/yunnuo/unicore/migrations/runner"
)

// dropAllObjects empties a shared dialect-test database after the test so the
// empty-database guards pass regardless of file execution order: CI runs the
// package once against one shared PostgreSQL and one shared MySQL database.
func dropAllObjects(ctx context.Context, t *testing.T, store *sqlstore.Store) {
	t.Cleanup(func() {
		// The owning test must not defer store.Close(): defers run before
		// cleanups and would hand the drop a closed pool.
		defer store.Close()
		switch store.Dialect {
		case "postgres":
			if _, err := store.DB.ExecContext(ctx, "DROP SCHEMA public CASCADE; CREATE SCHEMA public"); err != nil {
				t.Logf("cleanup drop schema: %v", err)
			}
		case "mysql":
			if _, err := store.DB.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS=0"); err != nil {
				return
			}
			defer func() { _, _ = store.DB.ExecContext(context.Background(), "SET FOREIGN_KEY_CHECKS=1") }()
			rows, err := store.DB.QueryContext(ctx, "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema=DATABASE() AND TABLE_TYPE='BASE TABLE'")
			if err != nil {
				return
			}
			names := []string{}
			for rows.Next() {
				var name string
				if rows.Scan(&name) == nil {
					names = append(names, "`"+strings.ReplaceAll(name, "`", "``")+"`")
				}
			}
			rows.Close()
			for _, name := range names {
				if _, err := store.DB.ExecContext(ctx, "DROP TABLE IF EXISTS "+name); err != nil {
					t.Logf("cleanup drop %s: %v", name, err)
				}
			}
		}
	})
}

func TestDialectMigrationsAndIdentity(t *testing.T) {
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
			if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: "web-platform"}); err != nil {
				t.Fatal(err)
			}
			if exists, err := store.HasInstallationTable(ctx); err != nil || !exists {
				t.Fatal("installation catalog inspection failed", err)
			}
			if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: "web-platform"}); err != nil {
				t.Fatal("migration not idempotent", err)
			}
			tx, err := store.DB.BeginTx(ctx, nil)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = store.Exec(ctx, tx, "INSERT INTO unicore_install_state(id,profile,instance_id,installed_at) VALUES(1,?,?,?)", "web-platform", sqlstore.ID(), time.Now().Unix()); err != nil {
				t.Fatal(err)
			}
			repository := &Repository{Store: store}
			hash, err := platform.HashPassword("test-password-strong")
			if err != nil {
				t.Fatal(err)
			}
			admins := &Repository{Store: store, Administrators: true}
			admin, err := admins.Seed(ctx, tx, contracts.UserCreate{Username: "admin", Email: "admin@example.test", Role: "super_admin"}, hash)
			if err != nil {
				t.Fatal(err)
			}
			if err = tx.Commit(); err != nil {
				t.Fatal(err)
			}
			service := platform.New(repository)
			member, err := service.Create(ctx, contracts.UserCreate{Username: "member", Email: "member@example.test", Password: "test-password-strong", Role: "user"}, admin.ID)
			if err != nil {
				t.Fatal(err)
			}
			if platform.Has(member, "users:read") || !platform.Has(admin, "users:read") {
				t.Fatal("RBAC grants incorrect")
			}
			if _, err = admins.UpdateUser(ctx, admin.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, admins, ctx, "users", admin.ID), Role: rolePtr("user"), Status: "active"}, admin.ID); err != platform.ErrLastAdmin {
				t.Fatal("last super administrator demoted", err)
			}
			if _, err = admins.UpdateUser(ctx, admin.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, admins, ctx, "users", admin.ID), Role: rolePtr("super_admin"), Status: "disabled"}, admin.ID); err != platform.ErrLastAdmin {
				t.Fatal("last admin disabled", err)
			}
			session, token, err := service.Login(ctx, contracts.LoginInput{Username: "member", Password: "test-password-strong"}, "local", false, false, 1)
			if err != nil {
				t.Fatal(err)
			}
			if session.CsrfToken == "" {
				t.Fatal("missing csrf")
			}
			if _, err = service.Session(ctx, token); err != nil {
				t.Fatal(err)
			}
			if _, err = repository.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, repository, ctx, "users", member.ID), Role: rolePtr("user"), Status: "disabled"}, admin.ID); err != nil {
				t.Fatal(err)
			}
			if _, err = service.Session(ctx, token); err == nil {
				t.Fatal("disabled user retained session")
			}
			config := &settings.Service{Store: store, Profile: "web-platform"}
			if _, err = config.Patch(ctx, contracts.SettingPatch{Changes: []contracts.SettingChange{{Key: "security.session_hours", Value: "9999"}}}, admin.ID); err == nil {
				t.Fatal("invalid setting accepted")
			}
			if _, err = config.Patch(ctx, contracts.SettingPatch{Changes: []contracts.SettingChange{{Key: "site.name", Value: "Persistent"}}}, admin.ID); err != nil {
				t.Fatal(err)
			}
			if value, _ := config.Value(ctx, "site.name"); value != "Persistent" {
				t.Fatal(value)
			}
			dashboard, err := repository.Dashboard(ctx)
			if err != nil || dashboard.TotalUsers != 2 || dashboard.ActiveUsers7d != 1 {
				t.Fatalf("dashboard: %+v %v", dashboard, err)
			}
			list, err := repository.ListUsers(ctx, platform.UserListQuery{Search: "member", Page: 1, Size: 20})
			if err != nil || list.Total != 1 {
				t.Fatalf("search: %+v %v", list, err)
			}
			exerciseLogs(t, ctx, store)
			exerciseMailLifecycle(t, ctx, store, repository, admin)
			exerciseRoles(t, ctx, store, repository, admin)
			exerciseUserRoles(t, ctx, store, repository, admin)
			exerciseAdministratorRoles(t, ctx, store, repository, admin)
			exerciseDepartments(t, ctx, store, repository, admin)
			exerciseDepartmentProfile(t, ctx, store, repository, admin)
			exerciseDepartmentLeader(t, ctx, store, repository, admin)
			exercisePosts(t, ctx, store, repository, admin)
			exerciseUserDepartments(t, ctx, repository, admin)
			exerciseDepartmentScopeValidation(t, ctx, repository, admin)
			exerciseDataScopes(t, ctx, store, repository, admin)
			exerciseDepartmentResources(t, ctx, store, repository, admin)
			exerciseRetireAPIDocsNavigation(t, ctx, store, repository, admin)
			exerciseOIDC(t, ctx, store, repository, admin)
			exerciseFiles(t, ctx, store, admin)
			exerciseNotes(t, ctx, store)
			exerciseNotesAttachmentPreservation(t, ctx, store)
			exercisePersonal(t, ctx, store, admin)
			exerciseNotificationEvents(t, ctx, store, admin)
			// Startup navigation runs for every supported database, including
			// both insertion and unchanged update of the monitor seed marker.
			if err = admins.EnsureNavigation(ctx); err != nil {
				t.Fatal("initialize startup navigation", err)
			}
			before, err := admins.readNavigation(ctx, store.DB)
			if err != nil {
				t.Fatal(err)
			}
			if err = admins.EnsureNavigation(ctx); err != nil {
				t.Fatal("repeat startup navigation", err)
			}
			after, err := admins.readNavigation(ctx, store.DB)
			if err != nil || before.Version != after.Version || len(before.Nodes) != len(after.Nodes) {
				t.Fatal("startup navigation is not idempotent", err)
			}
		})
	}
}

// exerciseNotes drives the cross-scope notes fixture shared by the platform
// repository tests; the module tree owns the full integration test.
func exerciseNotes(t *testing.T, ctx context.Context, store *sqlstore.Store) {
	t.Helper()
	notes := &notesusecase.Notes{Repo: &notesnotessql.Repository{Store: store}}
	query := contracts.NoteQuery{Page: 1, Sort: "title", Direction: "asc"}
	created, err := notes.Create(ctx, "user/example", contracts.NoteInput{Title: "fixture", Body: "body", Status: "open"})
	if err != nil {
		t.Fatal(err)
	}
	for _, scope := range []string{"user/other", "administrator/example", "local"} {
		list, e := notes.List(ctx, scope, query, notesusecase.NoteVisibility{})
		if e != nil || list.Total != 0 {
			t.Fatal("scope leaked", scope, list, e)
		}
	}
	_ = created
}

// exerciseNotesAttachmentPreservation pins the MCP edit flow: the tool only
// rewrites text, so the update must carry the attachments the note held at
// the presented version through the optimistic lock instead of unlinking
// them, while an explicit empty list still clears them.
func exerciseNotesAttachmentPreservation(t *testing.T, ctx context.Context, store *sqlstore.Store) {
	t.Helper()
	notes := &notesusecase.Notes{Repo: &notesnotessql.Repository{Store: store}, Attachments: func(context.Context, string, string) error { return nil }}
	created, err := notes.Create(ctx, "user/example", contracts.NoteInput{Title: "attached", Body: "body", Status: "open", AttachmentIds: &[]string{"file-a", "file-b"}})
	if err != nil {
		t.Fatal(err)
	}
	current, err := notes.Read(ctx, "user/example", created.ID, notesusecase.NoteVisibility{})
	if err != nil || len(current.AttachmentIds) != 2 {
		t.Fatalf("read before MCP edit: %+v %v", current, err)
	}
	// The MCP update handler reads the note at the presented version and
	// carries its attachments into the text-only edit.
	revised, err := notes.Update(ctx, "user/example", created.ID, contracts.NoteUpdate{Title: "attached", Body: "mcp edit", Status: "open", AttachmentIds: current.AttachmentIds, Version: current.Version})
	if err != nil {
		t.Fatal(err)
	}
	if len(revised.AttachmentIds) != 2 || revised.AttachmentIds[0] != "file-a" || revised.AttachmentIds[1] != "file-b" {
		t.Fatalf("MCP text edit unlinked attachments: %+v", revised.AttachmentIds)
	}
	// An explicit empty list keeps its HTTP meaning: clearing on purpose.
	cleared, err := notes.Update(ctx, "user/example", created.ID, contracts.NoteUpdate{Title: "attached", Body: "mcp edit", Status: "open", AttachmentIds: []string{}, Version: revised.Version})
	if err != nil || len(cleared.AttachmentIds) != 0 {
		t.Fatalf("explicit clear: %+v %v", cleared, err)
	}
}
