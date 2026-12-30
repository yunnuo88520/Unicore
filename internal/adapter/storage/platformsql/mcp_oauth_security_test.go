// Author: yunnuo <ymz@ebox.vip>
// Description: Family retention protects issuance and revocation tombstones; grant revocation rolls back on token/audit failure.
package platformsql

import (
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/platform/mcpoauth"
)

func TestOAuthSweepRetainsPlaceholdersAndLiveTombstones(t *testing.T) {
	r, ctx := newMcpOauthRepository(t)
	now := time.Now().Unix()
	for _, row := range []struct {
		id                string
		revoked, deadline int64
	}{
		{"placeholder", 0, 0}, {"future", 0, now + 3600}, {"live-tombstone", now, now + 3600},
		{"new-tombstone", now, 0}, {"old-tombstone", now - 86401, 0}, {"expired", 0, now - 86401},
	} {
		if _, err := r.exec(ctx, r.Store.DB, "INSERT INTO unicore_mcp_oauth_families(family_id,grant_id,revoked_at,deadline) VALUES(?,'',?,?)", row.id, row.revoked, row.deadline); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.SweepExpired(ctx, now); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"placeholder", "future", "live-tombstone", "new-tombstone"} {
		if _, err := r.FamilyDeadline(ctx, id); err != nil {
			t.Fatalf("deleted live family %s: %v", id, err)
		}
	}
	for _, id := range []string{"old-tombstone", "expired"} {
		if _, err := r.FamilyDeadline(ctx, id); err != mcpoauth.ErrInvalidGrant {
			t.Fatalf("expired family %s retained: %v", id, err)
		}
	}
	if err := r.SaveToken(ctx, "late-token", mcpoauth.TokenAccess, "grant", "new-tombstone", "", `["mcp.read"]`, 1, now+900, 0); err != mcpoauth.ErrInvalidGrant {
		t.Fatal("sweep allowed issuance after revocation", err)
	}
}

func TestOAuthRevokeGrantTransaction(t *testing.T) {
	for _, stage := range []string{"tokens", "audit"} {
		t.Run(stage, func(t *testing.T) {
			r, ctx := newMcpOauthRepository(t)
			grant := oauthGrant(t, r, ctx)
			if err := r.SaveToken(ctx, "access", mcpoauth.TokenAccess, grant.ID, "family", "", `["mcp.read"]`, 1, time.Now().Unix()+900, 0); err != nil {
				t.Fatal(err)
			}
			trigger := "CREATE TRIGGER fail_revoke BEFORE UPDATE ON unicore_mcp_oauth_tokens BEGIN SELECT RAISE(ABORT,'injected failure'); END"
			if stage == "audit" {
				trigger = "CREATE TRIGGER fail_revoke BEFORE INSERT ON unicore_audit_logs BEGIN SELECT RAISE(ABORT,'injected failure'); END"
			}
			if _, err := r.Store.DB.ExecContext(ctx, trigger); err != nil {
				t.Fatal(err)
			}
			if err := r.RevokeGrant(ctx, grant, "admin"); err == nil {
				t.Fatal("injected write failure ignored")
			}
			stored, err := r.Grant(ctx, grant.ID)
			if err != nil || stored.Status != mcpoauth.GrantActive {
				t.Fatal("partial grant revocation", stored, err)
			}
			token, err := r.Token(ctx, "access")
			if err != nil || token.Revoked {
				t.Fatal("partial token revocation", token, err)
			}
			if _, err = r.Store.DB.ExecContext(ctx, "DROP TRIGGER fail_revoke"); err != nil {
				t.Fatal(err)
			}
			if err = r.RevokeGrant(ctx, grant, "admin"); err != nil {
				t.Fatal(err)
			}
			stored, _ = r.Grant(ctx, grant.ID)
			token, _ = r.Token(ctx, "access")
			var audits int
			err = r.row(ctx, r.Store.DB, "SELECT COUNT(*) FROM unicore_audit_logs WHERE action='mcp.oauth_grant.revoked'").Scan(&audits)
			if err != nil || stored.Status != mcpoauth.GrantRevoked || !token.Revoked || audits != 1 {
				t.Fatal("revocation incomplete", stored, token, audits, err)
			}
		})
	}
}
