// Author: yunnuo <ymz@ebox.vip>
// Description: Consecutive failures, expiry, success reset and IP isolation without wall-clock sleeps.
package platform

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

func TestLoginGuardCapacityFailsClosedAndReclaimsExpired(t *testing.T) {
	now := time.Unix(100000, 0)
	g := loginGuard{items: map[string]loginFailure{}}
	for i := range 20000 {
		g.items[fmt.Sprint(i)] = loginFailure{seen: now}
	}
	// Existing addresses must still accumulate failures when the map is full.
	g.record("0", false, 1, time.Minute, now)
	if g.check("0", now) || g.check("overflow", now) {
		t.Fatal("capacity bypassed login bans")
	}
	g.record("overflow", false, 1, time.Minute, now)
	if len(g.items) != 20000 {
		t.Fatal("unbounded login guard")
	}
	// Reclaim an expired ban even if it was seen less than a day ago.
	g.items["expired"] = loginFailure{until: now.Add(-time.Second), seen: now.Add(-2 * time.Minute)}
	delete(g.items, "1")
	now = now.Add(time.Second)
	g.record("overflow", false, 1, time.Minute, now)
	if g.check("overflow", now) || len(g.items) != 20000 {
		t.Fatal("expired entry was not reused for a new ban")
	}
	if !g.check("new-ip", now.Add(25*time.Hour)) {
		t.Fatal("expired capacity never recovered")
	}
}

func TestLoginGuardPruneCooldown(t *testing.T) {
	now := time.Unix(100000, 0)
	g := loginGuard{items: map[string]loginFailure{}}
	for i := range 20000 {
		g.items[fmt.Sprint(i)] = loginFailure{seen: now}
	}
	// A full scan finds nothing to evict. Newly expired bans must wait at
	// most one second, while checks and failure records share the cooldown.
	if g.check("overflow", now) {
		t.Fatal("untracked address admitted at capacity")
	}
	g.items["1"] = loginFailure{seen: now, until: now.Add(500 * time.Millisecond)}
	during := now.Add(999 * time.Millisecond)
	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if g.check("overflow", during) {
				t.Error("capacity prune ignored cooldown")
			}
			g.record("overflow", false, 1, time.Minute, during)
		}()
	}
	wg.Wait()
	if _, exists := g.items["1"]; !exists || len(g.items) != 20000 {
		t.Fatal("pruned during cooldown or exceeded capacity")
	}
	if !g.check("overflow", now.Add(time.Second)) {
		t.Fatal("expired ban was not reclaimed after cooldown")
	}
	g.record("overflow", false, 1, time.Minute, now.Add(time.Second))
	if g.check("overflow", now.Add(time.Second)) || len(g.items) != 20000 {
		t.Fatal("reclaimed capacity lost the new ban")
	}
	// Successful authentication still frees its own entry immediately.
	g.record("overflow", true, 1, time.Minute, now.Add(time.Second))
	if !g.check("fresh", now.Add(time.Second)) {
		t.Fatal("success reset was delayed by pruning cooldown")
	}
}

func TestLoginIPBan(t *testing.T) {
	var g loginGuard
	now := time.Unix(100000, 0)
	for i := 0; i < 3; i++ {
		g.record("192.0.2.1", false, 3, 15*time.Minute, now)
	}
	if g.check("192.0.2.1", now) || !g.check("192.0.2.2", now) {
		t.Fatal("ban or isolation failed")
	}
	if !g.check("192.0.2.1", now.Add(15*time.Minute)) {
		t.Fatal("ban did not expire")
	}
	later := now.Add(16 * time.Minute)
	g.record("192.0.2.1", false, 3, time.Minute, later)
	g.record("192.0.2.1", true, 3, time.Minute, later)
	for i := 0; i < 2; i++ {
		g.record("192.0.2.1", false, 3, time.Minute, later)
	}
	if !g.check("192.0.2.1", later) {
		t.Fatal("successful login did not reset failures")
	}
	g.record("192.0.2.1", false, 3, time.Minute, later)
	if g.check("192.0.2.1", later) {
		t.Fatal("new failure sequence did not ban")
	}
}
