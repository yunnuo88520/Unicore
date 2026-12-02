// Author: yunnuo <ymz@ebox.vip>
package domain

import (
	"testing"
	"time"
)

func TestReportingWindowUTCAndPreviousPeriod(t *testing.T) {
	now := time.Date(2024, 3, 1, 1, 30, 0, 0, time.FixedZone("UTC+8", 8*3600))
	for _, days := range []int{7, 30, 90} {
		w, ok := ReportingWindow(days, now)
		if !ok || w.Start.Location() != time.UTC || w.Start.Format("2006-01-02") != now.UTC().Truncate(24*time.Hour).AddDate(0, 0, 1-days).Format("2006-01-02") || w.Start.Sub(w.PreviousStart) != time.Duration(days)*24*time.Hour || !w.End.Equal(now) {
			t.Fatalf("window %d: %+v", days, w)
		}
	}
	for _, days := range []int{-1, 0, 1, 8, 365} {
		if _, ok := ReportingWindow(days, now); ok {
			t.Fatal("invalid range", days)
		}
	}
}
