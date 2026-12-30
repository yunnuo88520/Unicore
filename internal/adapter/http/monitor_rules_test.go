// Author: yunnuo <ymz@ebox.vip>
// Description: Alert-rule decoding and persistence failures never alter live engine state.
package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/bootstrap"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/monitor"
	"github.com/yunnuo/unicore/internal/platform"
)

type failingAlertRuleStore struct{ saves int }

func (*failingAlertRuleStore) LoadRulesJSON(context.Context) (string, error) { return "", nil }
func (s *failingAlertRuleStore) SaveRulesJSON(context.Context, string) error {
	s.saves++
	return errors.New("disk unavailable")
}

func TestMonitorRulesPersistenceAndDecodeFailuresPreserveMemory(t *testing.T) {
	f := newTokenHTTP(t)
	engine := monitor.NewAlertEngine(nil, nil, nil, true, monitor.AlertOptions{})
	t.Cleanup(engine.Stop)
	engine.SetRules(monitor.DefaultAlertRules(true))
	service := monitor.New(monitor.Options{Profile: "web-platform"})
	service.SetAlertEngine(engine)
	store := &failingAlertRuleStore{}
	router := New(Config{Core: bootstrap.Core(), Install: f.manager, Monitor: service, AlertRulesStore: store})
	before := engine.RulesContract()
	data, _ := json.Marshal(before)
	var submitted contracts.MonitorAlertRules
	_ = json.Unmarshal(data, &submitted)
	submitted.Rules[0].Enabled = !submitted.Rules[0].Enabled
	data, _ = json.Marshal(submitted)
	for _, tc := range []struct {
		name, body, contentType string
		status                  int
	}{
		{"persistence", string(data), "application/json", 503},
		{"unknown field", `{"version":1,"rules":[],"unexpected":true}`, "application/json", 400},
		{"invalid rule", `{"version":1,"rules":[{"id":"unknown","enabled":true}]}`, "application/json", 400},
		{"oversize", strings.Repeat(" ", 64<<10) + string(data), "application/json", 413},
		{"content type", string(data), "text/plain", 415},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("PUT", "http://localhost/api/v1/admin/monitor/alert-rules", strings.NewReader(tc.body))
			r.Header.Set("Content-Type", tc.contentType)
			r.Header.Set("X-CSRF-Token", platform.CSRF(f.adminRaw))
			r.AddCookie(&http.Cookie{Name: sessionCookie, Value: f.adminRaw})
			w := httptest.NewRecorder()
			router.ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("got %d: %s", w.Code, w.Body.String())
			}
			if !reflect.DeepEqual(before, engine.RulesContract()) {
				t.Fatal("failed update changed live rules")
			}
		})
	}
	if store.saves != 1 {
		t.Fatalf("invalid submissions reached persistence: %d saves", store.saves)
	}
}

type recordingAlertRuleStore struct {
	data       string
	beforeSave func()
}

func (s *recordingAlertRuleStore) LoadRulesJSON(context.Context) (string, error) { return s.data, nil }
func (s *recordingAlertRuleStore) SaveRulesJSON(_ context.Context, data string) error {
	s.beforeSave()
	s.data = data
	return nil
}

func TestMonitorRulesPersistBeforeApply(t *testing.T) {
	f := newTokenHTTP(t)
	engine := monitor.NewAlertEngine(nil, nil, nil, true, monitor.AlertOptions{})
	t.Cleanup(engine.Stop)
	engine.SetRules(monitor.DefaultAlertRules(true))
	before := engine.RulesContract()
	store := &recordingAlertRuleStore{beforeSave: func() {
		if !reflect.DeepEqual(before, engine.RulesContract()) {
			t.Fatal("rules applied before persistence")
		}
	}}
	service := monitor.New(monitor.Options{Profile: "web-platform"})
	service.SetAlertEngine(engine)
	router := New(Config{Core: bootstrap.Core(), Install: f.manager, Monitor: service, AlertRulesStore: store})
	data, _ := json.Marshal(before)
	var submitted contracts.MonitorAlertRules
	_ = json.Unmarshal(data, &submitted)
	submitted.Rules[0].Enabled = !submitted.Rules[0].Enabled
	threshold := 85.5
	submitted.Rules[0].TriggerValue = &threshold
	data, _ = json.Marshal(submitted)
	r := httptest.NewRequest("PUT", "http://localhost/api/v1/admin/monitor/alert-rules", strings.NewReader(string(data)))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-CSRF-Token", platform.CSRF(f.adminRaw))
	r.AddCookie(&http.Cookie{Name: sessionCookie, Value: f.adminRaw})
	w := httptest.NewRecorder()
	router.ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("got %d: %s", w.Code, w.Body.String())
	}
	if !reflect.DeepEqual(submitted, engine.RulesContract()) {
		t.Fatal("successful save did not apply submitted rules")
	}
	restarted := monitor.NewAlertEngine(nil, nil, nil, true, monitor.AlertOptions{})
	t.Cleanup(restarted.Stop)
	restarted.SetRules(monitor.DecodeRules(store.data, true))
	if !reflect.DeepEqual(engine.RulesContract(), restarted.RulesContract()) {
		t.Fatal("persisted rules differ after reload")
	}
}
