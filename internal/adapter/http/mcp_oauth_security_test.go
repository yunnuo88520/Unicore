// Author: yunnuo <ymz@ebox.vip>
// Description: OAuth consent requires browser CSRF proofs; public protocol endpoints enforce methods, body and IP budgets.
package httpadapter

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	mcpadapter "github.com/yunnuo/unicore/internal/adapter/mcp"
	"github.com/yunnuo/unicore/internal/adapter/storage/platformsql"
	"github.com/yunnuo/unicore/internal/bootstrap"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform/mcpoauth"
)

func oauthHTTPFixture(t *testing.T) (*tokenHTTPFixture, *mcpoauth.Service) {
	t.Helper()
	f := newTokenHTTP(t)
	store, _, _, _ := f.manager.Services()
	repo := &platformsql.Repository{Store: store}
	if _, err := repo.UpdateMCPConfig(t.Context(), 0, map[string]string{"mcp.enabled": "true", "mcp.oauth_enabled": "true"}, f.admin.ID); err != nil {
		t.Fatal(err)
	}
	service := mcpoauth.New(repo, func() string { return "http://localhost/mcp" })
	f.router = New(Config{Core: bootstrap.Core(), Install: f.manager, MCP: &mcpadapter.Surface{Install: f.manager, OAuth: service}})
	return f, service
}

func TestMCPOAuthConsentRequiresBrowser(t *testing.T) {
	f, service := oauthHTTPFixture(t)
	ctx := t.Context()
	client, _, err := service.CreateClient(ctx, "Native", mcpoauth.ClientPublic, "", []string{"http://127.0.0.1:12345/cb"}, f.admin.Username)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.UpdateClient(ctx, client.ID, client.Name, client.RedirectURIs, true, client.Version, f.admin.Username); err != nil {
		t.Fatal(err)
	}
	pair := f.login()
	verifier := strings.Repeat("a", 43)
	digest := sha256.Sum256([]byte(verifier))
	challenge, method := base64.RawURLEncoding.EncodeToString(digest[:]), "S256"
	input := contracts.McpOauthConsentInput{ClientID: client.ID, RedirectUri: client.RedirectURIs[0], RoleID: "user", CodeChallenge: &challenge, CodeChallengeMethod: &method}
	tokenData[any](t, f.request("POST", "/account/mcp/oauth/authorize", input, pair.AccessToken, "", false), 403)
	tokenData[any](t, f.request("POST", "/account/mcp/oauth/authorize", input, "", f.userRaw, false), 403)
	grants, err := service.Store.GrantsForUser(ctx, f.user.ID)
	if err != nil || len(grants) != 0 {
		t.Fatalf("refused request created grants: %v, %v", grants, err)
	}
	consent := tokenData[contracts.McpOauthConsentResult](t, f.request("POST", "/account/mcp/oauth/authorize", input, "", f.userRaw, true), 200)
	redirect, err := url.Parse(consent.RedirectUri)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.ExchangeCode(ctx, client.ID, "", redirect.Query().Get("code"), client.RedirectURIs[0], verifier); err != nil {
		t.Fatalf("browser authorization did not redeem: %v", err)
	}
	list := tokenData[contracts.McpOauthGrantList](t, f.request("GET", "/account/mcp/oauth/grants", nil, "", f.userRaw, false), 200)
	if len(list.Items) != 1 {
		t.Fatal(list)
	}
	for _, path := range []string{"/account/mcp/oauth/authorize", "/account/mcp/oauth/grants"} {
		tokenData[any](t, f.request("GET", path, nil, pair.AccessToken, "", false), 403)
	}
	path := "/account/mcp/oauth/grants/" + list.Items[0].ID
	tokenData[any](t, f.request("DELETE", path, nil, pair.AccessToken, "", false), 403)
	tokenData[any](t, f.request("DELETE", path, nil, "", f.userRaw, true), 200)

	// Exercise the handler's own guard without the bearer policy middleware.
	router := chi.NewRouter()
	mountMcpOauth(router, Config{Install: f.manager, MCP: &mcpadapter.Surface{OAuth: service}})
	for _, entry := range []struct{ method, path string }{{"GET", "/account/mcp/oauth/authorize"}, {"POST", "/account/mcp/oauth/authorize"}, {"GET", "/account/mcp/oauth/grants"}, {"DELETE", path}} {
		r := httptest.NewRequest(entry.method, entry.path, nil)
		r.Header["Authorization"] = []string{""}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatalf("explicit header on %s: %d %s", entry.path, w.Code, w.Body.String())
		}
	}
}

func TestMCPOAuthProtocolRequestBounds(t *testing.T) {
	f, _ := oauthHTTPFixture(t)
	request := func(method, path, body, ip string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		r.RemoteAddr = ip
		w := httptest.NewRecorder()
		f.router.ServeHTTP(w, r)
		return w
	}
	for _, path := range []string{"/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server", "/oauth/mcp/authorize"} {
		if w := request("POST", path, "", "192.0.2.1:123"); w.Code != 405 {
			t.Fatalf("POST %s: %d %s", path, w.Code, w.Body.String())
		}
	}
	for _, endpoint := range []string{"register", "token", "revoke"} {
		path := "/oauth/mcp/" + endpoint
		if w := request("GET", path, "", "192.0.2.1:123"); w.Code != 405 {
			t.Fatalf("GET %s: %d %s", path, w.Code, w.Body.String())
		}
	}
	for _, endpoint := range []string{"token", "revoke"} {
		t.Run(endpoint, func(t *testing.T) {
			path := "/oauth/mcp/" + endpoint
			w := request("POST", path, "token="+strings.Repeat("x", 64<<10), "192.0.2.2:123")
			var payload map[string]string
			_ = json.Unmarshal(w.Body.Bytes(), &payload)
			if w.Code != 400 || payload["error"] != "invalid_request" {
				t.Fatalf("oversize body: %d %s", w.Code, w.Body.String())
			}
			for range 60 {
				w = request("POST", path, "", "192.0.2.3:123")
				if w.Code == 429 {
					t.Fatal("rate limit fired before budget exhausted")
				}
			}
			if w = request("POST", path, "", "192.0.2.3:456"); w.Code != 429 {
				t.Fatalf("IP rate budget: %d %s", w.Code, w.Body.String())
			}
			if w = request("POST", path, "", "192.0.2.4:123"); w.Code == 429 {
				t.Fatal("unrelated IP exhausted")
			}
		})
	}
}
