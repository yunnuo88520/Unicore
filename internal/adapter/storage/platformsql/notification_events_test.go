// Author: yunnuo <ymz@ebox.vip>
package platformsql

import (
	"context"
	"encoding/json"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/mailer"
	"github.com/yunnuo/unicore/internal/notify"
	"github.com/yunnuo/unicore/internal/notifycontent"
	"github.com/yunnuo/unicore/internal/platform"
	"github.com/yunnuo/unicore/internal/realtime"
	"github.com/yunnuo/unicore/internal/secret"
	"github.com/yunnuo/unicore/internal/settings"
	"testing"
	"time"
)

func exerciseNotificationEvents(t *testing.T, ctx context.Context, store *sqlstore.Store, admin contracts.User) {
	t.Helper()
	if !notifycontent.Known("report_ready") {
		notifycontent.Register(notifycontent.Definition{
			ID: "report_ready", Inbox: true, Label: "报表完成", LabelEN: "Report ready", Description: "报表已生成", DescriptionEN: "A report is ready.",
			Rule:     contracts.NotifyRule{AdminChannel: true},
			Template: contracts.NotifyTemplate{Title: "Report", Body: "{{username}}: {{message}}"},
		})
	}
	key, err := secret.Open(t.TempDir(), "")
	if err != nil {
		t.Fatal(err)
	}
	admins := &Repository{Store: store, Administrators: true, NotificationSecrets: key}
	members := &Repository{Store: store, NotificationSecrets: key}
	config := &settings.Service{Store: store, Secrets: key, Profile: "web-platform", NotificationWriter: admins}
	c, err := config.Notifications(ctx)
	if err != nil {
		t.Fatal(err)
	}
	c.Enabled = true
	c.Provider = "webhook"
	c.ChannelEnabled = true
	c.WebhookUrl = "https://notify.example.test/hook"
	c.SigningSecret = "synthetic"
	if _, err = config.SaveNotifications(ctx, c, admin.ID); err != nil {
		t.Fatal(err)
	}
	member, err := platform.New(members).Create(ctx, contracts.UserCreate{Username: "notify_member", Email: "notify@example.test", Password: "test-password-strong", Role: "user"}, admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	var encrypted string
	if err = store.Row(ctx, store.DB, "SELECT payload FROM unicore_mail_jobs WHERE token_hash='' AND state='pending' ORDER BY created_at DESC,id DESC LIMIT 1").Scan(&encrypted); err != nil {
		t.Fatal(err)
	}
	plain, err := key.Open(encrypted)
	var message struct{ Channel, Event string }
	if err != nil || json.Unmarshal([]byte(plain), &message) != nil || message.Channel != "webhook" || message.Event != "user_created" {
		t.Fatalf("event payload %v %v", message, err)
	}
	exerciseModuleEvent(t, ctx, members, member)
	// Configuration and credential changes must reject a non-administrator.
	if _, err = config.SaveNotifications(ctx, c, member.ID); err == nil {
		t.Fatal("ordinary user wrote notification settings")
	}
	jobs, err := members.MailJobs(ctx)
	if err != nil {
		t.Fatal(err)
	}
	before := len(jobs.Items)
	if _, err = members.UpdateUser(ctx, member.ID, contracts.UserUpdate{Version: identityFixtureVersion(t, members, ctx, "users", member.ID), Role: rolePtr("user"), Status: "disabled"}, admin.ID); err != nil {
		t.Fatal(err)
	}
	jobs, err = members.MailJobs(ctx)
	if err != nil || len(jobs.Items) != before+1 {
		t.Fatal("status event not atomic", err)
	}
	now := int(time.Now().Unix())
	claimed, err := members.ClaimMails(ctx, now, 4)
	if err != nil {
		t.Fatal(err)
	}
	for _, job := range claimed {
		if err = members.FinishMail(ctx, job, false, now); err != nil {
			t.Fatal(err)
		}
	}
	// Failure after inserting the first batch item must roll back that item.
	jobs, _ = members.MailJobs(ctx)
	before = len(jobs.Items)
	if err = members.EnqueueNotifications(ctx, []mailer.QueuedNotification{{Payload: "synthetic", Channel: "wecom"}, {Payload: "synthetic", Channel: "unknown"}}, "notification", now, now+86400); err == nil {
		t.Fatal("invalid batch accepted")
	}
	jobs, _ = members.MailJobs(ctx)
	if len(jobs.Items) != before {
		t.Fatal("failed batch retained a partial delivery")
	}
	if err = members.EnqueueNotifications(ctx, []mailer.QueuedNotification{{Payload: "synthetic", Channel: "wecom"}}, "notification", now, now+86400); err != nil {
		t.Fatal(err)
	}
	jobs, _ = members.MailJobs(ctx)
	found := false
	for _, job := range jobs.Items {
		if job.Channel != nil && *job.Channel == "wecom" {
			found = true
		}
	}
	if !found {
		t.Fatal("batch channel mislabeled as email")
	}
	// Business integrations reuse the same planning and encrypted outbox inside
	// their existing transaction; rollback removes their queued notifications.
	jobs, _ = members.MailJobs(ctx)
	before = len(jobs.Items)
	tx, err := store.DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = members.QueueNotificationEvent(ctx, tx, mailer.Event{Kind: "user_created", Username: "business", At: now}); err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	if err = tx.Rollback(); err != nil {
		t.Fatal(err)
	}
	jobs, _ = members.MailJobs(ctx)
	if len(jobs.Items) != before {
		t.Fatal("business transaction rollback leaked notification")
	}
	c.Enabled = false
	c.WecomKey = ""
	c.WebhookUrl = ""
	c.SigningSecret = ""
	if _, err = config.SaveNotifications(ctx, c, admin.ID); err != nil {
		t.Fatal(err)
	}
}

type eventRecorder struct{ calls int }

func (r *eventRecorder) PublishMany(_ []string, _ realtime.Event) { r.calls++ }

func exerciseModuleEvent(t *testing.T, ctx context.Context, repo *Repository, member contracts.User) {
	t.Helper()
	store := repo.Store
	hub := &eventRecorder{}
	n := &notify.Notifier{Registry: notify.NewRegistry(), Hub: hub, EventStore: func() (*sqlstore.Store, notify.EventQueue) { return store, repo.QueueModuleEvent }}
	if err := n.Registry.Register(notify.Definition{Type: "report_ready", TitleZh: "报表完成", TitleEn: "Report ready"}); err != nil {
		t.Fatal(err)
	}
	event := notify.Event{Kind: "report_ready", RecipientID: member.ID, SourceID: "report-1", Title: "Report", Body: "Private results", Detail: "Ready"}
	before, err := repo.ListMailJobs(ctx, 1, 20, "pending", "webhook")
	if err != nil {
		t.Fatal(err)
	}
	tx, err := store.DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err = n.EmitTx(ctx, tx, event); err != nil {
		t.Fatal(err)
	}
	if err = tx.Rollback(); err != nil {
		t.Fatal(err)
	}
	invalid := event
	invalid.RecipientID = "not-a-member"
	if n.Emit(ctx, invalid) == nil {
		t.Fatal("unknown recipient accepted")
	}
	var count int
	if err = store.Row(ctx, store.DB, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE type='report_ready'").Scan(&count); err != nil || count != 0 || hub.calls != 0 {
		t.Fatal("failed event leaked", count, hub.calls, err)
	}
	if err = n.Emit(ctx, event); err != nil {
		t.Fatal(err)
	}
	event.Body = "Overwritten"
	if err = n.Emit(ctx, event); err != nil {
		t.Fatal(err)
	}
	feed, err := repo.InboxFeed(ctx, member.ID, 1, 20)
	if err != nil || len(feed.Items) != 1 || feed.Items[0].Body != "Private results" || hub.calls != 1 {
		t.Fatal("duplicate event changed inbox", feed, hub.calls, err)
	}
	after, err := repo.ListMailJobs(ctx, 1, 20, "pending", "webhook")
	if err != nil || *after.Total != *before.Total+1 {
		t.Fatal("unexpected outbox count", after, err)
	}
	for _, job := range after.Items {
		var payload string
		if err = store.Row(ctx, store.DB, "SELECT payload FROM unicore_mail_jobs WHERE id=?", job.ID).Scan(&payload); err != nil {
			t.Fatal(err)
		}
		plain, err := repo.NotificationSecrets.Open(payload)
		var message mailer.Message
		if err != nil || json.Unmarshal([]byte(plain), &message) != nil {
			t.Fatal("invalid payload", err)
		}
		if message.Event == event.Kind && message.Body == member.Username+": Ready" && message.Destination != "" {
			return
		}
	}
	t.Fatal("missing safe external summary")
}
