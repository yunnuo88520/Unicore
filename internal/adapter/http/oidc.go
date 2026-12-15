// Author: yunnuo <ymz@ebox.vip>
// Description: Platform-only OIDC routes, fixed callback and browser proof cookies.
package httpadapter

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

var (
	oidcCookie              = buildinfo.CookieName("oidc_browser")
	administratorOIDCCookie = buildinfo.CookieName("administrator_oidc_browser")
	oidcBindCookie          = buildinfo.CookieName("oidc_bind")
)

func mountOIDC(api chi.Router, config Config) {
	m := config.Install
	service := func(w http.ResponseWriter, r *http.Request) *platform.OIDC {
		s := m.OIDCService(administratorRequest(r))
		if s == nil {
			failure(w, 404, "NOT_FOUND", "此运行形态不提供企业登录")
		}
		return s
	}
	cookie := func(w http.ResponseWriter, r *http.Request, value string, age int) {
		name, path := oidcCookie, "/api/v1/auth/oidc/callback"
		if administratorRequest(r) {
			name, path = administratorOIDCCookie, "/api/v1/admin/auth/oidc/callback"
		}
		http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: path, HttpOnly: true, Secure: strings.HasPrefix(m.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, MaxAge: age})
	}
	for _, prefix := range []string{"", "/admin"} {
		api.Get(prefix+"/auth/oidc", func(w http.ResponseWriter, r *http.Request) {
			s := service(w, r)
			if s == nil {
				return
			}
			info, err := s.Info(r.Context(), "")
			if err != nil {
				webError(w, err)
				return
			}
			success(w, info)
		})
		api.Get(prefix+"/account/oidc", func(w http.ResponseWriter, r *http.Request) {
			a, ok := require(m, w, r, "")
			if !ok {
				return
			}
			s := service(w, r)
			if s == nil {
				return
			}
			info, err := s.Info(r.Context(), a.User.ID)
			if err != nil {
				webError(w, err)
				return
			}
			success(w, info)
		})
		for _, link := range []bool{false, true} {
			path := "/auth/oidc/start"
			if link {
				path = "/account/oidc/link"
			}
			api.Post(prefix+path, func(w http.ResponseWriter, r *http.Request) {
				s := service(w, r)
				if s == nil {
					return
				}
				var user contracts.User
				input := contracts.OIDCPasswordInput{}
				if link {
					a, ok := require(m, w, r, "")
					if !ok {
						return
					}
					user = a.User
					if !decode(w, r, &input) {
						return
					}
				}
				ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
				defer cancel()
				u, browser, err := s.Start(ctx, user, input.Password, rawSession(r), ip(r))
				if err != nil {
					webError(w, err)
					return
				}
				cookie(w, r, browser, 300)
				success(w, contracts.OIDCStart{AuthorizationUrl: u})
			})
		}
		api.Post(prefix+"/account/oidc/totp", func(w http.ResponseWriter, r *http.Request) {
			a, ok := require(m, w, r, "")
			if !ok {
				return
			}
			s := service(w, r)
			if s == nil {
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
			defer cancel()
			u, browser, err := s.StartTOTP(ctx, a.User, rawSession(r), ip(r))
			if err != nil {
				webError(w, err)
				return
			}
			cookie(w, r, browser, 300)
			success(w, contracts.OIDCStart{AuthorizationUrl: u})
		})
		api.Post(prefix+"/account/oidc/unlink", func(w http.ResponseWriter, r *http.Request) {
			a, ok := require(m, w, r, "")
			if !ok {
				return
			}
			s := service(w, r)
			if s == nil {
				return
			}
			var input contracts.OIDCPasswordInput
			if !decode(w, r, &input) {
				return
			}
			session, token, err := s.Unlink(r.Context(), a.User, input.Password, rawSession(r), ip(r))
			if err != nil {
				webError(w, err)
				return
			}
			setSession(m, w, token, session.ExpiresAt, r)
			success(w, session)
		})

	}
	api.Post("/admin/settings/oidc/check", func(w http.ResponseWriter, r *http.Request) {
		if _, ok := require(m, w, r, "settings:write"); !ok {
			return
		}
		s := service(w, r)
		if s == nil {
			return
		}
		_, _, identity, _ := m.Services()
		if !identity.Limiter.Allow("oidc-check:"+ip(r), 10, time.Minute) {
			webError(w, platform.ErrRateLimited)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		endpoints, err := s.Check(ctx)
		if err != nil {
			webError(w, err)
			return
		}
		success(w, contracts.OIDCCheckInfo{AuthorizationUrl: endpoints["authorize"], TokenUrl: endpoints["token"], UserinfoUrl: endpoints["userinfo"], JwksUrl: endpoints["jwks"]})
	})
	api.Post("/auth/oidc/bind-login", func(w http.ResponseWriter, r *http.Request) {
		s := m.OIDCService(false)
		if s == nil {
			failure(w, 404, "NOT_FOUND", "此运行形态不提供企业登录")
			return
		}
		var input contracts.OIDCBindLoginInput
		if !decode(w, r, &input) {
			return
		}
		proof := ""
		if c, err := r.Cookie(oidcBindCookie); err == nil {
			proof = c.Value
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		session, token, err := s.BindLogin(ctx, input.State, proof, input.Email, input.Password, ip(r))
		http.SetCookie(w, &http.Cookie{Name: oidcBindCookie, Value: "", Path: "/api/v1/auth/oidc", HttpOnly: true, Secure: strings.HasPrefix(m.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, MaxAge: -1})
		if err != nil {
			webError(w, err)
			return
		}
		setSession(m, w, token, session.ExpiresAt, r)
		success(w, session)
	})
	for _, admin := range []bool{false, true} {
		path := "/auth/oidc/callback"
		if admin {
			path = "/admin/auth/oidc/callback"
		}
		api.Get(path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Header().Set("Cache-Control", "no-store")
			s := service(w, r)
			if s == nil {
				return
			}
			q, queryErr := url.ParseQuery(r.URL.RawQuery)
			valid := queryErr == nil && len(r.URL.RawQuery) <= 8192
			for _, name := range []string{"state", "code", "error", "iss"} {
				if len(q[name]) > 1 || len(q.Get(name)) > 2048 {
					valid = false
				}
			}
			proof := ""
			name := oidcCookie
			if admin {
				name = administratorOIDCCookie
			}
			if c, err := r.Cookie(name); err == nil {
				proof = c.Value
			}
			ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
			defer cancel()
			complete, err := s.Complete(ctx, q.Get("state"), proof, q.Get("code"), q.Get("iss"), !valid || q.Get("error") != "", rawSession(r))
			cookie(w, r, "", -1)
			if err == nil && complete.BindState != "" && !admin {
				// A colliding identity turns into a one-shot bind offer on the login page.
				http.SetCookie(w, &http.Cookie{Name: oidcBindCookie, Value: complete.BindBrowser, Path: "/api/v1/auth/oidc", HttpOnly: true, Secure: strings.HasPrefix(m.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, MaxAge: 300})
				w.Header().Set("Referrer-Policy", "no-referrer")
				http.Redirect(w, r, "/login?oidc=bind&state="+complete.BindState, http.StatusSeeOther)
				return
			}
			mode, token, session := complete.Mode, complete.Token, complete.Session
			result := "success"
			if err != nil {
				result = "failed"
				if errors.Is(err, platform.ErrOIDCLinkRequired) {
					result = "link_required"
				} else if errors.Is(err, platform.ErrForbidden) {
					result = "forbidden"
				}
			} else if mode != "totp" {
				setSession(m, w, token, session.ExpiresAt, r)
			}
			// The personal center is the account menus' settings modal now, so
			// every binding callback lands on the workspace root; the shell
			// consumes ?oidc= and opens the modal's security page.
			// The personal center is the account menus' settings modal now, so
			// binding and enrollment callbacks land on the workspace root; the
			// shell consumes ?oidc= and opens the modal's security page. The
			// bind_ prefix separates these results from a plain login's, which
			// the login page owns instead.
			destination := "/workspace?oidc=" + result
			if err != nil && mode == "login" {
				destination = "/?oidc=" + result
			}
			if mode == "link" {
				destination = "/workspace?oidc=bind_" + result
			}
			if mode == "totp" {
				result = "totp_failed"
				if err == nil {
					result = "totp_ready"
				}
				destination = "/workspace?oidc=" + result
			}
			if admin {
				adminDestination := "/?oidc=" + result
				if mode == "link" {
					adminDestination = "/?oidc=bind_" + result
				}
				if mode == "totp" {
					adminDestination = "/?oidc=" + result
				}
				destination = strings.TrimSuffix(m.AdminPath(r.Context()), "/") + adminDestination
			}
			http.Redirect(w, r, destination, http.StatusSeeOther)
		})

	}
}
