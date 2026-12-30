// Author: yunnuo <ymz@ebox.vip>
// Description: Installation, authenticated platform routes and local settings; permissions are enforced here.
package httpadapter

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yunnuo/unicore/internal/adapter/storage/inboxsql"
	"github.com/yunnuo/unicore/internal/audit"
	"github.com/yunnuo/unicore/internal/branding"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/domain"
	"github.com/yunnuo/unicore/internal/files"
	"github.com/yunnuo/unicore/internal/install"
	"github.com/yunnuo/unicore/internal/mailer"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/runtime"
	"github.com/yunnuo/unicore/internal/scheduler"
	"github.com/yunnuo/unicore/internal/settings"
	"github.com/yunnuo/unicore/internal/usecase"
	apispec "github.com/yunnuo/unicore/packages/contracts"
)

var sessionCookie = buildinfo.CookieName("session")
var administratorSessionCookie = sessionCookie

func failure(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, contracts.ErrorResponse{Code: code, Message: message, RequestID: w.Header().Get("X-Request-ID")})
}
func webError(w http.ResponseWriter, err error) {
	// Unexpected handler failures must surface in the server log: response
	// bodies alone vanish when clients abort mid-flight.
	if err != nil && !errors.Is(err, platform.ErrInput) && !errors.Is(err, platform.ErrConflict) && !errors.Is(err, context.Canceled) {
		slog.Warn("handler error", "event", "http.handler_error", "error", err.Error())
	}
	var conflict *platform.AccountConflict
	if errors.As(err, &conflict) {
		message := "账号已存在，请使用其他用户名"
		if conflict.Field == "email" {
			message = "邮箱已注册，请直接登录或找回密码"
		}
		fields := map[string]string{conflict.Field: message}
		definition := contracts.ErrorCatalog["ACCOUNT_EXISTS"]
		writeJSON(w, definition.Status, contracts.ErrorResponse{Code: "ACCOUNT_EXISTS", Message: definition.Message, RequestID: w.Header().Get("X-Request-ID"), Fields: &fields})
		return
	}
	code := "INTERNAL_ERROR"
	switch {
	case errors.Is(err, platform.ErrMFA):
		code = "MFA_REQUIRED"
	case errors.Is(err, platform.ErrMFAInvalid):
		code = "MFA_INVALID"
	case errors.Is(err, platform.ErrMFAEnrollment):
		code = "MFA_ENROLLMENT_REQUIRED"
	case errors.Is(err, domain.ErrAnnouncementInvalid):
		code = "ANNOUNCEMENT_INVALID"
	case errors.Is(err, usecase.ErrEntityNotFound):
		code = "ENTITY_NOT_FOUND"
	case errors.Is(err, usecase.ErrEntityConflict):
		code = "ENTITY_CONFLICT"
	case noteErrorCode(err) != "":
		code = noteErrorCode(err)
	case errors.Is(err, files.ErrInvalid):
		code = "FILE_INVALID"
	case errors.Is(err, files.ErrNotFound):
		code = "FILE_NOT_FOUND"
	case errors.Is(err, files.ErrBusy):
		code = "FILE_BUSY"
	case errors.Is(err, files.ErrNotReady):
		code = "STORAGE_NOT_READY"
	case errors.Is(err, files.ErrUnavailable):
		code = "STORAGE_UNAVAILABLE"
	case errors.Is(err, branding.ErrUploadTooLarge):
		code = "BRAND_UPLOAD_TOO_LARGE"
	case errors.Is(err, branding.ErrImageTooLarge):
		code = "BRAND_IMAGE_TOO_LARGE"
	case errors.Is(err, branding.ErrInvalid):
		code = "BRAND_INVALID"
	case errors.Is(err, platform.ErrOIDCUnavailable):
		code = "OIDC_UNAVAILABLE"
	case errors.Is(err, platform.ErrOIDC), errors.Is(err, platform.ErrOIDCLinkRequired):
		code = "OIDC_FAILED"
	case errors.Is(err, platform.ErrLocalLoginRequired):
		code = "LOCAL_PASSWORD_REQUIRED"
	case errors.Is(err, settings.ErrMailNotReady):
		code = "MAIL_NOT_READY"
	case errors.Is(err, mailer.ErrChannelUnavailable):
		code = "NOTIFICATION_CHANNEL_DELIVERY_FAILED"
	case errors.Is(err, mailer.ErrChannelNotReady):
		code = "NOTIFICATION_CHANNEL_NOT_READY"
	case errors.Is(err, mailer.ErrUnavailable):
		code = "MAIL_DELIVERY_FAILED"
	case errors.Is(err, platform.ErrFlowDisabled):
		code = "ACCOUNT_FLOW_DISABLED"
	case errors.Is(err, platform.ErrAccountToken):
		code = "TOKEN_INVALID"
	case errors.Is(err, install.ErrToken):
		code = "BOOTSTRAP_TOKEN_INVALID"
	case errors.Is(err, install.ErrInstalled):
		code = "ALREADY_INSTALLED"
	case errors.Is(err, install.ErrTaken):
		code = "DATABASE_INITIALIZED"
	case errors.Is(err, install.ErrNotEmpty):
		code = "DATABASE_NOT_EMPTY"
	case errors.Is(err, install.ErrDatabase):
		code = "DATABASE_UNAVAILABLE"
	case errors.Is(err, install.ErrInput), errors.Is(err, platform.ErrInput), errors.Is(err, settings.ErrInvalid), errors.Is(err, inboxsql.ErrInvalid):
		code = "INVALID_INPUT"
	case errors.Is(err, platform.ErrCredentials):
		code = "INVALID_CREDENTIALS"
	case errors.Is(err, platform.ErrTokenScope):
		code = "TOKEN_SCOPE_DENIED"
	case errors.Is(err, platform.ErrForbidden):
		code = "PERMISSION_DENIED"
	case errors.Is(err, platform.ErrMenuRolePermissionMissing):
		code = "MENU_ROLE_PERMISSION_MISSING"
	// Bare conflicts (menu version CAS, role name uniqueness races) read as
	// generic record conflicts; account duplicates keep their dedicated
	// AccountConflict branch above, and post conflicts map below.
	case errors.Is(err, platform.ErrConflict):
		code = "ENTITY_CONFLICT"
	case errors.Is(err, platform.ErrPostConflict):
		code = "POST_CONFLICT"
	case errors.Is(err, platform.ErrRoleConflict):
		code = "ROLE_CODE_CONFLICT"
	case errors.Is(err, platform.ErrDepartmentInUse):
		code = "DEPARTMENT_IN_USE"
	case errors.Is(err, platform.ErrDepartmentConflict):
		code = "DEPARTMENT_CODE_CONFLICT"
	case errors.Is(err, platform.ErrDepartmentLeaderInvalid):
		code = "DEPARTMENT_LEADER_INVALID"
	case errors.Is(err, platform.ErrDepartmentDisabled):
		code = "DEPARTMENT_DISABLED"
	case errors.Is(err, platform.ErrPostInUse):
		code = "POST_IN_USE"
	case errors.Is(err, platform.ErrLastAdmin):
		code = "LAST_SUPER_ADMIN"
	case errors.Is(err, platform.ErrRateLimited):
		code = "RATE_LIMITED"
	case errors.Is(err, platform.ErrCaptcha):
		code = "CAPTCHA_INVALID"
	case errors.Is(err, platform.ErrHumanCheck):
		code = "HUMAN_CHECK_FAILED"
	case errors.Is(err, platform.ErrHumanCheckConfig):
		code = "HUMAN_CHECK_NOT_CONFIGURED"
	case errors.Is(err, scheduler.ErrScheduleInvalid):
		code = "TASK_SCHEDULE_INVALID"
	case errors.Is(err, scheduler.ErrExecutorUnknown):
		code = "TASK_EXECUTOR_UNKNOWN"
	case errors.Is(err, scheduler.ErrBuiltinImmutable):
		code = "TASK_BUILTIN_IMMUTABLE"
	case errors.Is(err, scheduler.ErrTaskNotFound):
		code = "TASK_NOT_FOUND"
	case errors.Is(err, scheduler.ErrTaskExists):
		code = "TASK_NAME_EXISTS"
	}
	definition := contracts.ErrorCatalog[code]
	failure(w, definition.Status, code, definition.Message)
}
func success(w http.ResponseWriter, data any) {
	writeJSON(w, 200, struct {
		Code      string `json:"code"`
		Message   string `json:"message"`
		Data      any    `json:"data"`
		RequestID string `json:"request_id"`
	}{"OK", "", data, w.Header().Get("X-Request-ID")})
}
func decode(w http.ResponseWriter, r *http.Request, value any) bool {
	operation, _ := apispec.Lookup(strings.ToLower(r.Method), chi.RouteContext(r.Context()).RoutePattern())
	return decodeOperation(w, r, value, operation)
}

func decodeOperation(w http.ResponseWriter, r *http.Request, value any, operation apispec.Operation) bool {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		failure(w, 415, "UNSUPPORTED_MEDIA_TYPE", "请使用 application/json")
		return false
	}
	limit := 64 * 1024
	if operation.Policy.MaxBodyBytes > 0 {
		limit = operation.Policy.MaxBodyBytes
	}
	r.Body = http.MaxBytesReader(w, r.Body, int64(limit))
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		failure(w, 413, "BODY_TOO_LARGE", "请求体过大")
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(value); err != nil {
		failure(w, 400, "INVALID_JSON", "JSON 格式不正确或请求体过大")
		return false
	}
	if decoder.Decode(&struct{}{}) != io.EOF {
		failure(w, 400, "INVALID_JSON", "只允许一个 JSON 对象")
		return false
	}
	schema := operation.RequestBody.Content["application/json"].Schema.Ref
	if schema != "" {
		fields := apispec.ValidateJSON(strings.TrimPrefix(schema, "#/components/schemas/"), raw)
		return validationResult(w, fields)
	}
	return true
}

func validateInput(w http.ResponseWriter, r *http.Request, value any) bool {
	operation, ok := apispec.Lookup(strings.ToLower(r.Method), chi.RouteContext(r.Context()).RoutePattern())
	if !ok {
		return true
	}
	schema := operation.RequestBody.Content["application/json"].Schema.Ref
	if schema == "" {
		return true
	}
	raw, _ := json.Marshal(value)
	return validationResult(w, apispec.ValidateJSON(strings.TrimPrefix(schema, "#/components/schemas/"), raw))
}
func validationResult(w http.ResponseWriter, fields map[string]string) bool {
	if len(fields) == 0 {
		return true
	}
	definition := contracts.ErrorCatalog["INVALID_INPUT"]
	writeJSON(w, definition.Status, contracts.ErrorResponse{Code: "INVALID_INPUT", Message: definition.Message, RequestID: w.Header().Get("X-Request-ID"), Fields: &fields})
	return false
}

// sameOrigin only rejects requests with positive cross-site evidence. Browsers
// assert Sec-Fetch-Site and JavaScript cannot forge it, so same-page requests
// stay accepted even when a gateway or tunnel rewrites Host. Legacy clients
// without fetch metadata fall back to a strict Origin/Host comparison; clients
// that send neither (curl, SDK) are not CSRF-relevant.
func sameOrigin(r *http.Request) bool {
	if r.Method == "GET" || r.Method == "HEAD" {
		return true
	}
	switch r.Header.Get("Sec-Fetch-Site") {
	case "same-origin":
		return true
	case "cross-site":
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, err := url.Parse(origin)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
			return false
		}
		return u.Host == r.Host
	}
	return true
}
func administratorRequest(r *http.Request) bool {
	return strings.HasPrefix(relativeAPIPath(r), "/admin/")
}
func identityCookie(r *http.Request) string {

	return sessionCookie
}
func rawSession(r *http.Request) string {
	if bearer, ok := bearerFrom(r); ok {
		return bearer.RawSession
	}
	cookie, err := r.Cookie(identityCookie(r))
	if err != nil {
		return ""
	}
	return cookie.Value
}
func require(manager *install.Manager, w http.ResponseWriter, r *http.Request, permission string) (contracts.Session, bool) {
	session, ok := r.Context().Value(policySessionKey{}).(contracts.Session)
	if !ok {
		var resolved bool
		session, resolved = resolveSession(manager, w, r)
		if !resolved {
			return session, false
		}
	}
	if permission != "" && !platform.Has(session.User, permission) {
		webError(w, platform.ErrForbidden)
		// The handler layer re-checks points the policy middleware already
		// gated; those denials deserve the same audit trail.
		recordDenial(manager, r, &session, "authz.denied", "reason=permission; point="+permission)
		return session, false
	}
	identity := manager.Identity(administratorRequest(r))
	if identity != nil && identity.Personal != nil && !strings.Contains(r.URL.Path, "/account/") && !strings.HasSuffix(r.URL.Path, "/auth/logout") && !strings.HasSuffix(r.URL.Path, "/auth/session") {
		if err := identity.Personal.CheckMFAEnrollment(r.Context(), rawSession(r)); err != nil {
			webError(w, err)
			return session, false
		}
	}
	m, _ := audit.From(r.Context())
	m.ActorName = session.User.Username
	*r = *r.WithContext(audit.With(r.Context(), m))
	return session, true
}
func coreAccess(manager *install.Manager, w http.ResponseWriter, r *http.Request) bool {
	if !manager.Installed() {
		failure(w, 409, "INSTALL_REQUIRED", "请先完成安装")
		return false
	}
	_, _, _, profile := manager.Services()
	if profile == runtime.WebPlatform {
		permission := ""
		if administratorRequest(r) {
			permission = "admin:access"
		}
		_, ok := require(manager, w, r, permission)
		return ok
	}
	// Revised decision D3: every standalone local surface, session or not,
	// demands a loopback Host and TCP peer, so LAN deployment cannot reach
	// core execution, inbox or events.
	if !localLoopback(r) {
		failure(w, 403, "PERMISSION_DENIED", "本机能力仅允许在本机访问")
		return false
	}
	return true
}
func metadata(config Config, r *http.Request) contracts.Bootstrap {
	_, service, _, profile := config.Install.Services()
	identity := config.Install.Identity(administratorRequest(r))
	data := runtime.Metadata(profile, config.Metadata.DeploymentKind)
	data.Stage = "M3b"
	data.Installed = config.Install.Installed()
	var (
		settingsValues map[string]string
		hasSettings    bool
	)
	if service != nil && profile == runtime.WebPlatform {
		if cached, ok := r.Context().Value(requestSettingsKey{}).(*requestSettingsSnapshot); ok && cached != nil && cached.err == nil {
			settingsValues = service.ValuesFrom(cached.values)
			hasSettings = true
		} else if loaded, err := service.Values(r.Context()); err == nil {
			settingsValues = loaded
			hasSettings = true
		}
	}
	data.AdminPath = ""
	if administratorRequest(r) {
		if hasSettings {
			data.AdminPath = config.Install.AdminPathFrom(settingsValues)
		} else {
			data.AdminPath = config.Install.AdminPath(r.Context())
		}
	}
	realm := "user"
	if administratorRequest(r) {
		realm = "administrator"
	}
	data.IdentityRealm = &realm
	data.Capabilities.Updater = config.Updates != nil && data.Installed
	data.Capabilities.Installation = true
	data.Capabilities.Database = data.Installed
	data.Capabilities.Settings = data.Installed && data.Profile == runtime.WebPlatform
	data.Capabilities.Authentication = data.Installed && identity != nil
	// Every profile reports the contract-reference flag truthfully: the built-in
	// API docs page and its navigation entry gate on this capability.
	data.Capabilities.ApiDocs = config.APIDocs
	if service != nil && profile == runtime.WebPlatform {
		if service.Branding != nil {
			if value, err := service.Branding.Snapshot(r.Context(), false); err == nil {
				data.Branding = &value
			}
		}
		if hasSettings {
			data.SiteName = settingsValues["site.name"]
			homeEnabled := settingsValues["site.home_enabled"] == "true"
			data.HomeEnabled = &homeEnabled
			desc := settingsValues["site.description"]
			data.SiteDescription = &desc
			copyright := settingsValues["site.copyright"]
			data.SiteCopyright = &copyright
			icp := settingsValues["site.icp_number"]
			data.SiteIcpNumber = &icp
			icpURL := settingsValues["site.icp_url"]
			data.SiteIcpUrl = &icpURL
			police := settingsValues["site.police_number"]
			data.SitePoliceNumber = &police
			footerHTML := settingsValues["site.footer_html"]
			data.SiteFooterHtml = &footerHTML
			maintEnabled := settingsValues["maintenance.enabled"] == "true"
			data.MaintenanceEnabled = &maintEnabled
			maintMsg := settingsValues["maintenance.message"]
			data.MaintenanceMessage = &maintMsg
		}
	}
	if identity != nil {
		if session, err := requestIdentitySession(r, identity); err == nil && (!administratorRequest(r) || platform.HasManagementAccess(session.User)) {
			data.CurrentUser = &session.User
			if platform.HasManagementAccess(session.User) {
				if hasSettings {
					data.AdminPath = config.Install.AdminPathFrom(settingsValues)
				} else {
					data.AdminPath = config.Install.AdminPath(r.Context())
				}
			}
			data.CsrfToken = &session.CsrfToken
			if entries, err := identity.Store.ListMenuConfig(r.Context()); err == nil {
				// The shared navigation is projected per surface and per member
				// grants; the frontend renders only this projected tree. The
				// landing path rides the same projection so a signed-in account
				// without any reachable page resolves to the no-access terminal
				// state instead of a dead-end denial at the workspace root.
				surface := "user"
				if administratorRequest(r) {
					surface = "administrator"
				}
				projected := platform.NavigationFor(contracts.Navigation{Version: entries.Version, Sections: entries.Sections, Nodes: entries.Nodes}, session.User, surface)
				data.Navigation = &projected
				if home := platform.WorkspaceHome(projected, session.User, surface, data.Capabilities); home != "" {
					data.WorkspaceHome = &home
				}
			}
			if identity.Personal != nil {
				err := identity.Personal.CheckMFAEnrollment(r.Context(), rawSession(r))
				if err == nil {
					required := false
					data.MfaEnrollmentRequired = &required
				} else if errors.Is(err, platform.ErrMFAEnrollment) {
					required := true
					data.MfaEnrollmentRequired = &required
				}
			}
		} else if errors.Is(err, platform.ErrMFA) && identity.Personal != nil {
			if pending, e := identity.Personal.Pending(r.Context(), rawSession(r)); e == nil && (!administratorRequest(r) || platform.HasManagementAccess(pending.User)) {
				yes := true
				data.MfaPending = &yes
				data.CsrfToken = &pending.CsrfToken
			}
		}
	}
	if profile == runtime.WebPlatform && (!administratorRequest(r) || data.CurrentUser == nil) {
		// Signed-in members keep the version string so the shared sidebar badge
		// renders on the member workspace too; build coordinates and the update
		// capability stay administrator-only, and anonymous visitors learn nothing.
		if data.CurrentUser == nil {
			data.Version = ""
		}
		data.Commit = ""
		data.BuildTime = ""
		data.Capabilities.Updater = false
	}
	return data
}
func setSession(manager *install.Manager, w http.ResponseWriter, token string, expires int, r *http.Request) {
	setSessionCookie(manager, w, token, expires, identityCookie(r))
}
func setSessionCookie(manager *install.Manager, w http.ResponseWriter, token string, expires int, name string) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: token, Path: "/", HttpOnly: true, Secure: strings.HasPrefix(manager.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, Expires: time.Unix(int64(expires), 0), MaxAge: expires - int(time.Now().Unix())})
}
func ip(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// localLoopback is the shared standalone local-surface boundary: the request
// Host and the TCP peer must both be loopback (literal address or localhost),
// mirroring the /updates transport rule for settings, monitor, core execution,
// inbox and events.
func localLoopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		host = r.Host
	}
	remote, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(host)
	peer := net.ParseIP(remote)
	return (host == "localhost" || (ip != nil && ip.IsLoopback())) && peer != nil && peer.IsLoopback()
}
func super(user contracts.User) bool {
	return platform.IsSuper(user)
}

func validUserListFilters(status, loginMethod string) bool {
	statusOK := status == "" || status == "active" || status == "pending" || status == "disabled"
	loginOK := loginMethod == "" || loginMethod == "local_password" || loginMethod == "enterprise_sso"
	return statusOK && loginOK
}

func mountWeb(api chi.Router, config Config) {
	mountBranding(api, config)
	mountStorage(api, config)
	mountNotes(api, config)
	mountAnnouncements(api, config)
	manager := config.Install
	mountAccounts(api, config)
	mountRoles(api, config)
	mountDepartments(api, config)
	mountPosts(api, config)
	mountAPIOperations(api, config)
	mountMenus(api, config)
	mountTasks(api, config)
	mountDashboard(api, config)
	mountMonitor(api, config)
	mountInbox(api, config)
	mountMCP(api, config)
	mountEvents(api, config)
	mountLogStream(api, config)
	mountDictionaries(api, config)
	mountXlsx(api, config)
	mountOIDC(api, config)
	limiter := platform.NewLimiter()
	// Status includes the declared Web allowlist; Complete enforces it independently.
	api.Get("/install/status", func(w http.ResponseWriter, r *http.Request) { success(w, manager.Status()) })
	api.Post("/install/verify-db", func(w http.ResponseWriter, r *http.Request) {
		if !limiter.Allow("install:"+ip(r), 15, time.Minute) {
			webError(w, platform.ErrRateLimited)
			return
		}
		var input contracts.DatabaseInput
		if !decode(w, r, &input) {
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 7*time.Second)
		defer cancel()
		result, err := manager.Verify(ctx, r.Header.Get("X-Bootstrap-Token"), input)
		if err != nil {
			webError(w, err)
			return
		}
		success(w, result)
	})
	api.Post("/install/complete", func(w http.ResponseWriter, r *http.Request) {
		if !limiter.Allow("install:"+ip(r), 15, time.Minute) {
			webError(w, platform.ErrRateLimited)
			return
		}
		var input contracts.InstallInput
		if !decode(w, r, &input) {
			return
		}
		// A fresh installation can execute many sequential DDL statements.
		// Extend only this response, leaving time to return a failure to the SDK.
		const installTimeout = 40 * time.Second
		_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(installTimeout + 5*time.Second))
		ctx, cancel := context.WithTimeout(r.Context(), installTimeout)
		defer cancel()
		result, user, err := manager.Complete(ctx, r.Header.Get("X-Bootstrap-Token"), input)
		if err != nil {
			webError(w, err)
			return
		}
		if user.ID != "" {
			identity := manager.Identity(true)
			issueCtx, issueCancel := context.WithTimeout(r.Context(), 3*time.Second)
			defer issueCancel()
			session, token, err := identity.Issue(issueCtx, user, 24)
			if err != nil {
				failure(w, 500, "INSTALL_COMMITTED", "安装已完成，请前往登录页面")
				return
			}
			setSessionCookie(manager, w, token, session.ExpiresAt, administratorSessionCookie)
		}
		success(w, result)
	})
	mountAuthentication(api, config)
	mountTokens(api, config)
	mountPersonal(api, config)
	mountLogs(api, config)
	for _, administrators := range []bool{false, true} {
		path, permission := "/admin/users", "users"
		if administrators {
			path, permission = "/admin/administrators", "administrators"
		}
		api.Get(path, func(w http.ResponseWriter, r *http.Request) {
			actor, ok := require(manager, w, r, permission+":read")
			if !ok {
				return
			}
			page, _ := strconv.Atoi(r.URL.Query().Get("page"))
			size, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
			if page < 1 {
				page = 1
			}
			if page > 100000 {
				page = 100000
			}
			if size < 1 || size > 100 {
				size = 20
			}
			query, err := userListQuery(r, page, size)
			if err != nil {
				webError(w, err)
				return
			}
			identity := manager.Identity(administrators)
			data, err := identity.Store.ListUsersScoped(r.Context(), actor.User, query)
			if err != nil {
				webError(w, err)
				return
			}
			success(w, data)
		})
		api.Post(path, func(w http.ResponseWriter, r *http.Request) {
			actor, ok := require(manager, w, r, permission+":create")
			if !ok {
				return
			}
			var input contracts.UserCreate
			if !decode(w, r, &input) {
				return
			}
			// Roles never cross realms: the repository validates that
			// administrator accounts take super_admin or an administrator-realm
			// custom role, and user accounts a user-realm role.
			identity := manager.Identity(administrators)
			data, err := identity.Create(r.Context(), input, actor.User.ID)
			if err != nil {
				webError(w, err)
				return
			}
			success(w, data)
		})
		api.Patch(path+"/{id}", func(w http.ResponseWriter, r *http.Request) {
			actor, ok := require(manager, w, r, permission+":update")
			if !ok {
				return
			}
			var input contracts.UserUpdate
			if !decode(w, r, &input) {
				return
			}
			// An omitted or empty role keeps the current assignment; a non-empty
			// role must belong to the identity realm (validated against the
			// database) and the last active super_admin stays protected.
			identity := manager.Identity(administrators)
			data, err := identity.Store.UpdateUser(r.Context(), chi.URLParam(r, "id"), input, actor.User.ID)
			if err != nil {
				webError(w, err)
				return
			}
			success(w, data)
		})
		// The management password reset is a member-account capability: the
		// contract declares it for /admin/users only, so the administrator
		// alias never mounts it and an undeclared route would fail closed.
		if !administrators {
			api.Get(path+"/{id}/access", func(w http.ResponseWriter, r *http.Request) {
				actor, ok := require(manager, w, r, "users:read")
				if !ok {
					return
				}
				identity := manager.Identity(false)
				data, err := identity.Store.UserAccess(r.Context(), chi.URLParam(r, "id"), actor.User.ID)
				if err != nil {
					webError(w, err)
					return
				}
				success(w, data)
			})
			api.Post(path+"/{id}/password", func(w http.ResponseWriter, r *http.Request) {
				actor, ok := require(manager, w, r, "users:credentials:write")
				if !ok {
					return
				}
				if bearer, ok := bearerFrom(r); ok && bearer.Credential.Kind == "pat" {
					webError(w, platform.ErrForbidden)
					return
				}
				var input contracts.AdminPasswordResetInput
				if !decode(w, r, &input) {
					return
				}
				identity := manager.Identity(false)
				password, err := identity.ResetUserPassword(r.Context(), chi.URLParam(r, "id"), input, actor.User.ID)
				if err != nil {
					webError(w, err)
					return
				}
				success(w, contracts.AdminPasswordReset{Password: password})
			})
		}
	}

	for _, admin := range []bool{false, true} {
		prefix := "/settings"
		if admin {
			prefix = "/admin/settings"
		}
		check := func(w http.ResponseWriter, r *http.Request) (*settings.Service, string, bool) {
			_, service, _, profile := manager.Services()
			if service == nil {
				failure(w, 409, "INSTALL_REQUIRED", "请先完成安装")
				return nil, "", false
			}
			if admin {
				permission := "settings:read"
				if r.Method == "PATCH" {
					permission = "settings:write"
				}
				session, ok := require(manager, w, r, permission)
				return service, session.User.ID, ok
			}
			if profile == runtime.WebPlatform {
				failure(w, 404, "NOT_FOUND", "请使用受保护的平台设置接口")
				return nil, "", false
			}
			if !localLoopback(r) {
				failure(w, 403, "PERMISSION_DENIED", "本机能力仅允许在本机访问")
				return nil, "", false
			}
			return service, "local", true
		}
		api.Get(prefix, func(w http.ResponseWriter, r *http.Request) {
			service, _, ok := check(w, r)
			if !ok {
				return
			}
			data, err := service.List(r.Context())
			if err != nil {
				webError(w, err)
				return
			}
			success(w, data)
		})
		api.Patch(prefix, func(w http.ResponseWriter, r *http.Request) {
			service, actor, ok := check(w, r)
			if !ok {
				return
			}
			var input contracts.SettingPatch
			if !decode(w, r, &input) {
				return
			}
			data, err := service.Patch(r.Context(), input, actor)
			if err != nil {
				webError(w, err)
				return
			}
			success(w, data)
		})
	}
}

// userListQuery is shared by account pages and XLSX exports. Both paths retain
// the same data-scope filtering in ListUsersScoped.
func userListQuery(r *http.Request, page, size int) (platform.UserListQuery, error) {
	values := r.URL.Query()
	query := platform.UserListQuery{Search: values.Get("search"), Page: page, Size: size, RoleID: values.Get("role_id"), PostID: values.Get("post_id"), DepartmentID: values.Get("department_id"), Status: values.Get("status"), LoginMethod: values.Get("login_method")}
	if value := values.Get("include_descendants"); value != "" {
		if value != "true" && value != "false" {
			return query, platform.ErrInput
		}
		query.IncludeDescendants = value == "true"
	}
	if len(query.Search) > 128 || len(query.RoleID) > 64 || len(query.PostID) > 64 || len(query.DepartmentID) > 64 || !validUserListFilters(query.Status, query.LoginMethod) {
		return query, platform.ErrInput
	}
	return query, nil
}
