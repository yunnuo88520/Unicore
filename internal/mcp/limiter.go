// Author: yunnuo <ymz@ebox.vip>
// Description: Bounded, expiring in-process concurrency slots and minute rate windows for MCP calls.
package mcp

import (
	"sync"
	"time"
)

const (
	limiterMaxEntries  = 20000
	limiterIdleSeconds = 10 * 60
)

type limiterSlot struct {
	channel chan struct{}
	seen    int64
}

// limiter bounds concurrent executions and rate windows in one process.
// Rebuilding on a settings change leaves old slots to their release closures.
type limiter struct {
	global            chan struct{}
	userCap           int
	credentialCap     int
	mu                sync.Mutex
	users             map[string]*limiterSlot
	creds             map[string]*limiterSlot
	windows           map[string][]int64
	nextSweep         int64
	nextCapacitySweep int64
	now               func() int64
}

func newLimiter(limits Limits) *limiter {
	return &limiter{
		global:  make(chan struct{}, max(1, limits.GlobalConcurrency)),
		userCap: max(1, limits.UserConcurrency), credentialCap: max(1, limits.CredentialConcurrency),
		users: map[string]*limiterSlot{}, creds: map[string]*limiterSlot{},
		windows: map[string][]int64{}, now: time.Now().Unix,
	}
}

// sweep runs under mu. Busy slots are never evicted: acquisition and release
// also hold mu so an idle entry cannot disappear just before it is acquired.
func (l *limiter) sweep(now int64) {
	if now < l.nextCapacitySweep || now < l.nextSweep && len(l.users) < limiterMaxEntries && len(l.creds) < limiterMaxEntries && len(l.windows) < limiterMaxEntries {
		return
	}
	for _, slots := range []map[string]*limiterSlot{l.users, l.creds} {
		for key, entry := range slots {
			if len(entry.channel) == 0 && entry.seen <= now-limiterIdleSeconds {
				delete(slots, key)
			}
		}
	}
	for key, window := range l.windows {
		if len(window) == 0 || window[len(window)-1] <= now-60 {
			delete(l.windows, key)
		}
	}
	l.nextSweep = now + 60
	// Full caches may retry expiry sooner, but never scan on every request.
	l.nextCapacitySweep = now + 1
}

// slots acquires all three budgets atomically, failing closed at capacity.
// The returned release function must be called exactly once.
func (l *limiter) slots(user, credential string) (func(), bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	u, c := l.users[user], l.creds[credential]
	if u == nil && len(l.users) >= limiterMaxEntries || c == nil && len(l.creds) >= limiterMaxEntries {
		return nil, false
	}
	if u == nil {
		u = &limiterSlot{channel: make(chan struct{}, l.userCap)}
		l.users[user] = u
	}
	if c == nil {
		c = &limiterSlot{channel: make(chan struct{}, l.credentialCap)}
		l.creds[credential] = c
	}
	u.seen, c.seen = now, now
	if len(l.global) == cap(l.global) || len(u.channel) == cap(u.channel) || len(c.channel) == cap(c.channel) {
		return nil, false
	}
	l.global <- struct{}{}
	u.channel <- struct{}{}
	c.channel <- struct{}{}
	return func() {
		l.mu.Lock()
		defer l.mu.Unlock()
		<-c.channel
		<-u.channel
		<-l.global
		u.seen, c.seen = l.now(), l.now()
	}, true
}

// allow only consumes entries when every window admits the call. New keys
// cannot evict a live budget and are rejected if expiry cannot free capacity.
func (l *limiter) allow(perMinute int, keys ...string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	unique := make(map[string]bool, len(keys))
	needed := 0
	for _, key := range keys {
		if unique[key] {
			continue
		}
		unique[key] = true
		window, exists := l.windows[key]
		if !exists {
			needed++
		}
		keep := window[:0]
		for _, stamp := range window {
			if stamp > now-60 {
				keep = append(keep, stamp)
			}
		}
		if exists {
			l.windows[key] = keep
		}
		if len(keep) >= max(1, perMinute) {
			return false
		}
	}
	if len(l.windows)+needed > limiterMaxEntries {
		return false
	}
	for key := range unique {
		l.windows[key] = append(l.windows[key], now)
	}
	return true
}
