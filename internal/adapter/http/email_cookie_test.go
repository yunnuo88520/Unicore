// Author: yunnuo <ymz@ebox.vip>
// Description: Password-code reset expires HTTPS session cookies with matching security attributes.
package httpadapter

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/platformsql"
	"github.com/yunnuo/unicore/internal/bootstrap"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/install"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/settings"
)

func TestEmailResetCookieSecurityAttributes(t *testing.T) {
	for _, scheme := range []string{"http", "https"} {
		t.Run(scheme, func(t *testing.T) {
			ctx := t.Context()
			m, err := install.Open(ctx, install.Options{DataDir: t.TempDir()})
			if err != nil {
				t.Fatal(err)
			}
			defer m.Close()
			token, _ := os.ReadFile(m.TokenPath())
			_, admin, err := m.Complete(ctx, strings.TrimSpace(string(token)), contracts.InstallInput{Profile: "web-platform", Database: contracts.DatabaseInput{Driver: "sqlite"}, SiteName: "Test", BaseUrl: scheme + "://localhost", AdminUsername: "admin", AdminEmail: "admin@example.test", AdminPassword: "test-password-strong"})
			if err != nil {
				t.Fatal(err)
			}
			store, settingService, _, _ := m.Services()
			values, err := settingService.Raw(ctx)
			if err != nil {
				t.Fatal(err)
			}
			values["mail.host"], values["mail.from"], values["mail.tls"], values["account.password_reset_enabled"] = "localhost", "sender@example.test", "plain", "true"
			values["mail.verified_fingerprint"] = settings.MailFingerprint(values)
			if err = store.SaveSettings(ctx, values, admin.ID); err != nil {
				t.Fatal(err)
			}
			for _, prefix := range []string{"", "/admin"} {
				id, code := platform.Token(), "123456"
				now := int(time.Now().Unix())
				digest := m.Mail().Secrets.Digest("unicore.email.code.v1:" + id + ":reset:" + code)
				repo := &platformsql.Repository{Store: store}
				if err = repo.QueueEmailChallenge(ctx, admin.Email, platform.EmailChallenge{ID: id, Purpose: "reset", Digest: digest, Created: now, Expires: now + 600}); err != nil {
					t.Fatal(err)
				}
				input, _ := json.Marshal(contracts.EmailCodeInput{ChallengeID: id, Code: code, Password: "reset-password-strong"})
				r := httptest.NewRequest("POST", scheme+"://localhost/api/v1"+prefix+"/auth/email/reset/complete", bytes.NewReader(input))
				r.Header.Set("Content-Type", "application/json")
				w := httptest.NewRecorder()
				New(Config{Core: bootstrap.Core(), Install: m}).ServeHTTP(w, r)
				if w.Code != 200 {
					t.Fatalf("reset failed: %d %s", w.Code, w.Body.String())
				}
				cookies := w.Result().Cookies()
				if len(cookies) != 1 || cookies[0].Secure != (scheme == "https") || !cookies[0].HttpOnly || cookies[0].Path != "/" || cookies[0].MaxAge != -1 {
					t.Fatal("incorrect expired session cookie", cookies)
				}
				// Isolate resend throttling from the next reset fixture.
				if _, err = store.Exec(ctx, store.DB, "DELETE FROM unicore_email_challenges WHERE id=?", id); err != nil {
					t.Fatal(err)
				}
			}
		})
	}
}
