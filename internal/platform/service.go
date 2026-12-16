// Author: yunnuo <ymz@ebox.vip>
// Description: Platform identity port and permission policy; never imported by Desktop/CLI.
package platform

import (
	"context"
	"errors"
	"net/mail"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/settings"
)

type Account struct {
	User         contracts.User
	PasswordHash string
}

// UserListQuery is the shared account-list filter. Empty fields mean no
// restriction; login_method filters currently usable credential paths rather
// than the account provisioning origin.
type UserListQuery struct {
	Search             string
	Page               int
	Size               int
	RoleID             string
	IncludeDescendants bool
	DepartmentIDs      []string // Internal expansion; never decoded from the transport.
	PostID             string
	DepartmentID       string
	Status             string
	LoginMethod        string
}

type Store interface {
	FindAccount(context.Context, string) (Account, error)
	CreateUser(context.Context, contracts.UserCreate, string, string) (contracts.User, error)
	UpdateUser(context.Context, string, contracts.UserUpdate, string) (contracts.User, error)
	ResetUserPassword(context.Context, string, string, string) (contracts.User, error)
	ListUsers(context.Context, UserListQuery) (contracts.UserList, error)
	ListUsersScoped(context.Context, contracts.User, UserListQuery) (contracts.UserList, error)
	UserAccess(context.Context, string, string) (contracts.UserAccess, error)
	CreateSession(context.Context, string, string, int, string, bool) error
	Session(context.Context, string) (contracts.User, int, error)
	DeleteSession(context.Context, string) error
	SystemLogs(context.Context, ...contracts.AuditLogQuery) (contracts.AuditLogList, error)
	Dashboard(context.Context, ...contracts.DashboardQuery) (contracts.Dashboard, error)
	ListRoles(context.Context) (contracts.RoleList, error)
	RoleOptions(context.Context, string) (contracts.RoleOptions, error)
	CreateRole(context.Context, contracts.RoleSaveInput, string) (contracts.Role, error)
	UpdateRole(context.Context, string, contracts.RoleSaveInput, string) (contracts.Role, error)
	DeleteRole(context.Context, string, string) (contracts.Role, error)
	DepartmentLeaderOptions(context.Context, string, string, int) (contracts.DepartmentLeaderOptions, error)
	ListDepartments(context.Context) (contracts.DepartmentList, error)
	CreateDepartment(context.Context, contracts.DepartmentSaveInput, string) (contracts.Department, error)
	UpdateDepartment(context.Context, string, contracts.DepartmentSaveInput, string) (contracts.Department, error)
	DeleteDepartment(context.Context, string, string) (contracts.Department, error)
	ListPosts(context.Context) (contracts.PostList, error)
	CreatePost(context.Context, contracts.PostSaveInput, string) (contracts.Post, error)
	UpdatePost(context.Context, string, contracts.PostSaveInput, string) (contracts.Post, error)
	DeletePost(context.Context, string, string) (contracts.Post, error)
	DataScope(context.Context, contracts.User, string) (ScopeFilter, error)
	DepartmentScope(context.Context, contracts.User, string) (ScopeFilter, error)
	ListMenuConfig(context.Context) (contracts.MenuList, error)
	SaveNavigation(context.Context, contracts.MenuSaveInput, string) (contracts.MenuList, error)
	AssignMenuRoles(context.Context, string, contracts.MenuRoleAssignmentInput, string) (contracts.RoleList, error)
	ListDictionaries(context.Context) (contracts.DictionaryList, error)
	Dictionary(context.Context, string, bool) (contracts.DictionaryDetail, error)
	DictionaryByCode(context.Context, string, bool) (contracts.DictionaryDetail, error)
	CreateDictionary(context.Context, contracts.DictionaryCreateInput, string) (contracts.DictionarySummary, error)
	UpdateDictionary(context.Context, string, contracts.DictionaryUpdateInput, string) (contracts.DictionaryDetail, error)
	DeleteDictionary(context.Context, string, string) (contracts.DictionaryDetail, error)
	ReplaceDictionaryItems(context.Context, string, contracts.DictionaryItemsInput, string) (contracts.DictionaryDetail, error)
	InboxFeed(context.Context, string, int, int) (contracts.InboxList, error)
	InboxRead(context.Context, string, string) (contracts.InboxList, error)
	InboxReadAll(context.Context, string) (contracts.InboxList, error)
	ChangePassword(context.Context, string, string, string) error
}

func (s *Service) ChangePassword(ctx context.Context, user contracts.User, input contracts.ChangePasswordInput, ip string) error {
	if !s.Limiter.Allow("password:"+user.ID+":"+ip, 6, time.Minute) {
		return ErrRateLimited
	}
	select {
	case s.loginSlots <- struct{}{}:
		defer func() { <-s.loginSlots }()
	case <-ctx.Done():
		return ctx.Err()
	}
	account, err := s.Store.FindAccount(ctx, user.Username)
	if err != nil || account.User.ID != user.ID || !VerifyPassword(account.PasswordHash, input.CurrentPassword) {
		return ErrCredentials
	}
	if err := s.passwordAllowed(ctx, input.Password); err != nil {
		return err
	}
	hash, err := HashPassword(input.Password)
	if err != nil {
		return err
	}
	return s.Store.ChangePassword(ctx, user.ID, account.PasswordHash, hash)
}

type Service struct {
	Tokens     *Tokens
	loginGuard loginGuard
	Settings   *settings.Service
	Personal   *Personal
	Store      Store
	Limiter    *Limiter
	Captchas   *Captchas
	HumanCheck HumanCheckPort
	dummy      string
	loginSlots chan struct{}
	once       sync.Once
}

func New(store Store) *Service {
	return &Service{Store: store, Limiter: NewLimiter(), Captchas: NewCaptchas(), loginSlots: make(chan struct{}, 4)}
}
func ValidateAccount(username, email, password string) bool {
	return regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$`).MatchString(username) && ValidEmail(email) && len(password) >= 12 && len(password) <= 128
}

// ValidEmail parses as a bare address within the contract length bound.
func ValidEmail(email string) bool {
	address, err := mail.ParseAddress(email)
	return err == nil && address.Address == email && len(email) <= 254
}

// ValidPhone accepts an optional leading + followed by 5-20 digits, matching the RegisterInput contract.
var phonePattern = regexp.MustCompile(`^\+?[0-9]{5,20}$`)

func ValidPhone(phone string) bool {
	return phonePattern.MatchString(phone)
}

// Has reports whether the user holds a permission point. Grants are data: the
// role_permissions union of the assigned roles (either realm) or the full
// catalogue for super_admin. Operation-level superAdmin policy stays the only
// super_admin gate, enforced at the session layer.
func Has(user contracts.User, permission string) bool {
	for _, p := range user.Permissions {
		if p == permission {
			return true
		}
	}
	return false
}

func (s *Service) Login(ctx context.Context, input contracts.LoginInput, ip string, captcha, humanCheck bool, hours int) (contracts.Session, string, error) {
	return s.LoginForWorkspace(ctx, input, ip, captcha, humanCheck, hours, false)
}

// LoginForWorkspace uses the shared identity and session store, while requiring
// management access before a management-entry session can be created.
func (s *Service) LoginForWorkspace(ctx context.Context, input contracts.LoginInput, ip string, captcha, humanCheck bool, hours int, administrator bool) (contracts.Session, string, error) {
	if err := s.LoginAllowed(ctx, ip); err != nil {
		return contracts.Session{}, "", err
	}
	if len(input.Username) > 254 || len(input.Password) > 128 {
		return contracts.Session{}, "", ErrCredentials
	}
	key := strings.ToLower(strings.TrimSpace(input.Username))
	if !s.Limiter.Allow("ip:"+ip, 40, time.Minute) || !s.Limiter.Allow("account:"+key, 8, 15*time.Minute) {
		return contracts.Session{}, "", ErrRateLimited
	}
	if humanCheck && !administrator {
		if err := s.verifyHumanCheck(ctx, derefString(input.HumanCheckToken), derefString(input.HumanCheckRandstr), ip); err != nil {
			return contracts.Session{}, "", err
		}
	}
	if captcha && !s.Captchas.Consume(input.CaptchaID, input.CaptchaAnswer) {
		s.loginResult(ctx, ip, false)
		return contracts.Session{}, "", ErrCaptcha
	}
	select {
	case s.loginSlots <- struct{}{}:
		defer func() { <-s.loginSlots }()
	case <-ctx.Done():
		return contracts.Session{}, "", ctx.Err()
	}
	s.once.Do(func() { s.dummy, _ = HashPassword(Token()) })
	account, err := s.Store.FindAccount(ctx, key)
	hash := account.PasswordHash
	if err != nil {
		hash = s.dummy
	}
	valid := VerifyPassword(hash, input.Password)
	if err != nil || !valid || account.User.Status != "active" {
		s.loginResult(ctx, ip, false)
		return contracts.Session{}, "", ErrCredentials
	}
	if administrator && !HasManagementAccess(account.User) {
		s.loginResult(ctx, ip, false)
		return contracts.Session{}, "", ErrForbidden
	}
	session, token, err := s.issue(ctx, account.User, hours, account.PasswordHash, administrator)
	if err == nil && (session.MfaPending == nil || !*session.MfaPending) {
		s.loginResult(ctx, ip, true)
	}
	return session, token, err
}
func (s *Service) Issue(ctx context.Context, user contracts.User, hours int) (contracts.Session, string, error) {
	return s.issue(ctx, user, hours, "", false)
}
func (s *Service) issue(ctx context.Context, user contracts.User, hours int, credentialHash string, administrator bool) (contracts.Session, string, error) {
	token := Token()
	expires := int(time.Now().Add(time.Duration(hours) * time.Hour).Unix())
	if err := s.Store.CreateSession(ctx, Hash(token), user.ID, expires, credentialHash, administrator); err != nil {
		return contracts.Session{}, "", err
	}
	pending := false
	if _, _, err := s.Store.Session(ctx, Hash(token)); err != nil {
		if !errors.Is(err, ErrMFA) {
			return contracts.Session{}, "", err
		}
		pending = true
	}
	return contracts.Session{User: user, CsrfToken: CSRF(token), ExpiresAt: expires, MfaPending: &pending}, token, nil
}
func (s *Service) Session(ctx context.Context, token string) (contracts.Session, error) {
	if len(token) != 43 {
		return contracts.Session{}, ErrCredentials
	}
	user, expires, err := s.Store.Session(ctx, Hash(token))
	if errors.Is(err, ErrMFA) {
		return contracts.Session{}, ErrMFA
	}
	if err != nil || user.Status != "active" || expires <= int(time.Now().Unix()) {
		return contracts.Session{}, ErrCredentials
	}
	return contracts.Session{User: user, ExpiresAt: expires, CsrfToken: CSRF(token)}, nil
}
func (s *Service) Create(ctx context.Context, input contracts.UserCreate, actor string) (contracts.User, error) {
	input.Username = strings.ToLower(strings.TrimSpace(input.Username))
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	if !ValidateAccount(input.Username, input.Email, input.Password) || (input.Role != "" && !regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$`).MatchString(input.Role)) {
		return contracts.User{}, ErrInput
	}
	if input.Phone != nil {
		phone := strings.TrimSpace(*input.Phone)
		if phone == "" {
			input.Phone = nil
		} else if !ValidPhone(phone) {
			return contracts.User{}, ErrInput
		} else {
			input.Phone = &phone
		}
	}
	if err := s.passwordAllowed(ctx, input.Password); err != nil {
		return contracts.User{}, err
	}
	select {
	case s.loginSlots <- struct{}{}:
		defer func() { <-s.loginSlots }()
	case <-ctx.Done():
		return contracts.User{}, ctx.Err()
	}
	hash, err := HashPassword(input.Password)
	if err != nil {
		return contracts.User{}, err
	}
	input.Password = ""
	return s.Store.CreateUser(ctx, input, hash, actor)
}

// ResetUserPassword sets a member's password from the management surface: the
// operator supplies the replacement or the server generates a temporary one.
// The effective password comes back once so a generated temporary can be
// handed to the account holder; live sessions and tokens die with the old
// credential exactly like a role assignment does.
func (s *Service) ResetUserPassword(ctx context.Context, id string, input contracts.AdminPasswordResetInput, actor string) (string, error) {
	password := ""
	if input.Password != nil {
		password = strings.TrimSpace(*input.Password)
	}
	if password == "" {
		password = TempPassword()
	}
	if len(password) < 12 || len(password) > 128 {
		return "", ErrInput
	}
	if err := s.passwordAllowed(ctx, password); err != nil {
		return "", err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return "", err
	}
	if _, err = s.Store.ResetUserPassword(ctx, id, hash, actor); err != nil {
		return "", err
	}
	return password, nil
}

func (s *Service) AllowIP(ctx context.Context, ip string) error {
	if s.Settings == nil {
		return nil
	}
	values, err := s.Settings.Values(ctx)
	if err != nil {
		return err
	}
	if settings.IPBlocked(values, ip) {
		return ErrCredentials
	}
	return nil
}
func (s *Service) passwordAllowed(ctx context.Context, password string) error {
	if s.Settings == nil {
		return nil
	}
	values, err := s.Settings.Values(ctx)
	if err != nil {
		return err
	}
	if settings.BlockedText(values["account.password_blacklist"], password, true) {
		return ErrInput
	}
	return nil
}
