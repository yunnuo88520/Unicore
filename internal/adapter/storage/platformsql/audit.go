// Author: yunnuo <ymz@ebox.vip>
// Description: Snapshot the actor in the same transaction as each successful platform mutation.
package platformsql

import (
	"context"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/audit"
	"strings"
)

// Historical actor snapshots take precedence over current usernames; old rows
// without metadata can still resolve an account without exposing its ID as a name.
const auditActorNameSQL = "COALESCE(NULLIF(m.actor_name,''),u.username,'')"
const auditActorsSQL = " FROM unicore_audit_logs a LEFT JOIN unicore_audit_metadata m ON m.audit_id=a.id LEFT JOIN unicore_users u ON u.id=a.actor_id"

func (r *Repository) audit(ctx context.Context, tx sqlstore.Runner, actor, action string) error {
	m, _ := audit.From(ctx)
	if m.Realm == "" {
		m.Realm = "user"
		if r.Administrators || strings.HasPrefix(action, "users.") || strings.HasPrefix(action, "administrators.") {
			m.Realm = "administrator"
		}
	}
	if m.ActorName == "" {
		table := "unicore_users"
		_ = r.Store.Row(ctx, tx, "SELECT username FROM "+table+" WHERE id=?", actor).Scan(&m.ActorName)
	}
	if m.Target == "" {
		m.Target = strings.Split(action, ".")[0]
	}
	if err := r.Store.Audit(audit.With(ctx, m), tx, actor, action); err != nil {
		return err
	}
	return r.eventNotifications(audit.With(ctx, m), tx, actor, action)
}
