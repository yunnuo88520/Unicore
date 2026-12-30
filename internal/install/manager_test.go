// Author: yunnuo <ymz@ebox.vip>
// Description: Real DB installation/restart, rollback and one-time token behavior.
package install

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/migrations/runner"
)

func TestCompleteDoesNotPublishInstalledOnPostCommitFailure(t *testing.T) {
	for _, stage := range []string{"navigation", "finalize"} {
		t.Run(stage, func(t *testing.T) {
			ctx := t.Context()
			m, options, token := testManager(t)
			input := standaloneInput()
			input.Profile, input.AdminUsername, input.AdminEmail, input.AdminPassword = "web-platform", "admin", "admin@example.test", "test-password-strong"
			if stage == "navigation" {
				store, err := m.connect(ctx)
				if err != nil {
					t.Fatal(err)
				}
				if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: "sqlite", Profile: "web-platform"}); err != nil {
					t.Fatal(err)
				}
				_, err = store.DB.ExecContext(ctx, "CREATE TRIGGER fail_navigation BEFORE INSERT ON unicore_navigation_nodes BEGIN SELECT RAISE(ABORT,'injected failure'); END")
				if err != nil {
					t.Fatal(err)
				}
				_ = store.Close()
				m.config.State, m.config.Profile, m.config.OwnsSchema = "INSTALL_FAILED", "web-platform", true
			} else if err := os.Mkdir(filepath.Join(options.DataDir, "install.lock"), 0700); err != nil {
				t.Fatal(err)
			}
			if _, _, err := m.Complete(ctx, token, input); err == nil {
				t.Fatal("post-commit failure ignored")
			}
			if m.Installed() || m.config.State != "INSTALL_FAILED" || m.config.TokenHash == "" {
				t.Fatal("incomplete installation published as installed", m.config.State)
			}
			raw, err := os.ReadFile(filepath.Join(options.DataDir, "installation.json"))
			if err != nil {
				t.Fatal(err)
			}
			var persisted record
			if err = json.Unmarshal(raw, &persisted); err != nil || persisted.State == "INSTALLED" {
				t.Fatal("disk claims completed installation", persisted.State, err)
			}
		})
	}
}

func testManager(t *testing.T) (*Manager, Options, string) {
	t.Helper()
	options := Options{DataDir: t.TempDir()}
	m, err := Open(context.Background(), options)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	raw, err := os.ReadFile(m.TokenPath())
	if err != nil {
		t.Fatal(err)
	}
	return m, options, strings.TrimSpace(string(raw))
}
func standaloneInput() contracts.InstallInput {
	return contracts.InstallInput{Profile: "web-standalone", Database: contracts.DatabaseInput{Driver: "sqlite"}, SiteName: "My workspace", BaseUrl: "http://localhost:8080"}
}

func TestStandaloneInstallOnceAndRestart(t *testing.T) {
	ctx := context.Background()
	m, options, token := testManager(t)
	input := standaloneInput()
	if _, _, err := m.Complete(ctx, "bad", input); !errors.Is(err, ErrToken) {
		t.Fatal(err)
	}
	if _, _, err := m.Complete(ctx, token, input); err != nil {
		t.Fatal(err)
	}
	if !m.Installed() {
		t.Fatal("must be installed")
	}
	if _, err := os.Stat(m.TokenPath()); !os.IsNotExist(err) {
		t.Fatal("token file must be removed")
	}
	store, service, identity, _ := m.Services()
	if identity != nil {
		t.Fatal("standalone loaded identity")
	}
	// ADR-0045 phase two: the platform namespace (inbox tables and the users
	// table) assembles locally, but no account rows are ever seeded.
	var count int
	if err := store.Row(ctx, store.DB, "SELECT COUNT(*) FROM unicore_users").Scan(&count); err != nil || count != 0 {
		t.Fatal("standalone created users")
	}
	if _, err := service.Patch(ctx, contracts.SettingPatch{Changes: []contracts.SettingChange{{Key: "appearance.theme", Value: "dark"}}}, "local"); err == nil {
		t.Fatal(err)
	}
	if _, err := service.Patch(ctx, contracts.SettingPatch{Changes: []contracts.SettingChange{{Key: "security.login_captcha", Value: "false"}}}, "local"); err == nil {
		t.Fatal("platform setting allowed in standalone")
	}
	if _, _, err := m.Complete(ctx, token, input); !errors.Is(err, ErrInstalled) {
		t.Fatal(err)
	}
	if _, err := Open(ctx, options); err == nil {
		t.Fatal("second process must not acquire data directory")
	}
	_ = m.Close()
	reopened, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	_, settings, _, _ := reopened.Services()
	if value, err := settings.Value(ctx, "appearance.theme"); err == nil || value != "" {
		t.Fatal(value)
	}
	_ = reopened.Close()
	options.Profile = "web-platform"
	if _, err := Open(ctx, options); err == nil {
		t.Fatal("installed profile changed")
	}
}

func TestConcurrentInstallCreatesOneMarker(t *testing.T) {
	m, _, token := testManager(t)
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _, err := m.Complete(context.Background(), token, standaloneInput())
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	success, conflict := 0, 0
	for err := range results {
		if err == nil {
			success++
		} else if errors.Is(err, ErrInstalled) {
			conflict++
		} else {
			t.Fatal(err)
		}
	}
	if success != 1 || conflict != 1 {
		t.Fatalf("success %d conflict %d", success, conflict)
	}
}

func TestRecoverCommittedInstallationAndEncryptedDSN(t *testing.T) {
	ctx := context.Background()
	m, options, token := testManager(t)
	if _, _, err := m.Complete(ctx, token, standaloneInput()); err != nil {
		t.Fatal(err)
	}
	_ = m.Close()
	path := filepath.Join(options.DataDir, "installation.json")
	raw, _ := os.ReadFile(path)
	var config record
	_ = json.Unmarshal(raw, &config)
	config.State = "INSTALLING"
	data, _ := json.Marshal(config)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	recovered, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	defer recovered.Close()
	if !recovered.Installed() {
		t.Fatal("committed DB was not recovered")
	}
	if _, _, err := recovered.Complete(ctx, token, standaloneInput()); !errors.Is(err, ErrInstalled) {
		t.Fatal(err)
	}
}

func TestFailedMigrationDoesNotCreatePartialAdministrator(t *testing.T) {
	m, options, token := testManager(t)
	input := standaloneInput()
	input.Profile = "web-platform"
	input.AdminUsername = "admin"
	input.AdminEmail = "admin@example.test"
	input.AdminPassword = platform.Token()
	// Force a schema failure with a conflicting pre-existing object; no user or marker may commit.
	if _, err := m.Verify(context.Background(), token, input.Database); err != nil {
		t.Fatal(err)
	}
	store, err := m.connect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.DB.Exec("CREATE VIEW users AS SELECT 1 AS id")
	if err != nil {
		t.Fatal(err)
	}
	_ = store.Close()
	m.config.State = "INSTALL_FAILED" // Existing partial schema is owned by this interrupted attempt.
	m.config.Profile = "web-platform"
	m.config.OwnsSchema = true
	if _, _, err = m.Complete(context.Background(), token, input); err == nil {
		t.Fatal("expected schema failure")
	}
	if m.Installed() {
		t.Fatal("failed installation marked installed")
	}
	_ = m.Close()
	recovered, err := Open(context.Background(), options)
	if err != nil {
		t.Fatal(err)
	}
	defer recovered.Close()
	if recovered.Installed() {
		t.Fatal("failed install became installed after restart")
	}
}

func TestCompleteSurfacesDatabaseCause(t *testing.T) {
	ctx := context.Background()
	m, _, token := testManager(t)
	input := standaloneInput()
	input.Profile = "web-platform"
	input.AdminUsername = "admin"
	input.AdminEmail = "admin@example.test"
	input.AdminPassword = platform.Token()
	dsn, _, err := webdb.Resolve(input.Database)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = m.Verify(ctx, token, input.Database); err != nil {
		t.Fatal(err)
	}
	store, err := m.connect(ctx)
	if err != nil {
		t.Fatal(err)
	}
	// Force a schema failure with a conflicting pre-existing object.
	if _, err = store.DB.Exec("CREATE VIEW users AS SELECT 1 AS id"); err != nil {
		t.Fatal(err)
	}
	_ = store.Close()
	// The interrupted attempt owns the conflicting schema, so Complete resumes into the failing migration.
	m.config.State = "INSTALL_FAILED"
	m.config.Profile = "web-platform"
	m.config.OwnsSchema = true
	m.config.Driver = "sqlite"
	m.config.DSN = m.secret.Seal(dsn)
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	defer slog.SetDefault(previous)
	_, _, err = m.Complete(ctx, token, input)
	// The stable sentinel stays the external identity; the underlying cause
	// must survive in the returned chain and in the install.complete_failed log.
	if !errors.Is(err, ErrDatabase) {
		t.Fatal(err)
	}
	if strings.HasSuffix(err.Error(), ErrDatabase.Error()) {
		t.Fatal("underlying cause was dropped", err)
	}
	if !strings.Contains(logs.String(), "event=install.complete_failed") {
		t.Fatal("log lacks the stable event", logs.String())
	}
	if strings.Contains(logs.String(), ErrDatabase.Error()+"\"") {
		t.Fatal("log lacks the actionable cause", logs.String())
	}
}

func TestForeignDatabaseIsRejectedBeforeMigration(t *testing.T) {
	m, _, token := testManager(t)
	ctx := context.Background()
	if _, err := m.Verify(ctx, token, contracts.DatabaseInput{Driver: "sqlite"}); err != nil {
		t.Fatal(err)
	}
	store, err := m.connect(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = store.DB.Exec("CREATE TABLE foreign_data(id INTEGER)"); err != nil {
		t.Fatal(err)
	}
	_ = store.Close()
	if _, _, err = m.Complete(ctx, token, standaloneInput()); !errors.Is(err, ErrNotEmpty) {
		t.Fatal("existing DB was not rejected", err)
	}
	if _, _, err = m.Complete(ctx, token, standaloneInput()); !errors.Is(err, ErrNotEmpty) {
		t.Fatal("retry acquired foreign DB", err)
	}
	store, err = m.connect(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	exists, err := store.HasInstallationTable(ctx)
	if err != nil || exists {
		t.Fatal("foreign database was changed")
	}
}

func TestCompleteRejectsUndeclaredProfile(t *testing.T) {
	original := buildinfo.ApplicationProfiles
	t.Cleanup(func() { buildinfo.ApplicationProfiles = original })
	for _, enabled := range []string{"web-platform", "web-standalone"} {
		t.Run(enabled, func(t *testing.T) {
			buildinfo.ApplicationProfiles = []string{enabled}
			options := Options{DataDir: t.TempDir(), Profile: enabled}
			m, err := Open(t.Context(), options)
			if err != nil {
				t.Fatal(err)
			}
			defer m.Close()
			if got := m.Status().EnabledProfiles; len(got) != 1 || string(got[0]) != enabled {
				t.Fatal(got)
			}
			raw, err := os.ReadFile(m.TokenPath())
			if err != nil {
				t.Fatal(err)
			}
			input := standaloneInput()
			if enabled == "web-standalone" {
				input.Profile = "web-platform"
			}
			if _, _, err := m.Complete(t.Context(), strings.TrimSpace(string(raw)), input); !errors.Is(err, ErrInput) {
				t.Fatalf("disabled profile accepted: %v", err)
			}
			if m.Installed() || m.config.State != "UNINITIALIZED" || string(m.config.Profile) != enabled {
				t.Fatal("rejected request changed installation")
			}
			input.Profile = contracts.Profile(enabled)
			input.AdminUsername, input.AdminEmail, input.AdminPassword = "admin", "admin@example.test", "test-password-strong"
			if _, _, err := m.Complete(t.Context(), strings.TrimSpace(string(raw)), input); err != nil {
				t.Fatal(err)
			}
			if !m.Installed() {
				t.Fatal("enabled profile did not install")
			}
			_ = m.Close()
			buildinfo.ApplicationProfiles = []string{"desktop"}
			if reopened, err := Open(t.Context(), options); err == nil {
				_ = reopened.Close()
				t.Fatal("persisted disabled Web profile reopened")
			} else if !strings.Contains(err.Error(), "not enabled") {
				t.Fatal(err)
			}
		})
	}
}
