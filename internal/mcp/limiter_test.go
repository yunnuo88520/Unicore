// Author: yunnuo <ymz@ebox.vip>
// Description: Concurrent limiter publication, bounded cache expiry and UTF-8-safe record truncation.
package mcp

import (
	"fmt"
	"sync"
	"testing"
	"unicode/utf8"
)

func TestLimiterForConcurrentSettings(t *testing.T) {
	s := NewService(ServiceConfig{})
	var wg sync.WaitGroup
	for i := range 32 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 1000 {
				limits := Limits{GlobalConcurrency: i + 1, UserConcurrency: i%8 + 1, CredentialConcurrency: i%4 + 1}
				l := s.limiterFor(limits)
				if l == nil || cap(l.global) != limits.GlobalConcurrency || l.userCap != limits.UserConcurrency || l.credentialCap != limits.CredentialConcurrency {
					t.Errorf("limiter did not match settings: %+v", limits)
					return
				}
			}
		}()
	}
	wg.Wait()
	limits := Limits{GlobalConcurrency: 2}
	if s.limiterFor(limits) != s.limiterFor(limits) {
		t.Fatal("unchanged settings reset the active budgets")
	}
}

func TestLimiterCapacityAndIdleExpiry(t *testing.T) {
	l := newLimiter(Limits{GlobalConcurrency: 2, UserConcurrency: 1, CredentialConcurrency: 1})
	now := int64(1000)
	l.now = func() int64 { return now }
	for i := range limiterMaxEntries {
		key := fmt.Sprint(i)
		release, ok := l.slots(key, key)
		if !ok || !l.allow(1, key) {
			t.Fatal("capacity rejected early", i)
		}
		release()
	}
	if _, ok := l.slots("overflow", "overflow"); ok || l.allow(1, "overflow") {
		t.Fatal("new identities exceeded capacity")
	}
	if len(l.users) != limiterMaxEntries || len(l.creds) != limiterMaxEntries || len(l.windows) != limiterMaxEntries {
		t.Fatal("cache grew past its bound")
	}
	release, ok := l.slots("0", "0")
	if !ok {
		t.Fatal("existing slots refused at capacity")
	}
	now += limiterIdleSeconds
	if !l.allow(1, "fresh") {
		t.Fatal("expired windows were not reclaimed")
	}
	if len(l.users) != 1 || len(l.creds) != 1 || len(l.windows) != 1 {
		t.Fatal("idle keys survived, or active slots were removed")
	}
	if _, ok := l.slots("0", "other"); ok {
		t.Fatal("expiry lost an active user's concurrency budget")
	}
	release()
	now += limiterIdleSeconds
	release, ok = l.slots("fresh", "fresh")
	if !ok {
		t.Fatal("idle slots were not reclaimed")
	}
	release()
	if _, ok := l.users["0"]; ok {
		t.Fatal("released slot never expired")
	}
}

func TestLimiterConcurrentSlotsAndWindows(t *testing.T) {
	l := newLimiter(Limits{GlobalConcurrency: 4, UserConcurrency: 1, CredentialConcurrency: 1})
	var wg sync.WaitGroup
	for i := range 32 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 100 {
				key := fmt.Sprint(i % 4)
				l.allow(10000, key)
				if release, ok := l.slots(key, key); ok {
					release()
				}
			}
		}()
	}
	wg.Wait()
	if len(l.global) != 0 {
		t.Fatal("concurrency slots leaked")
	}
}

func TestLimiterCapacitySweepCooldown(t *testing.T) {
	l := newLimiter(Limits{GlobalConcurrency: 1, UserConcurrency: 1, CredentialConcurrency: 1})
	now := int64(1000)
	l.now = func() int64 { return now }
	for i := range limiterMaxEntries {
		key := fmt.Sprint(i)
		l.users[key] = &limiterSlot{channel: make(chan struct{}, 1), seen: now}
		l.creds[key] = &limiterSlot{channel: make(chan struct{}, 1), seen: now}
		l.windows[key] = []int64{now}
	}
	if l.allow(1, "overflow") {
		t.Fatal("new window admitted at capacity")
	}
	// Make an idle entry reclaimable after a sweep found no expired keys.
	// Its survival proves repeated calls do not scan within the cooldown.
	l.users["0"].seen, l.creds["0"].seen = now-limiterIdleSeconds, now-limiterIdleSeconds
	l.windows["0"] = []int64{now - 60}
	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if release, ok := l.slots("overflow", "overflow"); ok {
				release()
				t.Error("slot sweep ignored cooldown")
			}
			if l.allow(1, "overflow") {
				t.Error("window sweep ignored cooldown")
			}
		}()
	}
	wg.Wait()
	if l.users["0"] == nil || l.creds["0"] == nil || len(l.windows["0"]) == 0 {
		t.Fatal("expired entries scanned during cooldown")
	}
	now++
	release, ok := l.slots("overflow", "overflow")
	if !ok || !l.allow(1, "overflow") {
		t.Fatal("capacity did not recover after one second")
	}
	release()
	if len(l.users) != limiterMaxEntries || len(l.creds) != limiterMaxEntries || len(l.windows) != limiterMaxEntries {
		t.Fatal("capacity changed after reclaiming expired entries")
	}
}

func TestTruncateUTF8(t *testing.T) {
	for _, tc := range []struct {
		value string
		max   int
		want  string
	}{
		{"中文名称", 4, "中"}, {"a😀b", 3, "a"}, {"😀", 1, ""},
		{"abc", 2, "ab"}, {"短", 10, "短"}, {"abc", 0, ""}, {"abc", -1, ""},
	} {
		got := truncate(tc.value, tc.max)
		if got != tc.want || !utf8.ValidString(got) {
			t.Errorf("truncate(%q, %d) = %q, want %q", tc.value, tc.max, got, tc.want)
		}
	}
}
