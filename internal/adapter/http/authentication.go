// Author: yunnuo <ymz@ebox.vip>
// Description: Fixed workspace authentication entries share identity and enforce management admission.
package httpadapter

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/yunnuo/unicore/internal/audit"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/settings"
	"net/http"
	"strings"
	"time"
)

func mountAuthentication(api chi.Router, config Config) {
	manager := config.Install
	limiter := platform.NewLimiter()
	for _, prefix := range []string{"", "/admin"} {
		api.Get(prefix+"/auth/captcha", func(w http.ResponseWriter, r *http.Request) {
			identity := manager.Identity(administratorRequest(r))
			if identity == nil {
				failure(w, 404, "NOT_FOUND", "接口不存在")
				return
			}
			if !limiter.Allow("captcha:"+ip(r), 30, time.Minute) {
				webError(w, platform.ErrRateLimited)
				return
			}
			id, image := identity.Captchas.Create()
			if id == "" {
				webError(w, platform.ErrRateLimited)
				return
			}
			success(w, contracts.Captcha{ID: id, Image: image})
		})
		api.Post(prefix+"/auth/login", func(w http.ResponseWriter, r *http.Request) {
			_, service, _, _ := manager.Services()
			identity := manager.Identity(administratorRequest(r))
			if identity == nil {
				failure(w, 404, "NOT_FOUND", "接口不存在")
				return
			}
			var input contracts.LoginInput
			if !decode(w, r, &input) {
				return
			}
			values, err := service.Values(r.Context())
			if err != nil {
				webError(w, err)
				return
			}
			var policy settings.SessionPolicy
			if err := settings.Bind(values, &policy); err != nil {
				webError(w, err)
				return
			}
			admin := administratorRequest(r)
			session, token, err := identity.LoginForWorkspace(r.Context(), input, ip(r), policy.LoginCaptcha, !admin && policy.HumanCheckEnabled && identity.HumanCheck != nil, policy.SessionHours, admin)
			if err != nil {
				// Failed attempts are security-relevant: record the tried
				// identity and the rejection reason without leaking whether
				// the account exists.
				if errors.Is(err, platform.ErrCredentials) || errors.Is(err, platform.ErrCaptcha) || errors.Is(err, platform.ErrForbidden) {
					reason := "credentials"
					if errors.Is(err, platform.ErrCaptcha) {
						reason = "captcha"
					}
					if errors.Is(err, platform.ErrForbidden) {
						reason = "workspace_admission"
					}
					if store, _, _, _ := manager.Services(); store != nil {
						meta, _ := audit.From(r.Context())
						meta.ActorName = strings.TrimSpace(input.Username)
						meta.Detail = "reason=" + reason
						if e := store.Audit(audit.With(r.Context(), meta), store.DB, "", "auth.login.failed"); e != nil {
							webError(w, e)
							return
						}
					}
				}
				webError(w, err)
				return
			}
			setSession(manager, w, token, session.ExpiresAt, r)
			success(w, session)
		})
		api.Get(prefix+"/auth/session", func(w http.ResponseWriter, r *http.Request) {
			if session, ok := require(manager, w, r, ""); ok {
				if administratorRequest(r) && !platform.HasManagementAccess(session.User) {
					recordDenial(manager, r, &session, "authz.denied", "reason=workspace_admission")
					webError(w, platform.ErrForbidden)
					return
				}
				success(w, session)
			}
		})
		api.Post(prefix+"/auth/logout", func(w http.ResponseWriter, r *http.Request) {
			session, ok := require(manager, w, r, "")
			if !ok {
				return
			}
			identity := manager.Identity(administratorRequest(r))
			// Record the explicit sign-out while the session is still valid;
			// other revocation paths audit through their own actions.
			if store, _, _, _ := manager.Services(); store != nil {
				if e := store.Audit(r.Context(), store.DB, session.User.ID, "auth.logout"); e != nil {
					webError(w, e)
					return
				}
			}
			if err := identity.Store.DeleteSession(r.Context(), platform.Hash(rawSession(r))); err != nil {
				webError(w, err)
				return
			}
			http.SetCookie(w, &http.Cookie{Name: identityCookie(r), Path: "/", HttpOnly: true, Secure: strings.HasPrefix(manager.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, MaxAge: -1})
			success(w, contracts.ActionResult{Success: true})
		})
		api.Post(prefix+"/account/password", func(w http.ResponseWriter, r *http.Request) {
			actor, ok := require(manager, w, r, "")
			if !ok {
				return
			}
			var input contracts.ChangePasswordInput
			if !decode(w, r, &input) {
				return
			}
			identity := manager.Identity(administratorRequest(r))
			if err := identity.ChangePassword(r.Context(), actor.User, input, ip(r)); err != nil {
				webError(w, err)
				return
			}
			http.SetCookie(w, &http.Cookie{Name: identityCookie(r), Path: "/", HttpOnly: true, Secure: strings.HasPrefix(manager.BaseURL(), "https://"), SameSite: http.SameSiteLaxMode, MaxAge: -1})
			success(w, contracts.ActionResult{Success: true})
		})

	}
}
