// Author: yunnuo <ymz@ebox.vip>
package httpadapter

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestApplicationRequestCountingScope(t *testing.T) {
	versions := apiVersions(Config{})
	for _, test := range []struct {
		method, path, route string
		count               bool
	}{
		{"PUT", "/api/v1/notes/123", "/api/v1/notes/{id}", true},
		{"POST", "/api/v1/core/execute", "/api/v1/core/execute", true},
		{"GET", "/api/v1/admin/users", "/api/v1/admin/users", true},
		{"GET", "/api/v1/admin/dashboard", "/api/v1/admin/dashboard", false},
		{"GET", "/api/v1/admin/monitor", "/api/v1/admin/monitor", false},
		{"GET", "/api/v1/health/live", "/api/v1/health/live", false},
		{"GET", "/api/v1/auth/session", "/api/v1/auth/session", false},
		{"GET", "/api/v1/absent", "/api/v1/*", false},
		{"GET", "/static/app.js", "/*", false},
		{"OPTIONS", "/api/v1/notes", "/api/v1/notes", false},
	} {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			r := withAPIRoot(httptest.NewRequest(test.method, test.path, http.NoBody), versions)
			if actual := isApplicationAPIRequest(r, test.route); actual != test.count {
				t.Fatalf("includes request = %v, want %v", actual, test.count)
			}
		})
	}
}
