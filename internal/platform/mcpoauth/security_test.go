// Author: yunnuo <ymz@ebox.vip>
// Description: Strict callback authorities and fail-closed grant freshness and revocation.
package mcpoauth

import (
	"context"
	"errors"
	"testing"

	"github.com/yunnuo/unicore/internal/platform"
)

func TestRedirectURIRejectsMalformedAuthorities(t *testing.T) {
	for _, uri := range []string{
		"https://app.example/cb#frag", "https://app.example/cb#", "https://", "https:///cb",
		"https://user:pass@app.example/cb", "https://app..example/cb", "https://[invalid]/cb",
		"http://localhost:evil/cb", "http://localhost/cb", "http://localhost:0/cb", "http://localhost:65536/cb",
		"http://127.0.0.1.evil:123/cb", "http://[::1]:/cb", "http://[::1]:-1/cb", "https://app.example:0/cb",
		"https://app.example/\x00cb", "https://app.example/\x01cb", "https://app.example/\x7fcb",
	} {
		if err := ValidateRedirectURIs([]string{uri}); err == nil {
			t.Errorf("accepted invalid redirect %q", uri)
		}
	}
	for _, uri := range []string{"https://app.example/cb?x=1", "https://app.example:443/cb", "http://localhost:1/cb", "http://127.0.0.1:65535/cb", "http://[::1]:12345/cb"} {
		if err := ValidateRedirectURIs([]string{uri}); err != nil {
			t.Errorf("valid redirect %q: %v", uri, err)
		}
	}
}

func TestRefreshRejectsInactiveGrant(t *testing.T) {
	service, store, _, client, _, grant := consentedService(t)
	verifier, challenge := pkcePair(t)
	ctx := t.Context()
	code, err := service.IssueCode(ctx, grant, client.RedirectURIs[0], challenge, "S256")
	if err != nil {
		t.Fatal(err)
	}
	issued, err := service.ExchangeCode(ctx, client.ID, "", code, client.RedirectURIs[0], verifier)
	if err != nil {
		t.Fatal(err)
	}
	for _, status := range []string{GrantRevoked, "unknown"} {
		grant.Status = status
		store.grants[grant.ID] = grant // Leave token rows live to isolate the grant gate.
		if _, err = service.Refresh(ctx, client.ID, "", issued.RefreshToken); !errors.Is(err, ErrInvalidGrant) {
			t.Fatalf("refresh accepted %s grant: %v", status, err)
		}
		if err = service.verifyGrantFresh(ctx, grant); !errors.Is(err, ErrInvalidGrant) {
			t.Fatal("inactive grant passed freshness", err)
		}
	}
}

type grantReadFailure struct {
	Store
	err error
}

func (s grantReadFailure) Grant(context.Context, string) (Grant, error) { return Grant{}, s.err }

func TestRevokeTokenFailsClosedOnGrantReadError(t *testing.T) {
	service, store, _, client, _, grant := consentedService(t)
	issued, err := service.issueTokens(t.Context(), grant, grant.Scopes, "", "", 9999999999)
	if err != nil {
		t.Fatal(err)
	}
	failure := errors.New("grant storage unavailable")
	service.Store = grantReadFailure{Store: store, err: failure}
	for _, token := range []string{issued.AccessToken, issued.RefreshToken} {
		if err = service.RevokeToken(t.Context(), client.ID, "", token); !errors.Is(err, failure) {
			t.Fatal("grant read failure ignored", err)
		}
		record, err := store.Token(t.Context(), platform.Hash(token))
		if err != nil || record.Revoked {
			t.Fatal("token changed without confirmed ownership", record, err)
		}
	}
}
