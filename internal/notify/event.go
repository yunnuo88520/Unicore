// Author: yunnuo <ymz@ebox.vip>
// Description: Atomic, replay-safe module events with optional platform routing.
package notify

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/yunnuo/unicore/internal/adapter/storage/inboxsql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/notifycontent"
	"github.com/yunnuo/unicore/internal/realtime"
)

// Title, Body and Actions are private to the recipient. Only Detail and Vars
// may be used in external templates (including administrator channels).
type Event struct {
	Kind, RecipientID, SourceID string
	Title, Body                 string
	Actions                     []contracts.InboxAction
	Detail                      string
	Vars                        map[string]string
}

var ErrInvalidEvent = errors.New("notify: invalid module event")

type EventQueue func(context.Context, *sql.Tx, Event) error

// Emit owns the transaction and refreshes the UI only after a successful commit.
func (n *Notifier) Emit(ctx context.Context, event Event) error {
	if n.EventStore == nil {
		return ErrInvalidEvent
	}
	store, queue := n.EventStore()
	if store == nil {
		return ErrInvalidEvent
	}
	tx, err := store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	refresh, err := n.emitTx(ctx, store, queue, tx, event)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	refresh()
	return nil
}

// EmitTx joins the business transaction. Roll back on error; call the returned
// refresh function only after commit. A duplicate returns a no-op refresh.
func (n *Notifier) EmitTx(ctx context.Context, tx *sql.Tx, event Event) (func(), error) {
	if n.EventStore == nil {
		return nil, ErrInvalidEvent
	}
	store, queue := n.EventStore()
	return n.emitTx(ctx, store, queue, tx, event)
}

func (n *Notifier) emitTx(ctx context.Context, store *sqlstore.Store, queue EventQueue, tx *sql.Tx, event Event) (func(), error) {
	def, ok := notifycontent.DefinitionFor(event.Kind)
	if _, registered := n.Registry.registered(event.Kind); !registered || !ok || !def.Inbox {
		return nil, ErrUnregisteredType
	}
	if tx == nil || store == nil || (queue == nil) != (event.RecipientID == LocalRecipient) ||
		!validText(event.RecipientID, 64) || !validText(event.SourceID, 64) || !validText(event.Title, 200) || !validText(event.Body, 12000) ||
		strings.ContainsAny(event.Title+event.RecipientID+event.SourceID, "\r\n") || !def.Accepts(event.Vars) {
		return nil, ErrInvalidEvent
	}
	actions, err := encodeActions(event.Actions)
	if err != nil {
		return nil, err
	}
	inserted, err := (&inboxsql.Repository{Store: store}).InsertOnce(ctx, tx, event.RecipientID, event.Kind, event.SourceID, event.Title, event.Body, actions)
	if err != nil {
		return nil, err
	}
	if !inserted {
		return func() {}, nil
	}
	if queue != nil {
		if err := queue(ctx, tx, event); err != nil {
			return nil, err
		}
	}
	return func() {
		if n.Hub != nil {
			n.Hub.PublishMany([]string{event.RecipientID}, realtime.Event{Name: "inbox.new"})
		}
	}, nil
}

func validText(value string, limit int) bool {
	return strings.TrimSpace(value) != "" && utf8.ValidString(value) && !strings.ContainsRune(value, 0) && utf8.RuneCountInString(value) <= limit
}
