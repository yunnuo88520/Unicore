// Author: yunnuo <ymz@ebox.vip>
package observability

import (
	"testing"
	"time"
)

func TestRequestHoursReserveZeroForObservedHours(t *testing.T) {
	yesterday := time.Date(2026, 12, 17, 21, 0, 0, 0, time.UTC)
	hours := requestHours{started: yesterday.Add(30 * time.Minute)}
	hours.record(yesterday.Add(31 * time.Minute))
	hours.record(yesterday.Add(32 * time.Minute))
	hours.record(yesterday.Add(3 * time.Hour))
	rows := hours.snapshot(yesterday.Add(3 * time.Hour))
	if len(rows) != 4 || !rows[0].Hour.Equal(yesterday) || rows[0].Count != 2 || rows[1].Count != 0 || rows[3].Count != 1 {
		t.Fatalf("unexpected buckets across UTC midnight: %+v", rows)
	}

	next := yesterday.Add(72 * time.Hour)
	hours.record(next)
	rows = hours.snapshot(next)
	if !rows[0].Hour.Equal(next.Truncate(24*time.Hour).Add(-24*time.Hour)) || rows[len(rows)-1].Count != 1 {
		t.Fatalf("retained buckets leaked stale counts: %+v", rows)
	}
	for _, row := range rows[:len(rows)-1] {
		if row.Count != 0 {
			t.Fatalf("unexpected stale count: %+v", row)
		}
	}
}
