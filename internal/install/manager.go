// Author: yunnuo <ymz@ebox.vip>
// Description: Token-gated, crash-recoverable installation with an immutable persisted profile.
package install

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gofrs/flock"
	"github.com/yunnuo/unicore/internal/adapter/blobcloud"
	"github.com/yunnuo/unicore/internal/adapter/bloblocal"
	humancheck "github.com/yunnuo/unicore/internal/adapter/humancheck"
	mailadapter "github.com/yunnuo/unicore/internal/adapter/mail"
	notifyadapter "github.com/yunnuo/unicore/internal/adapter/notify"
	oidcadapter "github.com/yunnuo/unicore/internal/adapter/oidc"
	"github.com/yunnuo/unicore/internal/adapter/storage/filesql"
	"github.com/yunnuo/unicore/internal/adapter/storage/platformsql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/internal/blob"
	"github.com/yunnuo/unicore/internal/bootstrap/filelocal"
	"github.com/yunnuo/unicore/internal/branding"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/files"
	"github.com/yunnuo/unicore/internal/mailer"
	"github.com/yunnuo/unicore/internal/module"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/runtime"
	"github.com/yunnuo/unicore/internal/secret"
	"github.com/yunnuo/unicore/internal/settings"
	"github.com/yunnuo/unicore/migrations/runner"
)

var (
	ErrInstalled = errors.New("installation is already complete")
	ErrToken     = errors.New("invalid bootstrap token")
	ErrInput     = errors.New("invalid installation input")
	ErrDatabase  = errors.New("database connection or migration failed")
	ErrTaken     = errors.New("database is already initialized; restore its original configuration")
	ErrNotEmpty  = errors.New("database reset requires explicit confirmation")
)

type Options struct {
	DataDir, Profile, SecretKey, BootstrapToken, AdminPath string
	LocalUpload                                            filelocal.Policy
}
type record struct {
	LockVersion int               `json:"lock_version,omitempty"`
	Reinstall   *reinstallTarget  `json:"reinstall,omitempty"`
	OwnsSchema  bool              `json:"owns_schema"`
	State       string            `json:"state"`
	Profile     contracts.Profile `json:"profile"`
	Instance    string            `json:"instance"`
	Driver      string            `json:"driver"`
	DSN         string            `json:"dsn_encrypted"`
	TokenHash   string            `json:"bootstrap_hash"`
	BaseURL     string            `json:"base_url"`
}
type Manager struct {
	mu             sync.RWMutex
	directory      string
	config         record
	secret         *secret.Store
	lock           *flock.Flock
	store          *sqlstore.Store
	tasks          TaskRunner
	settingService *settings.Service
	identity       *platform.Service
	administrator  *platform.Service
	adminAccounts  *platform.Accounts
	adminOIDC      *platform.OIDC
	accounts       *platform.Accounts
	oidc           *platform.OIDC
	mail           *mailer.Service
	files          *files.Service
	adminOverride  string
	localUpload    filelocal.Policy
}

func Open(ctx context.Context, options Options) (manager *Manager, err error) {
	directory, err := filepath.Abs(options.DataDir)
	if err != nil {
		return nil, err
	}
	if err = os.MkdirAll(directory, 0700); err != nil {
		return nil, err
	}
	lock := flock.New(filepath.Join(directory, "instance.lock"))
	locked, err := lock.TryLock()
	if err != nil {
		return nil, err
	}
	if !locked {
		return nil, errors.New("data directory is already in use")
	}
	m := &Manager{directory: directory, lock: lock, adminOverride: options.AdminPath, localUpload: options.LocalUpload}
	defer func() {
		if err != nil {
			_ = m.Close()
		}
	}()
	if options.AdminPath != "" && !settings.ValidAdminPath(options.AdminPath) {
		return nil, ErrInput
	}
	m.secret, err = secret.Open(directory, options.SecretKey)
	if err != nil {
		return nil, err
	}
	data, readErr := os.ReadFile(filepath.Join(directory, "installation.json"))
	if errors.Is(readErr, os.ErrNotExist) {
		if _, lockErr := os.Lstat(filepath.Join(directory, "install.lock")); !errors.Is(lockErr, os.ErrNotExist) {
			return nil, ErrTaken
		}
		if _, dbErr := os.Stat(filepath.Join(directory, "unicore.db")); dbErr == nil {
			return nil, ErrTaken
		}
		profile := options.Profile
		if profile == "" {
			profile = runtime.DefaultWebProfile
		}
		parsed, e := runtime.ParseWebProfile(profile)
		if e != nil {
			return nil, e
		}
		m.config = record{State: "UNINITIALIZED", Profile: parsed, Instance: sqlstore.ID(), Driver: "sqlite"}
	} else if readErr != nil {
		return nil, readErr
	} else if err = json.Unmarshal(data, &m.config); err != nil {
		return nil, errors.New("invalid installation configuration")
	}
	if _, err = runtime.ParseWebProfile(string(m.config.Profile)); err != nil {
		return nil, err
	}
	if m.config.State != "UNINITIALIZED" && m.config.State != "INSTALLING" && m.config.State != "INSTALL_FAILED" && m.config.State != "INSTALLED" {
		return nil, errors.New("invalid installation state")
	}
	if m.config.LockVersion != 0 && m.config.LockVersion != 1 {
		return nil, errors.New("invalid installation lock version")
	}
	// Only a previously finalized install can be unlocked by removing its file.
	// Do this before DB recovery so an owner can select a new empty database even
	// when the original one is offline. No startup path resets database objects.
	reopened := false
	if m.config.State == "INSTALLED" && m.config.LockVersion == 1 {
		locked, lockErr := m.installLocked()
		if lockErr != nil {
			return nil, lockErr
		}
		if !locked {
			previous := &reinstallTarget{Driver: m.config.Driver, DSN: m.config.DSN, Instance: m.config.Instance, Profile: m.config.Profile}
			m.config = record{State: "UNINITIALIZED", Profile: m.config.Profile, Instance: sqlstore.ID(), Driver: "sqlite", Reinstall: previous}
			if err = m.save(); err != nil {
				return nil, err
			}
			reopened = true
		}
	}
	if m.config.State != "UNINITIALIZED" {
		if err = m.recover(ctx); err != nil {
			return nil, err
		}
	}
	if m.config.State == "INSTALLED" {
		if options.Profile != "" && options.Profile != string(m.config.Profile) {
			return nil, errors.New("installed profile cannot be changed; use a separate deployment and migration")
		}
		if err = m.finalize(); err != nil {
			return nil, err
		}
		_ = os.Remove(filepath.Join(directory, "bootstrap.token"))
		return m, nil
	}
	token := strings.TrimSpace(options.BootstrapToken)
	if m.config.Reinstall != nil {
		token = "" // Reinstalls use a fresh private file, never a former injected token.
	}
	if reopened {
		// A former bootstrap credential must never authorize a destructive reinstall.
		token = platform.Token()
	}
	if token == "" {
		if data, e := os.ReadFile(filepath.Join(directory, "bootstrap.token")); e == nil {
			token = strings.TrimSpace(string(data))
		}
	}
	if token == "" {
		token = platform.Token()
	}
	if len(token) < 32 || len(token) > 256 {
		return nil, errors.New("bootstrap token must contain 32 to 256 characters")
	}
	m.config.TokenHash = platform.Hash(token)
	if err = secret.AtomicWrite(filepath.Join(directory, "bootstrap.token"), []byte(token+"\n")); err != nil {
		return nil, err
	}
	if err = m.save(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *Manager) save() error {
	return m.saveRecord(m.config)
}

func (m *Manager) saveRecord(config record) error {
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	return secret.AtomicWrite(filepath.Join(m.directory, "installation.json"), append(data, '\n'))
}
func (m *Manager) connect(ctx context.Context) (*sqlstore.Store, error) {
	dsn := ""
	if m.config.DSN != "" {
		var err error
		dsn, err = m.secret.Open(m.config.DSN)
		if err != nil {
			return nil, err
		}
	}
	return webdb.Open(ctx, m.config.Driver, dsn, filepath.Join(m.directory, "unicore.db"))
}
func (m *Manager) attach(store *sqlstore.Store) error {
	m.store = store
	m.settingService = &settings.Service{Store: store, Profile: m.config.Profile, Secrets: m.secret, Branding: nil}
	if m.config.Profile != runtime.WebPlatform {
		var err error
		m.files, err = filelocal.WithPolicy(store, m.directory, m.secret, m.localUpload)
		if err != nil {
			return err
		}
	}
	if m.config.Profile == runtime.WebPlatform {
		m.files = &files.Service{Repo: &filesql.Repository{Store: store}, Settings: m.settingService, Secrets: m.secret, Activate: m.settingService.SetStorageActive, Factory: func(l files.Location, c files.Credentials) (blob.Store, error) {
			if l.Provider == "local" {
				folder := "files"
				if l.ID == "legacy-brand" {
					folder = "brand-assets"
				}
				return bloblocal.New(filepath.Join(m.directory, folder)), nil
			}
			return blobcloud.New(blobcloud.Config{Provider: l.Provider, Endpoint: l.Endpoint, Bucket: l.Bucket, Region: l.Region, Prefix: l.Prefix, PathStyle: l.PathStyle, AccessKey: c.AccessKey, SecretKey: c.SecretKey})
		}}
		m.settingService.Branding = branding.New(store, m.files.BrandStore())
		repository := &platformsql.Repository{Store: store, NotificationSecrets: m.secret}
		admins := &platformsql.Repository{Store: store, Administrators: true, NotificationSecrets: m.secret}
		m.files.References = []files.ReferenceChecker{repository, notesFileReferenceChecker(store)}
		m.files.Creators = repository
		m.settingService.NotificationWriter = admins
		m.identity = platform.New(repository)
		m.administrator = m.identity
		m.identity.Tokens = &platform.Tokens{Identity: m.identity, Store: repository, Secrets: m.secret}
		m.identity.Settings = m.settingService
		m.administrator.Settings = m.settingService
		m.identity.HumanCheck = humancheck.Verifier{}
		m.mail = &mailer.Service{BaseURL: m.config.BaseURL, Store: repository, Settings: m.settingService, Secrets: m.secret, Sender: mailadapter.SMTP{}, Channels: notifyadapter.Sender{}}
		m.identity.Personal = &platform.Personal{Store: repository, Identity: m.identity, Settings: m.settingService, Mail: m.mail, AvatarFiles: m.files, Realm: "user"}

		m.accounts = &platform.Accounts{Identity: m.identity, Store: repository, Settings: m.settingService, Mail: m.mail, BaseURL: m.config.BaseURL}
		m.adminAccounts = &platform.Accounts{Administrator: true, Identity: m.administrator, Store: admins, Settings: m.settingService, Mail: m.mail, BaseURL: m.config.BaseURL}
		m.oidc = &platform.OIDC{Identity: m.identity, Store: repository, Settings: m.settingService, Secrets: m.secret, Provider: oidcadapter.Provider{}, BaseURL: m.config.BaseURL}
		m.adminOIDC = &platform.OIDC{Identity: m.administrator, Store: admins, Settings: m.settingService, Secrets: m.secret, Provider: oidcadapter.Provider{}, BaseURL: m.config.BaseURL, CallbackPath: "/api/v1/admin/auth/oidc/callback"}
	}
	return nil
}
func (m *Manager) detach() {
	m.store = nil
	m.settingService = nil
	m.files = nil
	m.identity = nil
	m.administrator = nil
	m.mail = nil
	m.accounts = nil
	m.adminAccounts = nil
	m.oidc = nil
	m.adminOIDC = nil
}
func (m *Manager) recover(ctx context.Context) error {
	if !m.config.OwnsSchema {
		if m.config.State == "INSTALLED" {
			return ErrTaken
		}
		m.config.State = "INSTALL_FAILED"
		return m.save()
	}
	store, err := m.connect(ctx)
	if err != nil {
		cause := fmt.Errorf("%w: %v", ErrDatabase, err)
		if m.config.State == "INSTALLED" {
			return cause
		}
		// A failed prepare keeps the installer bootable: persist the failed
		// state and start normally, the log carries the actionable cause.
		slog.Warn("install database connect failed", "event", "install.db_connect_failed", "error", cause.Error())
		m.config.State = "INSTALL_FAILED"
		return m.save()
	}
	exists, checkErr := store.HasInstallationTable(ctx)
	if checkErr != nil {
		_ = store.Close()
		return fmt.Errorf("%w: %v", ErrDatabase, checkErr)
	}
	if exists {
		profile, instance, markerErr := store.Installation(ctx)
		if m.config.State == "INSTALLED" && markerErr != nil {
			_ = store.Close()
			return ErrTaken
		}
		if markerErr == nil && (profile != string(m.config.Profile) || instance != m.config.Instance) {
			_ = store.Close()
			return ErrTaken
		}
	}
	if !exists && m.config.State == "INSTALLED" {
		_ = store.Close()
		return ErrTaken
	}
	if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: string(m.config.Profile)}); err != nil {
		_ = store.Close()
		// The runner error names the namespace and failure class without
		// credentials; the stable ErrDatabase stays the external identity.
		cause := fmt.Errorf("%w: %v", ErrDatabase, err)
		if m.config.State == "INSTALLED" {
			// A migration failure on an installed instance is a fatal start:
			// the operator sees the namespace and class in the log.
			return cause
		}
		// A failed prepare keeps the installer bootable: persist the failed
		// state and start normally, the log carries the actionable cause.
		slog.Warn("install migration failed", "event", "install.migration_failed", "error", cause.Error())
		m.config.State = "INSTALL_FAILED"
		return m.save()
	}
	profile, instance, err := store.Installation(ctx)
	if err == nil {
		if profile != string(m.config.Profile) || instance != m.config.Instance {
			_ = store.Close()
			return ErrTaken
		}
		m.config.State = "INSTALLED"
		m.config.TokenHash = ""
		if err = m.attach(store); err != nil {
			_ = store.Close()
			return fmt.Errorf("%w: %v", ErrDatabase, err)
		}
		// Catalogue upgrades add permission points; re-apply the catalogue rows
		// and the super_admin grant set. Role authorizations are NOT touched
		// here: the one-time navigation materialization below seeds explicit
		// equivalents for legacy roles exactly once, and later starts never
		// resurrect revoked grants or auto-grant new operations.
		if m.config.Profile == runtime.WebPlatform {
			if repo, ok := m.identity.Store.(*platformsql.Repository); ok {
				if err = repo.EnsurePermissions(ctx); err != nil {
					_ = store.Close()
					return fmt.Errorf("%w: %v", ErrDatabase, err)
				}
				if err = repo.EnsureNavigation(ctx); err != nil {
					_ = store.Close()
					return fmt.Errorf("%w: %v", ErrDatabase, err)
				}
				if err = repo.EnsureRoles(ctx, moduleRoleSeeds()); err != nil {
					_ = store.Close()
					return fmt.Errorf("%w: %v", ErrDatabase, err)
				}
			}
		}
		return m.save()
	}
	_ = store.Close()
	if m.config.State == "INSTALLED" {
		return ErrTaken
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%w: %v", ErrDatabase, err)
	}
	m.config.State = "INSTALL_FAILED"
	return m.save()
}

// moduleRoleSeeds maps registered module role declarations into storage
// seeds. Definitions and the permission catalogue ship in the same binary, so
// a seed rejection is a deterministic build-level authoring bug.
func moduleRoleSeeds() []platformsql.RoleSeed {
	definitions := module.RoleDefinitions()
	seeds := make([]platformsql.RoleSeed, 0, len(definitions))
	for _, definition := range definitions {
		seeds = append(seeds, platformsql.RoleSeed{
			ID:          definition.ID,
			Code:        definition.Code,
			Name:        definition.Name,
			Description: definition.Description,
			Realm:       definition.Realm,
			DataScope:   definition.DataScope,
			Sort:        definition.Sort,
			Permissions: definition.Permissions,
		})
	}
	return seeds
}

func (m *Manager) Close() error {
	if m.store != nil {
		_ = m.store.Close()
	}
	if m.lock != nil {
		return m.lock.Unlock()
	}
	return nil
}
func (m *Manager) TokenPath() string { return filepath.Join(m.directory, "bootstrap.token") }
func (m *Manager) Installed() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.config.State == "INSTALLED"
}

// HumanCheckOrigins returns the CSP origins required by the enabled human
// verification provider; empty when the switches are off or not applicable.
func (m *Manager) HumanCheckOrigins(ctx context.Context) []string {
	m.mu.RLock()
	service := m.settingService
	profile := m.config.Profile
	m.mu.RUnlock()
	if service == nil || profile != runtime.WebPlatform {
		return nil
	}
	values, err := service.Store.ReadSettings(ctx)
	if err != nil {
		return nil
	}
	return HumanCheckOriginsFrom(values)
}

// HumanCheckOriginsFrom resolves CSP origins from an already-loaded settings map
// without decrypting unrelated sensitive settings.
func HumanCheckOriginsFrom(values map[string]string) []string {
	if values["security.human_check_enabled"] != "true" {
		return nil
	}
	switch values["security.human_check_provider"] {
	case "tencent":
		origins := []string{"https://turing.captcha.qcloud.com", "https://captcha.gtimg.com", "https://turing.captcha.gtimg.com"}
		if values["security.tencent_captcha_region"] == "intl" {
			origins = append(origins, "https://ca.turing.captcha.qcloud.com")
		}
		return origins
	case "alibaba":
		return []string{"https://o.alicdn.com", "https://*.aliyun.com", "https://*.aliyuncs.com"}
	default:
		return []string{"https://challenges.cloudflare.com"}
	}
}

func (m *Manager) Services() (*sqlstore.Store, *settings.Service, *platform.Service, contracts.Profile) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.store, m.settingService, m.identity, m.config.Profile
}
func (m *Manager) BaseURL() string      { m.mu.RLock(); defer m.mu.RUnlock(); return m.config.BaseURL }
func (m *Manager) OIDC() *platform.OIDC { m.mu.RLock(); defer m.mu.RUnlock(); return m.oidc }
func (m *Manager) AdminPath(ctx context.Context) string {
	if m.adminOverride != "" {
		return m.adminOverride
	}
	_, service, _, _ := m.Services()
	if service != nil {
		if path, err := service.Value(ctx, "admin.path"); err == nil {
			return path
		}
	}
	return "/admin"
}

// AdminPathFrom resolves the administrator entry path from an already-loaded
// settings map while keeping APP_ADMIN_PATH override precedence.
func (m *Manager) AdminPathFrom(values map[string]string) string {
	if m.adminOverride != "" {
		return m.adminOverride
	}
	if path := values["admin.path"]; path != "" {
		return path
	}
	return "/admin"
}
func (m *Manager) Status() contracts.InstallStatus {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return contracts.InstallStatus{Status: m.config.State, Profile: m.config.Profile, EnabledProfiles: runtime.EnabledWebProfiles(), DatabaseOptions: []string{"mysql", "postgres", "sqlite"}, Checks: []contracts.EnvironmentCheck{{Name: "数据目录", Ok: true, Detail: "可写，安装信息在此持久化；重启自动恢复"}, {Name: "安装保护", Ok: true, Detail: "服务器已自动生成一次性安装凭据，与加密密钥独立"}}}
}
func (m *Manager) authorized(token string) error {
	if m.config.State == "INSTALLED" {
		return ErrInstalled
	}
	if !platform.Equal(platform.Hash(token), m.config.TokenHash) {
		return ErrToken
	}
	return nil
}
func (m *Manager) Verify(ctx context.Context, token string, input contracts.DatabaseInput) (contracts.DatabaseCheck, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	result := contracts.DatabaseCheck{}
	if err := m.authorized(token); err != nil {
		return result, err
	}
	dsn, name, err := webdb.Resolve(input)
	if err != nil {
		return result, ErrInput
	}
	store, err := webdb.Open(ctx, input.Driver, dsn, filepath.Join(m.directory, "unicore.db"))
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrDatabase, err)
	}
	defer store.Close()
	if err = store.InstallationScope(ctx); err != nil {
		return result, fmt.Errorf("%w: %v", ErrDatabase, err)
	}
	result.DatabaseName = name
	result.TableCount, err = store.TableCount(ctx)
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrDatabase, err)
	}
	initialized, own, inspectErr := m.inspectTarget(ctx, store, input.Driver, dsn)
	if inspectErr != nil {
		return result, inspectErr
	}
	result.Initialized = initialized
	allowed := own || (!initialized && (m.config.Reinstall == nil || result.TableCount == 0))
	result.ResetAllowed = &allowed
	result.Success = true
	return result, nil
}

// completeFailed keeps the stable ErrDatabase as the external identity while
// the log carries the actionable cause, mirroring the recover() path: runner
// and driver messages name the failing namespace or statement without
// credentials, so operators can tell a wrong password from a permission gap.
func completeFailed(cause error) error {
	wrapped := fmt.Errorf("%w: %v", ErrDatabase, cause)
	slog.Warn("install complete failed", "event", "install.complete_failed", "error", wrapped.Error())
	return wrapped
}

func (m *Manager) Complete(ctx context.Context, token string, input contracts.InstallInput) (contracts.InstallResult, contracts.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	result := contracts.InstallResult{}
	user := contracts.User{}
	if err := m.authorized(token); err != nil {
		return result, user, err
	}
	if _, err := runtime.ParseWebProfile(string(input.Profile)); err != nil {
		return result, user, ErrInput
	}
	if !settings.ValidBaseURL(input.BaseUrl) || strings.TrimSpace(input.SiteName) == "" || len(input.SiteName) > 192 {
		return result, user, ErrInput
	}
	dsn, databaseName, err := webdb.Resolve(input.Database)
	if err != nil {
		return result, user, ErrInput
	}
	reset := input.ResetDatabase != nil && *input.ResetDatabase
	if reset && (input.DatabaseConfirmation == nil || *input.DatabaseConfirmation != databaseName) {
		return result, user, ErrInput
	}
	input.AdminUsername = strings.ToLower(strings.TrimSpace(input.AdminUsername))
	input.AdminEmail = strings.ToLower(strings.TrimSpace(input.AdminEmail))
	hash := ""
	if input.Profile == runtime.WebPlatform {
		if !platform.ValidateAccount(input.AdminUsername, input.AdminEmail, input.AdminPassword) {
			return result, user, ErrInput
		}
		var err error
		hash, err = platform.HashPassword(input.AdminPassword)
		if err != nil {
			return result, user, err
		}
	}
	previousDSN := ""
	if m.config.DSN != "" {
		var err error
		previousDSN, err = m.secret.Open(m.config.DSN)
		if err != nil {
			return result, user, err
		}
	}
	resume := m.config.OwnsSchema && m.config.State != "UNINITIALIZED" && m.config.Driver == input.Database.Driver && previousDSN == dsn && m.config.Profile == input.Profile
	m.config.OwnsSchema = resume
	m.config.Profile = input.Profile
	m.config.Driver = input.Database.Driver
	m.config.DSN = m.secret.Seal(dsn)
	m.config.BaseURL = strings.TrimRight(input.BaseUrl, "/")
	m.config.State = "INSTALLING"
	if err := m.save(); err != nil {
		m.config.State = "INSTALL_FAILED"
		return result, user, err
	}
	store, err := m.connect(ctx)
	if err != nil {
		m.config.State = "INSTALL_FAILED"
		_ = m.save()
		return result, user, completeFailed(err)
	}
	success := false
	defer func() {
		if !success {
			m.detach()
			_ = store.Close()
			m.config.State = "INSTALL_FAILED"
			_ = m.save()
		}
	}()
	if err = store.InstallationScope(ctx); err != nil {
		return result, user, completeFailed(err)
	}
	initialized, own, inspectErr := m.inspectTarget(ctx, store, input.Database.Driver, dsn)
	if inspectErr != nil {
		return result, user, inspectErr
	}
	if initialized && !own {
		return result, user, ErrTaken
	}
	if !resume {
		count, countErr := store.TableCount(ctx)
		if countErr != nil {
			return result, user, completeFailed(countErr)
		}
		if count != 0 {
			if m.config.Reinstall != nil && !own {
				return result, user, ErrTaken
			}
			if !reset {
				return result, user, ErrNotEmpty
			}
			// OwnsSchema remains false until reset succeeds. A crash/partial MySQL
			// reset must require another explicit installer confirmation on retry.
			if err = store.Reset(ctx); err != nil {
				return result, user, completeFailed(err)
			}
		}
	}
	m.config.OwnsSchema = true
	if err = m.save(); err != nil {
		return result, user, err
	}
	if err = runner.Apply(ctx, store.DB, runner.Options{Dialect: store.Dialect, Profile: string(input.Profile)}); err != nil {
		return result, user, completeFailed(err)
	}
	if _, _, err = store.Installation(ctx); err == nil {
		return result, user, ErrTaken
	} else if !errors.Is(err, sql.ErrNoRows) {
		return result, user, completeFailed(err)
	}
	tx, err := store.DB.BeginTx(ctx, nil)
	if err != nil {
		return result, user, completeFailed(err)
	}
	defer tx.Rollback()
	if _, err = store.Exec(ctx, tx, "INSERT INTO unicore_install_state(id,profile,instance_id,installed_at) VALUES(1,?,?,?)", string(input.Profile), m.config.Instance, time.Now().Unix()); err != nil {
		return result, user, ErrTaken
	}
	for key, value := range settings.Defaults(input.Profile) {
		if key == "site.name" {
			value = input.SiteName
		}
		if key == "site.base_url" {
			value = strings.TrimRight(input.BaseUrl, "/")
		}
		if key == "site.admin_email" {
			value = input.AdminEmail
		}
		if _, err = store.Exec(ctx, tx, "INSERT INTO unicore_system_settings(setting_key,setting_value) VALUES(?,?)", key, value); err != nil {
			return result, user, completeFailed(err)
		}
	}
	if input.Profile == runtime.WebPlatform {
		repository := platformsql.Repository{Store: store, Administrators: true}
		user, err = repository.Seed(ctx, tx, contracts.UserCreate{Username: input.AdminUsername, Email: input.AdminEmail, Role: "super_admin"}, hash)
		if err != nil {
			return result, user, completeFailed(err)
		}
	}
	if err = store.Audit(ctx, tx, "bootstrap", "install.completed"); err != nil {
		return result, user, completeFailed(err)
	}
	if err = tx.Commit(); err != nil {
		return result, user, completeFailed(err)
	}
	if err = m.attach(store); err != nil {
		return result, user, completeFailed(err)
	}
	// Fresh installs seed the catalogue grants; the one-time navigation
	// materialization still runs here so every role starts with explicit
	// operation equivalents before the first request (ADR-0036).
	if input.Profile == runtime.WebPlatform {
		if repo, ok := m.identity.Store.(*platformsql.Repository); ok {
			if err = repo.EnsureNavigation(ctx); err != nil {
				return result, user, completeFailed(err)
			}
			if err = repo.EnsureRoles(ctx, moduleRoleSeeds()); err != nil {
				return result, user, completeFailed(err)
			}
		}
	}
	// The DB marker is authoritative even when local finalization fails; restart recovers it.
	if err = m.finalize(); err != nil {
		return result, user, errors.New("installation committed; free disk space and restart to finalize configuration")
	}
	success = true
	_ = os.Remove(m.TokenPath())
	result = contracts.InstallResult{Profile: input.Profile, SiteUrl: m.config.BaseURL + "/", SettingsUrl: m.config.BaseURL + "/settings"}
	if input.Profile == runtime.WebPlatform {
		result.AdminUrl = m.config.BaseURL + "/admin"
	}
	return result, user, nil
}

func (m *Manager) Accounts() *platform.Accounts {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.accounts
}
func (m *Manager) Mail() *mailer.Service { m.mu.RLock(); defer m.mu.RUnlock(); return m.mail }

// TaskRunner is the scheduled-job surface handed to the admin handlers.
type TaskRunner interface {
	ListTasks(context.Context) (contracts.TaskList, error)
	CreateTask(ctx context.Context, input contracts.TaskCreateInput, actor string) (contracts.TaskEntry, error)
	UpdateTask(ctx context.Context, name string, input contracts.TaskEditInput, actor string) (contracts.TaskEntry, error)
	DeleteTask(ctx context.Context, name, actor string) error
	SetTaskEnabled(ctx context.Context, name string, enabled bool, actor string) error
	TriggerTask(ctx context.Context, name, actor string) error
	TaskRuns(ctx context.Context, name string) (contracts.TaskRunList, error)
}

func (m *Manager) SetTasks(runner TaskRunner) { m.mu.Lock(); m.tasks = runner; m.mu.Unlock() }
func (m *Manager) Tasks() TaskRunner          { m.mu.RLock(); defer m.mu.RUnlock(); return m.tasks }

// Identity scope is selected by the explicit entry/header, never by a fallback account lookup.
func (m *Manager) Identity(admin bool) *platform.Service {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if admin {
		return m.administrator
	}
	return m.identity
}
func (m *Manager) AccountService(admin bool) *platform.Accounts {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if admin {
		return m.adminAccounts
	}
	return m.accounts
}
func (m *Manager) OIDCService(admin bool) *platform.OIDC {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if admin {
		return m.adminOIDC
	}
	return m.oidc
}

func (m *Manager) Files() *files.Service { m.mu.RLock(); defer m.mu.RUnlock(); return m.files }
