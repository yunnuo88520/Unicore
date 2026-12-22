// Author: yunnuo <ymz@ebox.vip>
// Description: Typed, grouped, profile-aware settings registry shared by Web and Desktop.
package settings

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/mail"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"github.com/yunnuo/unicore/assets/theme"
	"github.com/yunnuo/unicore/internal/branding"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/mailcontent"
)

var ErrInvalid = errors.New("invalid setting")
var ErrMailNotReady = errors.New("mail configuration must pass a delivery test")

type Store interface {
	ReadSettings(context.Context) (map[string]string, error)
	SaveSettings(context.Context, map[string]string, string) error
}
type SettingDefinition struct {
	Key, Type, Group, Label, Default string
	PlatformOnly                     bool
	Sensitive                        bool
	Validate                         func(string) bool
}

func text(max int) func(string) bool {
	return func(value string) bool { return utf8.ValidString(value) && utf8.RuneCountInString(value) <= max }
}
func oneOf(values ...string) func(string) bool {
	return func(value string) bool {
		for _, v := range values {
			if v == value {
				return true
			}
		}
		return false
	}
}
func integer(min, max int) func(string) bool {
	return func(value string) bool { i, err := strconv.Atoi(value); return err == nil && i >= min && i <= max }
}

// ValidAdminPath keeps API/install/assets and the old admin prefix out of ambiguous routes.
func ValidAdminPath(value string) bool {
	if !regexp.MustCompile(`^/[a-zA-Z][a-zA-Z0-9_-]{1,31}$`).MatchString(value) {
		return false
	}
	switch strings.ToLower(value) {
	case "/brand-assets", "/api", "/install", "/assets", "/settings", "/login", "/register", "/auth", "/workspaces":
		return false
	}
	return true
}
func ValidBaseURL(value string) bool {
	u, err := url.Parse(value)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && !strings.ContainsAny(value, "\r\n\x00") && u.User == nil && u.RawQuery == "" && u.Fragment == "" && (u.Path == "" || u.Path == "/")
}

var (
	icpNumberPattern    = regexp.MustCompile(`^(?:[京津冀晋蒙辽吉黑沪苏浙皖闽赣鲁豫鄂湘粤桂琼渝川黔滇藏陕甘青宁新]ICP备)?[0-9]{8,12}号?(?:-[0-9]{1,4}A?)?$`)
	policeNumberPattern = regexp.MustCompile(`^(?:[京津冀晋蒙辽吉黑沪苏浙皖闽赣鲁豫鄂湘粤桂琼渝川黔滇藏陕甘青宁新]公网安备)?[0-9]{12,18}(?:-[0-9]{1,4})?号?$`)
)

func validRegistrationNumber(value string, pattern *regexp.Regexp) bool {
	if value == "" {
		return true
	}
	if !text(40)(value) || strings.ContainsAny(value, "\r\n") {
		return false
	}
	normalized := strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return -1
		}
		return r
	}, value)
	normalized = strings.ReplaceAll(normalized, "－", "-")
	return pattern.MatchString(normalized)
}

var Definitions = append([]SettingDefinition{
	{"announcements.enabled", "boolean", "announcements", "平台公告", "true", true, false, oneOf("true", "false")},
	{"branding.logo", "string", "branding", "Logo", "", false, false, branding.ValidReference},
	{"branding.logo_dark", "string", "branding", "深色 Logo", "", false, false, branding.ValidReference},
	{"branding.favicon", "string", "branding", "站点图标", "", false, false, branding.ValidReference},
	{"branding.accent", "string", "branding", "品牌主色", "", false, false, branding.ValidAccent},
	{"branding.display_mode", "string", "branding", "品牌展示方式", "icon-title", true, false, oneOf("icon-title", "wordmark")},
	{"site.name", "string", "site", "站点名称", theme.Current.Brand.Name, false, false, func(v string) bool {
		return strings.TrimSpace(v) != "" && !strings.ContainsAny(v, "\r\n") && text(64)(v)
	}},
	{"site.description", "string", "site", "站点描述", "面向团队协作、个人本地工作与命令行工具的可扩展应用框架。选择合适的形态，构建自己的业务。", false, false, text(240)},
	{"site.home_enabled", "boolean", "site", "启用产品首页", "true", true, false, oneOf("true", "false")},
	{"site.base_url", "string", "site", "站点地址", "", true, false, func(v string) bool { return v == "" || (text(2048)(v) && ValidBaseURL(v)) }},
	{"site.admin_email", "string", "site", "管理员邮箱", "", true, false, func(v string) bool { return v == "" || ValidEmail(v) }},
	{"site.copyright", "string", "site", "页脚版权", "All Rights Reserved", false, false, text(160)},
	{"site.icp_number", "string", "site", "备案号（ICP）", "", false, false, func(v string) bool { return validRegistrationNumber(v, icpNumberPattern) }},
	{"site.icp_url", "string", "site", "备案查询链接", "https://beian.miit.gov.cn/", false, false, ValidPublicLink},
	{"site.police_number", "string", "site", "公安备案号", "", true, false, func(v string) bool { return validRegistrationNumber(v, policeNumberPattern) }},
	{"site.footer_html", "string", "site", "自定义页脚 HTML", "", true, false, func(v string) bool {
		return v == "" || (text(4000)(v) && !strings.Contains(v, "{{") && mailcontent.ValidateHTML(v) == nil)
	}},
	{"maintenance.enabled", "boolean", "maintenance", "开启维护模式", "false", true, false, oneOf("true", "false")},
	{"maintenance.message", "string", "maintenance", "维护提示信息", "", true, false, text(1000)},
	{"admin.path", "string", "admin", "管理后台路径", "/admin", true, false, ValidAdminPath},
	{"security.login_captcha", "boolean", "protection", "登录图形验证码", "true", true, false, oneOf("true", "false")},
	{"security.force_2fa", "boolean", "security", "强制双重验证", "false", true, false, oneOf("true", "false")},
	{"security.allow_disable_2fa", "boolean", "security", "允许关闭双重验证", "true", true, false, oneOf("true", "false")},
	{"security.session_hours", "integer", "security", "会话有效期（小时）", "24", true, false, integer(1, 168)},
	{"account.email_login_enabled", "boolean", "security", "邮箱验证码登录", "false", true, false, oneOf("true", "false")},
	{"account.password_reset_enabled", "boolean", "protection", "邮件找回密码", "false", true, false, oneOf("true", "false")},
	{"security.human_check_enabled", "boolean", "protection", "启用人机验证", "false", true, false, oneOf("true", "false")},
	{"security.human_check_provider", "string", "protection", "人机验证服务商", "turnstile", true, false, oneOf("turnstile", "tencent", "alibaba")},
	{"security.turnstile_site_key", "string", "protection", "Turnstile 站点密钥", "", true, false, text(200)},
	{"security.turnstile_secret_key", "string", "protection", "Turnstile 服务端密钥", "", true, true, text(200)},
	{"security.tencent_captcha_app_id", "string", "protection", "腾讯验证码 CaptchaAppId", "", true, false, text(64)},
	{"security.tencent_captcha_app_secret_key", "string", "protection", "腾讯验证码 AppSecretKey", "", true, true, text(128)},
	{"security.tencent_captcha_secret_id", "string", "protection", "腾讯云 SecretId", "", true, false, text(128)},
	{"security.tencent_captcha_secret_key", "string", "protection", "腾讯云 SecretKey", "", true, true, text(128)},
	{"security.tencent_captcha_region", "string", "protection", "腾讯验证码站点", "cn", true, false, oneOf("cn", "intl")},
	{"security.aliyun_captcha_access_key_id", "string", "protection", "阿里云 AccessKeyId", "", true, false, text(128)},
	{"security.aliyun_captcha_access_key_secret", "string", "protection", "阿里云 AccessKeySecret", "", true, true, text(256)},
	{"security.aliyun_captcha_scene_id", "string", "protection", "阿里验证码 SceneId", "", true, false, text(64)},
	{"security.aliyun_captcha_region", "string", "protection", "阿里验证码服务区域", "cn-shanghai", true, false, oneOf("cn-shanghai", "ap-southeast-1")},
	{"mail.host", "string", "mail", "SMTP 主机", "", true, false, func(v string) bool { return len(v) <= 253 && !strings.ContainsAny(v, "\r\n /@") }},
	{"mail.port", "integer", "mail", "SMTP 端口", "587", true, false, integer(1, 65535)},
	{"mail.tls", "string", "mail", "SMTP 加密方式", "starttls", true, false, oneOf("starttls", "tls", "plain")},
	{"mail.from", "string", "mail", "发件邮箱", "", true, false, func(v string) bool { return v == "" || ValidEmail(v) }},
	{"mail.from_name", "string", "mail", "发件人别名", "", true, false, func(v string) bool { return text(64)(v) && !strings.ContainsAny(v, "\r\n\x00") }},
	{"mail.username", "string", "mail", "SMTP 用户名", "", true, false, func(v string) bool { return text(254)(v) && !strings.ContainsAny(v, "\r\n") }},
	{"mail.password", "string", "mail", "SMTP 密钥", "", true, true, text(512)},
	{"mcp.enabled", "boolean", "mcp", "启用 MCP 服务", "false", true, false, oneOf("true", "false")},
	{"mcp.pat_enabled", "boolean", "mcp", "允许个人令牌接入", "true", true, false, oneOf("true", "false")},
	{"mcp.default_timeout_seconds", "integer", "mcp", "默认调用超时（秒）", "30", true, false, integer(1, 120)},
	{"mcp.max_request_bytes", "integer", "mcp", "请求体积上限（字节）", "1048576", true, false, integer(1024, 4194304)},
	{"mcp.max_result_bytes", "integer", "mcp", "结果体积上限（字节）", "262144", true, false, integer(1024, 1048576)},
	{"mcp.global_concurrency", "integer", "mcp", "全局并发上限", "64", true, false, integer(1, 256)},
	{"mcp.user_concurrency", "integer", "mcp", "单用户并发上限", "4", true, false, integer(1, 32)},
	{"mcp.credential_concurrency", "integer", "mcp", "单凭证并发上限", "2", true, false, integer(1, 16)},
	{"mcp.user_calls_per_minute", "integer", "mcp", "用户每分钟调用上限", "120", true, false, integer(1, 10000)},
	{"mcp.credential_calls_per_minute", "integer", "mcp", "凭证每分钟调用上限", "60", true, false, integer(1, 10000)},
	{"mcp.log_retention_days", "integer", "mcp", "调用记录保留天数", "30", true, false, integer(1, 180)},
	{"mcp.allowed_origins", "string", "mcp", "允许的浏览器 Origin", "", true, false, ValidMCPOrigins},
	{"mcp.oauth_enabled", "boolean", "mcp", "允许 OAuth 接入", "false", true, false, oneOf("true", "false")},
	{"mcp.write_enabled", "boolean", "mcp", "允许写入调用", "false", true, false, oneOf("true", "false")},
	{"mcp.dcr_enabled", "boolean", "mcp", "允许动态客户端注册", "false", true, false, oneOf("true", "false")},
}, append(append(append(OIDCDefinitions, StorageDefinitions...), RegistrationDefinitions...),
	append(append(append(SecurityDefinitions, MailTemplateDefinitions...), NotificationDefinitions...), LoggingDefinitions...)...)...)

// ValidPublicLink permits only explicit HTTPS links without credentials or header controls.
func ValidPublicLink(value string) bool {
	if value == "" {
		return true
	}
	u, err := url.Parse(value)
	return err == nil && text(2048)(value) && !strings.ContainsAny(value, "\r\n\x00") && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.Fragment == ""
}

// ValidMCPOrigins accepts a whitespace or comma separated list of exact
// browser origins: HTTPS anywhere, plain HTTP only for loopback development
// targets. Empty keeps the implicit same-origin trust. The same origin rules
// are enforced again at request time; this guard only bounds configuration.
func ValidMCPOrigins(value string) bool {
	if value == "" {
		return true
	}
	if len(value) > 2048 || strings.ContainsAny(value, "\r\n\x00") {
		return false
	}
	for _, origin := range strings.FieldsFunc(value, func(r rune) bool { return r == ' ' || r == ',' || r == '\t' }) {
		u, err := url.Parse(origin)
		if err != nil || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
			return false
		}
		switch u.Scheme {
		case "https":
			if u.Hostname() == "" {
				return false
			}
		case "http":
			host := u.Hostname()
			loopback := host == "localhost" || strings.HasSuffix(host, ".localhost")
			if !loopback {
				if address := net.ParseIP(host); address == nil || !address.IsLoopback() {
					return false
				}
			}
		default:
			return false
		}
	}
	return true
}

// ManagedGroup marks setting groups that never surface through the generic
// settings API: they have dedicated admin surfaces with their own
// permissions, CAS anchors and audit trails.
func ManagedGroup(group string) bool {
	return group == "mcp"
}

func ValidEmail(value string) bool {
	address, err := mail.ParseAddress(value)
	return err == nil && address.Address == value && len(value) <= 254 && !strings.ContainsAny(value, "\r\n")
}

type Secrets interface {
	Seal(string) string
	Open(string) (string, error)
}
type Service struct {
	Branding           *branding.Service
	NotificationWriter interface {
		SaveNotificationSettings(context.Context, map[string]string, string) error
	}
	// LoggingSweep applies log retention right after a logging.* save; it
	// stays nil where durable file logs are disabled.
	LoggingSweep interface{ Sweep() }
	Store        Store
	Secrets      Secrets
	mu           sync.Mutex
	Profile      contracts.Profile
}

func applies(_ SettingDefinition, profile contracts.Profile) bool {
	return profile == "web-platform"
}

// Raw is internal-only: HTTP must use List so secrets never enter responses.
func (s *Service) Raw(ctx context.Context) (map[string]string, error) {
	return s.readWithDefaults(ctx, true)
}

// Values returns all settings with compatibility defaults applied without
// decrypting sensitive keys. Sensitive keys are cleared so callers can never
// mistake ciphertext for plaintext.
func (s *Service) Values(ctx context.Context) (map[string]string, error) {
	return s.readWithDefaults(ctx, false)
}

// ValuesFrom clones an already-loaded raw settings map and applies compatibility
// and non-sensitive defaults without performing any database query or decryption.
func (s *Service) ValuesFrom(raw map[string]string) map[string]string {
	cloned := make(map[string]string, len(raw))
	for k, v := range raw {
		cloned[k] = v
	}
	values, _ := s.applyDefaults(cloned, false)
	return values
}

func (s *Service) readWithDefaults(ctx context.Context, decrypt bool) (map[string]string, error) {
	values, err := s.Store.ReadSettings(ctx)
	if err != nil {
		return nil, err
	}
	return s.applyDefaults(values, decrypt)
}

func (s *Service) applyDefaults(values map[string]string, decrypt bool) (map[string]string, error) {
	for _, key := range []string{"security.force_admin_2fa", "security.force_user_2fa"} {
		if _, ok := values[key]; !ok && values["security.force_2fa"] == "true" {
			values[key] = "true"
		}
	}
	// Preserve email verification on previously enabled installations until explicitly changed.
	if _, exists := values["account.email_verification_required"]; !exists && values["account.registration_enabled"] == "true" {
		values["account.email_verification_required"] = "true"
	}
	for _, d := range Definitions {
		if !applies(d, s.Profile) {
			continue
		}
		value, ok := values[d.Key]
		if !ok {
			value = d.Default
		}
		if d.Sensitive && value != "" {
			if !decrypt {
				values[d.Key] = ""
				continue
			}
			if s.Secrets == nil {
				return nil, errors.New("secret storage unavailable")
			}
			// Keep the randomized ciphertext revision for verification, never a fast password hash.
			if d.Key == "mail.password" {
				values["_mail_credential_revision"] = value
			}
			if d.Key == "oidc.client_secret" {
				values["_oidc_credential_revision"] = value
			}
			var err error
			value, err = s.Secrets.Open(value)
			if err != nil {
				return nil, err
			}
		}
		values[d.Key] = value
	}
	return values, nil
}
func (s *Service) List(ctx context.Context) (contracts.Settings, error) {
	values, err := s.Raw(ctx)
	if err != nil {
		return contracts.Settings{}, err
	}
	result := contracts.Settings{Items: []contracts.SettingEntry{}}
	if s.Profile == "web-platform" {
		result.Groups = registeredGroups()
	}
	for _, d := range Definitions {
		if !applies(d, s.Profile) {
			continue
		}
		if d.Key == "security.force_2fa" || branding.Managed(d.Key) || ManagedMailTemplate(d.Key) || ManagedNotification(d.Key) || d.Key == "announcements.enabled" || ManagedGroup(d.Group) {
			continue
		}
		value := values[d.Key]
		entry := contracts.SettingEntry{Key: d.Key, Value: value, ValueType: d.Type, Group: d.Group, Label: d.Label, Sensitive: d.Sensitive}
		presentField(&entry)
		if d.Sensitive {
			configured := value != ""
			entry.Configured = &configured
			entry.Value = ""
		}
		result.Items = append(result.Items, entry)
	}
	return result, nil
}
func (s *Service) Value(ctx context.Context, key string) (string, error) {
	for _, d := range Definitions {
		if d.Key == key && applies(d, s.Profile) {
			var (
				values map[string]string
				err    error
			)
			if d.Sensitive {
				values, err = s.Raw(ctx)
			} else {
				values, err = s.Values(ctx)
			}
			if err != nil {
				return "", err
			}
			return values[key], nil
		}
	}
	return "", ErrInvalid
}
func MailFingerprint(values map[string]string) string {
	selected := map[string]string{}
	for _, key := range []string{"mail.host", "mail.port", "mail.tls", "mail.from", "mail.username", "mail.password"} {
		selected[key] = values[key]
		if key == "mail.password" {
			selected[key] = values["_mail_credential_revision"]
		}
	}
	data, _ := json.Marshal(selected)
	digest := sha256.Sum256(data)
	return hex.EncodeToString(digest[:])
}
func MailConfigured(values map[string]string) bool {
	if values["mail.host"] == "" || !ValidEmail(values["mail.from"]) {
		return false
	}
	if values["mail.username"] != "" && values["mail.password"] == "" {
		return false
	}
	if values["mail.tls"] == "plain" {
		host := values["mail.host"]
		address := net.ParseIP(host)
		if host != "localhost" && (address == nil || !address.IsLoopback()) {
			return false
		}
	}
	return true
}
func MailReady(values map[string]string) bool {
	return MailConfigured(values) && values["mail.verified_fingerprint"] == MailFingerprint(values)
}
func (s *Service) MarkMailTested(ctx context.Context, fingerprint, actor string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	current, err := s.Raw(ctx)
	if err != nil {
		return err
	}
	if !MailConfigured(current) || MailFingerprint(current) != fingerprint {
		return ErrMailNotReady
	}
	return s.Store.SaveSettings(ctx, map[string]string{"mail.verified_fingerprint": fingerprint}, actor)
}
func (s *Service) Patch(ctx context.Context, input contracts.SettingPatch, actor string) (contracts.Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(input.Changes) == 0 || len(input.Changes) > len(Definitions) {
		return contracts.Settings{}, ErrInvalid
	}
	current, err := s.Raw(ctx)
	if err != nil {
		return contracts.Settings{}, err
	}
	values := map[string]string{}
	seen := map[string]bool{}
	for _, change := range input.Changes {
		if change.Key == "announcements.enabled" || ManagedMailTemplate(change.Key) || ManagedNotification(change.Key) || branding.Managed(change.Key) || change.Key == "storage.active" || seen[change.Key] {
			return contracts.Settings{}, ErrInvalid
		}
		seen[change.Key] = true
		found := false
		for _, d := range Definitions {
			if d.Key == change.Key {
				if !applies(d, s.Profile) || ManagedGroup(d.Group) {
					return contracts.Settings{}, ErrInvalid
				}
				clear := change.Clear != nil && *change.Clear
				if clear && (!d.Sensitive || change.Value != "") {
					return contracts.Settings{}, ErrInvalid
				}
				value := change.Value
				if d.Sensitive && value == "" && !clear {
					found = true
					break
				}
				if !d.Validate(value) {
					return contracts.Settings{}, ErrInvalid
				}
				current[d.Key] = value
				if d.Sensitive && value != "" {
					if s.Secrets == nil {
						return contracts.Settings{}, errors.New("secret storage unavailable")
					}
					value = s.Secrets.Seal(value)
				}
				if d.Key == "mail.password" {
					current["_mail_credential_revision"] = value
				}
				values[d.Key] = value
				found = true
				break
			}
		}
		if !found {
			return contracts.Settings{}, ErrInvalid
		}
	}
	if seen["security.force_2fa"] {
		for _, key := range []string{"security.force_admin_2fa", "security.force_user_2fa"} {
			if !seen[key] {
				current[key] = current["security.force_2fa"]
				values[key] = current[key]
			}
		}
	}
	if seen["security.force_admin_2fa"] || seen["security.force_user_2fa"] {
		values["security.force_2fa"] = "false"
		for _, key := range []string{"security.force_admin_2fa", "security.force_user_2fa"} {
			values[key] = current[key]
		}
	}
	if seen["account.registration_enabled"] && !seen["account.email_verification_required"] {
		values["account.email_verification_required"] = current["account.email_verification_required"]
	}
	if current["account.email_login_enabled"] == "true" || current["account.email_verification_required"] == "true" || current["account.password_reset_enabled"] == "true" {
		if !MailReady(current) {
			return contracts.Settings{}, ErrMailNotReady
		}
	}
	if current["oidc.enabled"] == "true" && !OIDCConfigured(current) {
		return contracts.Settings{}, ErrInvalid
	}
	if err = s.Store.SaveSettings(ctx, values, actor); err != nil {
		return contracts.Settings{}, err
	}
	if s.LoggingSweep != nil {
		for key := range values {
			if strings.HasPrefix(key, "logging.") {
				s.LoggingSweep.Sweep()
				break
			}
		}
	}
	return s.List(ctx)
}
func Defaults(profile contracts.Profile) map[string]string {
	values := map[string]string{}
	for _, d := range Definitions {
		if applies(d, profile) {
			values[d.Key] = d.Default
		}
	}
	return values
}

// Logo returns only the normalized public image; SMTP credentials remain internal.
func (s *Service) Logo(ctx context.Context) ([]byte, error) {
	if s.Branding == nil {
		return nil, nil
	}
	return s.Branding.Logo(ctx)
}

// MailBaseURL changes generated mail links without changing cookies or OIDC callbacks.
func MailBaseURL(values map[string]string, fallback string) string {
	if value := values["site.base_url"]; ValidBaseURL(value) {
		return strings.TrimRight(value, "/")
	}
	return strings.TrimRight(fallback, "/")
}

// AlertingRules reads the internal alert rule JSON; an empty value means the
// rule set was never initialized and the defaults apply.
func (s *Service) AlertingRules(ctx context.Context) (string, error) {
	values, err := s.Values(ctx)
	if err != nil {
		return "", err
	}
	return values["alerts.rules"], nil
}

// SaveAlertingRules persists the alert rule JSON under an internal key that
// never appears in the generic settings API.
func (s *Service) SaveAlertingRules(ctx context.Context, rulesJSON, actor string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.Store.SaveSettings(ctx, map[string]string{"alerts.rules": rulesJSON}, actor)
}
