// Author: yunnuo <ymz@ebox.vip>
// Description: Super-administrator summaries and bounded audit metadata, aggregated in SQL.
package platformsql

import (
	"context"
	"database/sql"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/domain"
	"github.com/yunnuo/unicore/internal/platform"
)

// Attention is a security-event classification, never an instance health signal.
const attentionSQL = "(action LIKE '%.failed' OR action LIKE '%.denied' OR action LIKE '%.invalid' OR action LIKE '%.rejected')"

func (r *Repository) Dashboard(ctx context.Context, queries ...contracts.DashboardQuery) (contracts.Dashboard, error) {
	q := contracts.DashboardQuery{Days: 7, Page: 1}
	if len(queries) > 0 {
		q = queries[0]
	}
	now := time.Now().UTC()
	window, valid := domain.ReportingWindow(q.Days, now)
	result := contracts.Dashboard{Days: q.Days, GeneratedAt: int(now.Unix()), Audit: []contracts.AuditEntry{}, Activity7d: []contracts.ActivityDay{}, Activity: []contracts.DashboardActivity{}, TopActions: []contracts.DashboardAction{}, Page: q.Page, PageSize: 10}
	if !valid || !domain.ValidPage(q.Page, 10) || utf8.RuneCountInString(q.Search) > 128 || (q.Status != "" && q.Status != "normal" && q.Status != "attention") {
		return result, platform.ErrInput
	}
	var options *sql.TxOptions
	if r.Store.Dialect != "sqlite" {
		options = &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true}
	}
	tx, err := r.Store.DB.BeginTx(ctx, options)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	start, previous, end := window.Start.Unix(), window.PreviousStart.Unix(), now.Unix()+1
	err = r.row(ctx, tx, `SELECT COUNT(*),
 COALESCE(SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN last_login_at>=? THEN 1 ELSE 0 END),0) FROM unicore_users`, start, end, previous, start, now.Truncate(24*time.Hour).Unix(), end, now.Add(-7*24*time.Hour).Unix()).Scan(&result.TotalUsers, &result.NewUsers, &result.PreviousNewUsers, &result.TodayNewUsers, &result.ActiveUsers7d)
	if err != nil {
		return result, err
	}
	err = r.row(ctx, tx, `SELECT
 COALESCE(SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at>=? AND `+attentionSQL+` THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at<? AND `+attentionSQL+` THEN 1 ELSE 0 END),0)
 FROM unicore_audit_logs WHERE created_at>=? AND created_at<?`, start, start, start, start, previous, end).Scan(&result.Events, &result.PreviousEvents, &result.Attention, &result.PreviousAttention)
	if err != nil {
		return result, err
	}
	// Epoch-day grouping uses integer arithmetic supported by all three dialects.
	rows, err := r.rows(ctx, tx, `SELECT created_at-(created_at % 86400) AS day,COUNT(*),SUM(CASE WHEN `+attentionSQL+` THEN 1 ELSE 0 END) FROM unicore_audit_logs WHERE created_at>=? AND created_at<? GROUP BY day ORDER BY day`, start, end)
	if err != nil {
		return result, err
	}
	buckets := map[string]contracts.DashboardActivity{}
	for rows.Next() {
		var day int64
		var item contracts.DashboardActivity
		if err = rows.Scan(&day, &item.Count, &item.Attention); err != nil {
			rows.Close()
			return result, err
		}
		item.Date = time.Unix(day, 0).UTC().Format("2006-01-02")
		buckets[item.Date] = item
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	for i := 0; i < q.Days; i++ {
		date := window.Start.AddDate(0, 0, i).Format("2006-01-02")
		item := buckets[date]
		item.Date = date
		result.Activity = append(result.Activity, item)
		if i >= q.Days-7 {
			result.Activity7d = append(result.Activity7d, contracts.ActivityDay{Date: date, Count: item.Count})
		}
	}
	rows, err = r.rows(ctx, tx, "SELECT action,COUNT(*) AS count FROM unicore_audit_logs WHERE created_at>=? AND created_at<? GROUP BY action ORDER BY count DESC,action ASC LIMIT 5", start, end)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var item contracts.DashboardAction
		if err = rows.Scan(&item.Action, &item.Count); err != nil {
			rows.Close()
			return result, err
		}
		result.TopActions = append(result.TopActions, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	where := "a.created_at>=? AND a.created_at<?"
	args := []any{start, end}
	if q.Status == "attention" {
		where += " AND " + attentionSQL
	} else if q.Status == "normal" {
		where += " AND NOT " + attentionSQL
	}
	if q.Search != "" {
		where += " AND (LOWER(a.action) LIKE LOWER(?) ESCAPE '!' OR LOWER(a.actor_id) LIKE LOWER(?) ESCAPE '!' OR LOWER(" + auditActorNameSQL + ") LIKE LOWER(?) ESCAPE '!')"
		pattern := "%" + strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(q.Search) + "%"
		args = append(args, pattern, pattern, pattern)
	}
	if err = r.row(ctx, tx, "SELECT COUNT(*)"+auditActorsSQL+" WHERE "+where, args...).Scan(&result.AuditTotal); err != nil {
		return result, err
	}
	args = append(args, result.PageSize, domain.PageOffset(q.Page, result.PageSize))
	rows, err = r.rows(ctx, tx, "SELECT a.id,a.actor_id,a.action,a.created_at,"+auditActorNameSQL+auditActorsSQL+" WHERE "+where+" ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?", args...)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var item contracts.AuditEntry
		if err = rows.Scan(&item.ID, &item.ActorID, &item.Action, &item.CreatedAt, &item.ActorName); err != nil {
			rows.Close()
			return result, err
		}
		result.Audit = append(result.Audit, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	return result, tx.Commit()
}
