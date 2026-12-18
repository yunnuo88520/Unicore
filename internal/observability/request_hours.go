// Author: yunnuo <ymz@ebox.vip>
// Description: Bounded hourly counts of completed application API requests.
package observability

import (
	"sync"
	"time"
)

const retainedRequestHours = 48

type RequestHour struct {
	Hour  time.Time
	Count int
}

type requestHours struct {
	mu      sync.Mutex
	started time.Time
	buckets [retainedRequestHours]RequestHour
}

func (h *requestHours) record(now time.Time) {
	h.mu.Lock()
	defer h.mu.Unlock()
	hour := now.UTC().Truncate(time.Hour)
	bucket := &h.buckets[hour.Unix()/3600%retainedRequestHours]
	if !bucket.Hour.Equal(hour) {
		*bucket = RequestHour{Hour: hour}
	}
	bucket.Count++
}

// snapshot includes observed empty hours and leaves earlier hours absent.
func (h *requestHours) snapshot(now time.Time) []RequestHour {
	h.mu.Lock()
	defer h.mu.Unlock()
	last := now.UTC().Truncate(time.Hour)
	first := last.Truncate(24 * time.Hour).Add(-24 * time.Hour)
	if processStart := h.started.UTC().Truncate(time.Hour); processStart.After(first) {
		first = processStart
	}
	rows := make([]RequestHour, 0, retainedRequestHours)
	for hour := first; !hour.After(last); hour = hour.Add(time.Hour) {
		bucket := h.buckets[hour.Unix()/3600%retainedRequestHours]
		row := RequestHour{Hour: hour}
		if bucket.Hour.Equal(hour) {
			row.Count = bucket.Count
		}
		rows = append(rows, row)
	}
	return rows
}

func (m *Metrics) RecordApplicationRequest(now time.Time) {
	m.requestHours.record(now)
}

func (m *Metrics) ApplicationRequestHours(now time.Time) []RequestHour {
	return m.requestHours.snapshot(now)
}
