// Author: yunnuo <ymz@ebox.vip>
// Description: Derived account login methods and their list filters, distinct from role names and provisioning origin.
package platformsql

import (
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/platform"
)

func TestUserLoginMethodsAndFilters(t *testing.T) {
	ctx := t.Context()
	_, repo, owner := navigationFixture(t, ctx)
	local, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "login-local", Email: "login-local@example.test", Role: "user"}, "local-hash", owner.ID)
	if err != nil {
		t.Fatal("local user", err)
	}
	sso, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "login-sso", Email: "login-sso@example.test", Role: "user"}, "temporary-hash", owner.ID)
	if err != nil {
		t.Fatal("sso user", err)
	}
	dual, err := repo.CreateUser(ctx, contracts.UserCreate{Username: "login-dual", Email: "login-dual@example.test", Role: "user"}, "local-hash", owner.ID)
	if err != nil {
		t.Fatal("dual user", err)
	}
	// A JIT account has no local password and one linked external identity.
	if _, err = repo.Store.Exec(ctx, repo.Store.DB, "UPDATE unicore_users SET password_hash='' WHERE id=?", sso.ID); err != nil {
		t.Fatal(err)
	}
	for _, input := range []struct {
		user, subject string
	}{{sso.ID, "sso-subject"}, {dual.ID, "dual-subject"}} {
		if _, err = repo.Store.Exec(ctx, repo.Store.DB, "INSERT INTO unicore_external_identities(identity_hash,user_id,issuer,subject,created_at) VALUES(?,?,?,?,?)", platform.Hash("https://idp.example.test\x00"+input.subject), input.user, "https://idp.example.test", input.subject, time.Now().Unix()); err != nil {
			t.Fatal("external identity", input.user, err)
		}
	}
	check := func(user contracts.User, want ...string) {
		t.Helper()
		projected, err := repo.user(ctx, repo.Store.DB, user.ID)
		if err != nil || projected.LoginMethods == nil {
			t.Fatalf("login methods projection: %+v %v", projected.LoginMethods, err)
		}
		if len(*projected.LoginMethods) != len(want) {
			t.Fatalf("login methods %v, want %v", *projected.LoginMethods, want)
		}
		for index, value := range want {
			if (*projected.LoginMethods)[index] != value {
				t.Fatalf("login methods %v, want %v", *projected.LoginMethods, want)
			}
		}
	}
	check(local, "local_password")
	check(sso, "enterprise_sso")
	check(dual, "local_password", "enterprise_sso")

	counts := func(loginMethod string) map[string]int {
		t.Helper()
		list, err := repo.ListUsers(ctx, platform.UserListQuery{Search: "login-", Page: 1, Size: 20, LoginMethod: loginMethod})
		if err != nil {
			t.Fatal(err)
		}
		result := map[string]int{}
		for _, user := range list.Items {
			result[user.Username] = list.Total
		}
		return result
	}
	largePage, err := repo.ListUsersScoped(ctx, owner, platform.UserListQuery{Search: "login-", Page: 1, Size: 100})
	if err != nil || largePage.PageSize != 100 || largePage.Total != 3 || len(largePage.Items) != 3 {
		t.Fatalf("100-row account page: %+v %v", largePage, err)
	}
	if _, err := repo.ListUsersScoped(ctx, owner, platform.UserListQuery{Page: 1, Size: 101}); err != platform.ErrInput {
		t.Fatalf("oversized account page must fail: %v", err)
	}

	localPage := counts("local_password")
	if localPage["login-local"] != 2 || localPage["login-dual"] != 2 || localPage["login-sso"] != 0 {
		t.Fatalf("local password filter: %v", localPage)
	}
	ssoPage := counts("enterprise_sso")
	if ssoPage["login-sso"] != 2 || ssoPage["login-dual"] != 2 || ssoPage["login-local"] != 0 {
		t.Fatalf("enterprise filter: %v", ssoPage)
	}
}
