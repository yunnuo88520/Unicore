// Author: yunnuo <ymz@ebox.vip>
// Description: Super-administrator governance aggregates with bounded UTC ranges and audit filters.
package httpadapter

import (
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/runtime"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
)

func mountDashboard(api chi.Router, config Config) {
	manager := config.Install
	api.Get("/admin/dashboard", func(w http.ResponseWriter, r *http.Request) {
		_, _, identity, profile := manager.Services()
		if profile != runtime.WebPlatform {
			failure(w, 404, "NOT_AVAILABLE", "此运行形态不提供管理端")
			return
		}
		session, ok := require(manager, w, r, "admin:access")
		if !ok {
			return
		}
		if !platform.IsSuper(session.User) {
			webError(w, platform.ErrForbidden)
			return
		}
		q := contracts.DashboardQuery{Days: 7, Page: 1, Search: r.URL.Query().Get("search"), Status: r.URL.Query().Get("status")}
		if v := r.URL.Query().Get("days"); v != "" {
			q.Days, _ = strconv.Atoi(v)
		}
		if v := r.URL.Query().Get("page"); v != "" {
			q.Page, _ = strconv.Atoi(v)
		}
		data, err := identity.Store.Dashboard(r.Context(), q)
		if err != nil {
			webError(w, err)
			return
		}
		success(w, data)
	})
}
