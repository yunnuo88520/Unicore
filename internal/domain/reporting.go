// Author: yunnuo <ymz@ebox.vip>
// Description: UTC calendar windows shared by read-only product summaries.
package domain

import "time"

// ReportWindow is a computed value object with no persisted identity or lifecycle.
type ReportWindow struct {
	Days                      int
	Start, PreviousStart, End time.Time
}

func ReportingWindow(days int, now time.Time) (ReportWindow, bool) {
	if days != 7 && days != 30 && days != 90 {
		return ReportWindow{}, false
	}
	today := now.UTC().Truncate(24 * time.Hour)
	start := today.AddDate(0, 0, 1-days)
	return ReportWindow{Days: days, Start: start, PreviousStart: start.AddDate(0, 0, -days), End: now.UTC()}, true
}
