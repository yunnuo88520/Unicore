// Author: yunnuo <ymz@ebox.vip>
// Description: Per-user inbox with announcement visibility rechecked at every projection and idempotent internal delivery.
package inboxsql

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/domain"
)

// Announcement copies are never an independent authorization source. Revoked,
// scheduled, expired, disabled and deleted announcements disappear immediately.
var ErrInvalid = errors.New("invalid inbox input")

// Repository is shared by Web and native desktop. Announcement projection is
// enabled only by the platform adapter; local inboxes exclude announcements.
type Repository struct {
	Store         *sqlstore.Store
	Announcements bool
}

const inboxVisible = "recipient_id=? AND (type<>'announcement' OR EXISTS (SELECT 1 FROM unicore_platform_announcements a WHERE a.id=unicore_inbox_messages.source_id AND a.deleted_at=0 AND a.status='published' AND a.publish_at<=? AND (a.ends_at=0 OR a.ends_at>?) AND (a.audience='all' OR EXISTS (SELECT 1 FROM unicore_announcement_recipients target WHERE target.announcement_id=a.id AND target.user_id=unicore_inbox_messages.recipient_id)) AND NOT EXISTS (SELECT 1 FROM unicore_system_settings WHERE setting_key='announcements.enabled' AND setting_value<>'true')))"

func (r *Repository) InboxFeed(ctx context.Context, userID string, page, size int) (contracts.InboxList, error) {
	result := contracts.InboxList{Items: []contracts.InboxEntry{}, Page: page, PageSize: size}
	if !domain.ValidPage(page, size) {
		return result, ErrInvalid
	}
	now := time.Now().Unix()
	where, args, title, body := r.projection(userID, now)
	if err := r.Store.Row(ctx, r.Store.DB, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE "+where, args...).Scan(&result.Total); err != nil {
		return result, err
	}
	if err := r.Store.Row(ctx, r.Store.DB, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE "+where+" AND read_at=0", args...).Scan(&result.Unread); err != nil {
		return result, err
	}
	rows, err := r.Store.Rows(ctx, r.Store.DB, "SELECT id,type,source_id,"+title+","+body+",created_at,read_at,actions FROM unicore_inbox_messages WHERE "+where+" ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?", append(args, size, domain.PageOffset(page, size))...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var entry contracts.InboxEntry
		var actions string
		if err = rows.Scan(&entry.ID, &entry.Type, &entry.SourceID, &entry.Title, &entry.Body, &entry.CreatedAt, &entry.ReadAt, &actions); err != nil {
			return result, err
		}
		if actions != "" {
			if err := json.Unmarshal([]byte(actions), &entry.Actions); err != nil {
				return result, err
			}
		}
		result.Items = append(result.Items, entry)
	}
	return result, rows.Err()
}

func (r *Repository) InboxRead(ctx context.Context, userID, id string) (contracts.InboxList, error) {
	now := time.Now().Unix()
	where, args, _, _ := r.projection(userID, now)
	if _, err := r.Store.Exec(ctx, r.Store.DB, "UPDATE unicore_inbox_messages SET read_at=? WHERE id=? AND "+where+" AND read_at=0", append([]any{now, id}, args...)...); err != nil {
		return contracts.InboxList{}, err
	}
	// Mutations refresh the first page snapshot; paginated clients refetch
	// their loaded pages through the list operation.
	return r.InboxFeed(ctx, userID, 1, 20)
}
func (r *Repository) InboxReadAll(ctx context.Context, userID string) (contracts.InboxList, error) {
	now := time.Now().Unix()
	where, args, _, _ := r.projection(userID, now)
	if _, err := r.Store.Exec(ctx, r.Store.DB, "UPDATE unicore_inbox_messages SET read_at=? WHERE "+where+" AND read_at=0", append([]any{now}, args...)...); err != nil {
		return contracts.InboxList{}, err
	}
	return r.InboxFeed(ctx, userID, 1, 20)
}

// DeliverInbox runs within the caller's transaction. Stable nonempty source IDs
// update existing copies in place, refreshing title, body and actions while
// preserving read_at and created_at; empty IDs represent independent messages
// and can never collide. actions carries the JSON payload of module-delivered
// buttons ([]contracts.InboxAction); empty string means none. Concurrent
// same-source deliveries converge through the platform dedupe constraint
// (partial unique index on SQLite and Postgres, generated dedup_key on MySQL)
// resolved by a dialect-native upsert: the losing writer takes the update path
// instead of failing, so batches keep their all-or-nothing transaction scope.
func (r *Repository) DeliverInbox(ctx context.Context, q sqlstore.Runner, recipients []string, messageType, sourceID, title, body, actions string) error {
	now := time.Now().Unix()
	seen := map[string]bool{}
	for _, recipient := range recipients {
		if seen[recipient] {
			continue
		}
		seen[recipient] = true
		if _, err := r.Store.Exec(ctx, q, r.deliverQuery(), sqlstore.ID(), recipient, messageType, sourceID, title, body, actions, now); err != nil {
			return err
		}
	}
	return nil
}

// deliverQuery keeps the upsert aligned with the platform dedupe constraint:
// the partial-index conflict target never fires for empty source IDs, and
// MySQL's composite unique key over (recipient_id, type, dedup_source) - the
// nullable generated column mirrors source_id only for non-empty sources, so
// empty sources sit outside the key entirely - compares per field under
// utf8mb4_0900_ai_ci, matching the equivalence semantics of platform@1/@2.
func (r *Repository) deliverQuery() string {
	if r.Store.Dialect == "mysql" {
		return "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),body=VALUES(body),actions=VALUES(actions)"
	}
	return "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(recipient_id,type,source_id) WHERE source_id<>'' DO UPDATE SET title=excluded.title,body=excluded.body,actions=excluded.actions"
}

func (r *Repository) projection(recipient string, now int64) (string, []any, string, string) {
	if !r.Announcements {
		return "recipient_id=? AND type<>'announcement'", []any{recipient}, "title", "body"
	}
	return inboxVisible, []any{recipient, now, now}, "CASE WHEN type='announcement' THEN (SELECT a.title FROM unicore_platform_announcements a WHERE a.id=source_id) ELSE title END", "CASE WHEN type='announcement' THEN (SELECT a.content FROM unicore_platform_announcements a WHERE a.id=source_id) ELSE body END"
}
