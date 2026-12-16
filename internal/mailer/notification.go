// Author: yunnuo <ymz@ebox.vip>
// Description: Product events reuse the encrypted, retried mail queue without exposing a public send API.
package mailer

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yunnuo/unicore/internal/settings"
)

type Notification struct{ To, Title, Detail string }

// QueuedNotification keeps channel attribution outside the encrypted payload for delivery logs.
type QueuedNotification struct{ Payload, Channel string }

// NotificationBatchStore must persist the complete batch atomically.
type NotificationBatchStore interface {
	EnqueueNotifications(ctx context.Context, messages []QueuedNotification, actor string, now, expires int) error
}

type NotificationStore interface {
	EnqueueNotification(ctx context.Context, encrypted, actor string, now, expires int) error
}

// Notify always requires an explicit recipient, including for legacy callers.
func (s *Service) Notify(ctx context.Context, input Notification, actor string) error {
	return s.queueMail(ctx, input, actor, false)
}

// NotifyAdmin targets only the configured site mailbox, never the initiating actor.
func (s *Service) NotifyAdmin(ctx context.Context, title, detail, actor string) error {
	return s.queueMail(ctx, Notification{Title: title, Detail: detail}, actor, true)
}

func (s *Service) queueMail(ctx context.Context, input Notification, actor string, admin bool) error {
	if (!admin && !settings.ValidEmail(input.To)) || strings.TrimSpace(input.Title) == "" || strings.ContainsAny(input.Title, "\r\n\x00") || !utf8.ValidString(input.Title+input.Detail) || utf8.RuneCountInString(input.Title) > 80 || strings.TrimSpace(input.Detail) == "" || utf8.RuneCountInString(input.Detail) > 2000 {
		return settings.ErrInvalid
	}
	store, ok := s.Store.(NotificationStore)
	if !ok {
		return ErrUnavailable
	}
	values, err := s.Settings.Raw(ctx)
	if err != nil {
		return err
	}
	if admin {
		input.To = values["site.admin_email"]
	}
	if !settings.ValidEmail(input.To) {
		return settings.ErrInvalid
	}
	if !settings.MailReady(values) {
		return settings.ErrMailNotReady
	}
	logo, err := s.Settings.Logo(ctx)
	if err != nil {
		return err
	}
	values["site.base_url"] = settings.MailBaseURL(values, s.BaseURL)
	message, err := RenderConfigured(values, "notification", "", input.To, false, logo, map[string]string{"title": input.Title, "detail": input.Detail})
	if err != nil {
		return err
	}
	payload := s.Encrypt(message)
	if len(payload) > 65535 {
		return settings.ErrInvalid
	}
	now := int(time.Now().Unix())
	return store.EnqueueNotification(ctx, payload, actor, now, now+24*60*60)
}
