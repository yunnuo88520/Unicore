// Author: yunnuo <ymz@ebox.vip>
// Description: Owner-only note snapshots, UTC creation/latest-edit distributions and bounded recent metadata.
package notessql

import (
	"context"
	"database/sql"
	"time"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/domain"
	notedomain "github.com/yunnuo/unicore/internal/modules/notes/domain"
)

func (r *Repository) Overview(ctx context.Context, scope string, days int) (contracts.NoteOverview, error) {
	now := time.Now().UTC()
	window, ok := domain.ReportingWindow(days, now)
	result := contracts.NoteOverview{Days: days, GeneratedAt: int(now.Unix()), Activity: []contracts.NoteOverviewDay{}, Recent: []contracts.NoteOverviewRecent{}}
	if !ok || scope == "" {
		return result, notedomain.ErrNoteInvalid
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
	err = r.Store.Row(ctx, tx, `SELECT COUNT(*),
 COALESCE(SUM(CASE WHEN status='open' THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN version>1 AND updated_at>=? AND updated_at<? THEN 1 ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN version>1 AND updated_at>=? AND updated_at<? THEN 1 ELSE 0 END),0)
 FROM unicore_example_notes WHERE scope_key=? AND deleted_at=0`, start, end, previous, start, start, end, previous, start, scope).Scan(&result.Total, &result.Open, &result.Done, &result.Created, &result.PreviousCreated, &result.Updated, &result.PreviousUpdated)
	if err != nil {
		return result, err
	}
	buckets := map[string]contracts.NoteOverviewDay{}
	for _, column := range []string{"created_at", "updated_at"} {
		extra := ""
		if column == "updated_at" {
			extra = " AND version>1"
		}
		rows, e := r.Store.Rows(ctx, tx, "SELECT "+column+"-("+column+" % 86400) AS day,COUNT(*) FROM unicore_example_notes WHERE scope_key=? AND deleted_at=0 AND "+column+">=? AND "+column+"<?"+extra+" GROUP BY day ORDER BY day", scope, start, end)
		if e != nil {
			return result, e
		}
		for rows.Next() {
			var stamp int64
			var count int
			if e = rows.Scan(&stamp, &count); e != nil {
				rows.Close()
				return result, e
			}
			date := time.Unix(stamp, 0).UTC().Format("2006-01-02")
			item := buckets[date]
			item.Date = date
			if column == "created_at" {
				item.Created = count
			} else {
				item.Updated = count
			}
			buckets[date] = item
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return result, e
		}
	}
	for i := 0; i < days; i++ {
		date := window.Start.AddDate(0, 0, i).Format("2006-01-02")
		item := buckets[date]
		item.Date = date
		result.Activity = append(result.Activity, item)
	}
	rows, err := r.Store.Rows(ctx, tx, "SELECT id,title,status,updated_at FROM unicore_example_notes WHERE scope_key=? AND deleted_at=0 AND status='open' ORDER BY updated_at DESC,id DESC LIMIT 5", scope)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var item contracts.NoteOverviewRecent
		if err = rows.Scan(&item.ID, &item.Title, &item.Status, &item.UpdatedAt); err != nil {
			rows.Close()
			return result, err
		}
		result.Recent = append(result.Recent, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	return result, tx.Commit()
}
