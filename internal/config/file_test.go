// Author: yunnuo <ymz@ebox.vip>
// Description: Startup files round-trip, reject typos and never overwrite existing configuration.
package config

import (
	"bytes"
	"errors"
	"flag"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestStartupFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "unicore.json")
	if err := Generate(path); err != nil {
		t.Fatal(err)
	}
	before, _ := os.ReadFile(path)
	if err := Generate(path); err == nil {
		t.Fatal("overwrote existing configuration")
	}
	after, _ := os.ReadFile(path)
	if string(before) != string(after) {
		t.Fatal("existing configuration changed")
	}
	options, err := LoadWeb([]string{"--config", path}, func(string) string { return "" })
	if err != nil || options.Deployment != "tar" || options.DataDir != filepath.Join(filepath.Dir(path), "data") {
		t.Fatal(options, err)
	}
	if err = os.WriteFile(path, []byte(`{"listen":"127.0.0.1:9001","log_level":"warn"}`), 0600); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{"APP_CONFIG": path, "APP_LISTEN": "127.0.0.1:9002"}
	options, err = LoadWeb([]string{"--listen", "127.0.0.1:9003"}, func(key string) string { return env[key] })
	if err != nil || options.Listen != "127.0.0.1:9003" || options.Log.Level != "warn" {
		t.Fatal(options, err)
	}
	options, err = LoadWeb(nil, func(key string) string { return env[key] })
	if err != nil || options.Listen != "127.0.0.1:9002" {
		t.Fatal(options, err)
	}
	for _, data := range []string{`null`, `[]`, `{"listen":null}`, `{"api_docs":null}`, `{"data_dir":""}`, `{"listen":""}`, `{"lissten":"127.0.0.1:8000"}`, `{"listen":42}`, `{"listen":"127.0.0.1:3000","listen":"127.0.0.1:9000"}`, `{"api_docs":"yes"}`, `{} {}`, `{"profile":"desktop"}`, `{"monitor_listen":"0.0.0.0:9090"}`} {
		if err = os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err = LoadWeb([]string{"--config=" + path}, func(string) string { return "" }); err == nil {
			t.Errorf("accepted %s", data)
		}
	}
	for _, args := range [][]string{{"--config"}, {"--config="}, {"--config", path + "missing"}} {
		if _, err = LoadWeb(args, func(string) string { return "" }); err == nil {
			t.Fatal("invalid file path accepted", args)
		}
	}
}

func TestStartupFlagsUseStandardParsing(t *testing.T) {
	empty := func(string) string { return "" }
	for _, path := range []string{"--config", "--config=literal-directory"} {
		options, err := LoadWeb([]string{"--data-dir", path}, empty)
		if err != nil || options.DataDir != path {
			t.Fatal("flag value was treated as a config option", options, err)
		}
	}
	if _, err := LoadWeb([]string{"--config", "missing.json", "--help"}, empty); !errors.Is(err, flag.ErrHelp) {
		t.Fatal("help attempted to read configuration", err)
	}
	if _, err := LoadWeb([]string{"--", "--config", "missing.json"}, empty); err == nil {
		t.Fatal("accepted positional config option")
	}
	path := filepath.Join(t.TempDir(), "selected.json")
	if err := Generate(path); err != nil {
		t.Fatal(err)
	}
	env := func(key string) string {
		if key == "APP_CONFIG" {
			return "missing-environment.json"
		}
		return ""
	}
	if _, err := LoadWeb([]string{"-config", path}, env); err != nil {
		t.Fatal("explicit config did not override environment", err)
	}
}

func TestYAMLStartupConfiguration(t *testing.T) {
	path := filepath.Join(t.TempDir(), DefaultFileName)
	if err := Generate(path); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil || !bytes.Contains(raw, []byte("listen: 127.0.0.1:3000")) || bytes.HasPrefix(raw, []byte("{")) {
		t.Fatal(string(raw), err)
	}
	// Windows keeps no POSIX mode bits; Go only reports a synthetic 0666 there.
	if info, err := os.Stat(path); err != nil {
		t.Fatal(err)
	} else if runtime.GOOS != "windows" && info.Mode().Perm() != 0600 {
		t.Fatal(info)
	}
	if err := Generate(path); err == nil {
		t.Fatal("overwrote YAML configuration")
	}
	options, err := LoadWeb([]string{"--config", path}, func(string) string { return "" })
	if err != nil || options.Listen != "127.0.0.1:3000" || options.Deployment != "development" {
		t.Fatal(options, err)
	}
	if err := os.WriteFile(path, []byte("# startup settings\nlisten: 127.0.0.1:9001\nlog_level: warn\napi_docs: true\nupload_max_size_mb: 2048\nupload_part_size_mb: 16\nupload_allowed_extensions: iso,tar.gz\n"), 0600); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{"APP_CONFIG": path, "APP_LISTEN": "127.0.0.1:9002"}
	options, err = LoadWeb([]string{"--listen", "127.0.0.1:9003"}, func(key string) string { return env[key] })
	if err != nil || options.Listen != "127.0.0.1:9003" || options.Log.Level != "warn" || !options.APIDocs || options.Upload.MaxSizeMB != 2048 || options.Upload.PartSizeMB != 16 || options.Upload.AllowedExtensions != "iso,tar.gz" {
		t.Fatal(options, err)
	}
	for _, invalid := range []string{"", "null", "[]", "listen: null", "listen: 42", "api_docs: yes", "api_docs: 'true'", "data_dir: ''", "lissten: localhost:3000", "listen: localhost:3000\nlisten: localhost:9000", "{}\n---\n{}", "{}\n---", "listen: [localhost:3000]", "listen: &host localhost:3000\nmonitor_listen: *host", "? [listen]\n: localhost:3000", "api_docs: null"} {
		if err := os.WriteFile(path, []byte(invalid), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := LoadWeb([]string{"--config", path}, func(string) string { return "" }); err == nil {
			t.Errorf("accepted YAML %q", invalid)
		}
	}
}

func TestGroupedStartupConfigurationAndProfiles(t *testing.T) {
	dir := t.TempDir()
	platformPath := filepath.Join(dir, "platform.yaml")
	if err := GenerateForProfile(platformPath, "web-platform"); err != nil {
		t.Fatal(err)
	}
	rawPlatform, err := os.ReadFile(platformPath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(rawPlatform, []byte("version: 1")) || !bytes.Contains(rawPlatform, []byte("data_dir: data")) || !bytes.Contains(rawPlatform, []byte("profile: web-platform")) || bytes.Contains(rawPlatform, []byte("standalone:")) {
		t.Fatalf("unexpected platform template:\n%s", string(rawPlatform))
	}
	loadedPlatform, err := LoadWeb([]string{"--config", platformPath}, func(string) string { return "" })
	if err != nil || loadedPlatform.Profile != "web-platform" || loadedPlatform.DataDir != filepath.Join(dir, "data") || loadedPlatform.HasStandaloneUpload || loadedPlatform.ConfigPath != platformPath {
		t.Fatalf("platform load failed: %+v %v", loadedPlatform, err)
	}

	standalonePath := filepath.Join(dir, "standalone.yaml")
	if err := GenerateForProfile(standalonePath, "web-standalone"); err != nil {
		t.Fatal(err)
	}
	loadedStandalone, err := LoadWeb([]string{"--config", standalonePath}, func(string) string { return "" })
	if err != nil || loadedStandalone.Profile != "web-standalone" || loadedStandalone.DataDir != filepath.Join(dir, "data") || !loadedStandalone.HasStandaloneUpload {
		t.Fatalf("standalone load failed: %+v %v", loadedStandalone, err)
	}

	// Verify grouped YAML fields including updates and absent api_docs not clobbering env.
	customPath := filepath.Join(dir, "custom.yaml")
	content := `version: 1
app:
  profile: web-standalone
  data_dir: ./local-data
  deployment: tar
server:
  listen: 127.0.0.1:8088
  shutdown_timeout: 12s
  readiness_timeout: 4s
logging:
  level: warn
  format: text
  file: true
  max_age_days: 14
  max_size_mb: 20
  max_total_mb: 200
monitoring:
  listen: 127.0.0.1:9099
updates:
  repository: org/app
  feed_url: https://updates.example.test/feed.json
  restart: supervisor
standalone:
  upload:
    max_size_mb: 512
    part_size_mb: 16
    allowed_extensions: pdf,png
`
	if err := os.WriteFile(customPath, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{
		"APP_API_DOCS":          "true",
		"APP_UPDATE_REPOSITORY": "env/override",
	}
	opts, err := LoadWeb([]string{"--config", customPath, "--listen", "127.0.0.1:8099"}, func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if opts.Listen != "127.0.0.1:8099" || !opts.APIDocs || opts.DataDir != filepath.Join(dir, "local-data") || opts.Log.Level != "warn" || !opts.Log.File || opts.Log.MaxAgeDays != 14 || opts.MonitorListen != "127.0.0.1:9099" || opts.Updates.Repository != "env/override" || opts.Updates.FeedURL != "https://updates.example.test/feed.json" || opts.Updates.Restart != "supervisor" || opts.Upload.MaxSizeMB != 512 || opts.Upload.PartSizeMB != 16 || opts.Upload.AllowedExtensions != "pdf,png" {
		t.Fatalf("unexpected resolved grouped config: %+v", opts)
	}

	// Round-trip via FromWeb preserves all fields and omits empty monitoring.
	projected := FromWeb(opts)
	if projected.Version != SchemaVersion || projected.Logging == nil || projected.Logging.MaxAgeDays == nil || *projected.Logging.MaxAgeDays != 14 || projected.Standalone == nil || projected.Standalone.Upload == nil || *projected.Standalone.Upload.MaxSizeMB != 512 || projected.Updates == nil || projected.Updates.Restart != "supervisor" || projected.Monitoring == nil || projected.Monitoring.Listen != "127.0.0.1:9099" {
		t.Fatalf("FromWeb dropped fields: %+v", projected)
	}
	if emptyMon := FromWeb(loadedPlatform); emptyMon.Monitoring != nil {
		t.Fatalf("expected nil Monitoring when MonitorListen is empty, got %+v", emptyMon.Monitoring)
	}

	// Reject mixed flat/grouped, bad version, unknown nested keys, bad restart mode.
	for _, invalid := range []string{
		"version: 2\nserver:\n  listen: 127.0.0.1:3000\n",
		"version: 1\nlisten: 127.0.0.1:3000\n",
		"server:\n  unknown_key: true\n",
		"standalone:\n  unknown_section: {}\n",
		"updates:\n  restart: invalid\n",
		"app:\n  data_dir: ''\n",
	} {
		if err := os.WriteFile(customPath, []byte(invalid), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := LoadWeb([]string{"--config", customPath}, func(string) string { return "" }); err == nil {
			t.Errorf("accepted invalid grouped YAML:\n%s", invalid)
		}
	}
}

func TestModuleConfigSections(t *testing.T) {
	t.Cleanup(resetSectionsForTest)
	type sampleCfg struct {
		Workers int    `yaml:"workers"`
		Mode    string `yaml:"mode"`
	}
	if err := RegisterSection(SectionSpec{Namespace: "INVALID"}); err == nil {
		t.Fatal("accepted invalid namespace")
	}
	if err := RegisterSection(SectionSpec{
		Namespace:   "sample_mod",
		Description: "Sample module worker tuning",
		Validate: func(raw []byte) error {
			var cfg sampleCfg
			_, err := DecodeModule(map[string][]byte{"sample_mod": raw}, "sample_mod", &cfg)
			if err != nil {
				return err
			}
			if cfg.Workers < 1 {
				return errors.New("workers must be >= 1")
			}
			return nil
		},
	}); err != nil {
		t.Fatal(err)
	}
	if err := RegisterSection(SectionSpec{Namespace: "sample_mod"}); err == nil {
		t.Fatal("accepted duplicate section registration")
	}

	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(path, []byte("version: 1\nmodules:\n  sample_mod:\n    workers: 4\n    mode: fast\n"), 0600); err != nil {
		t.Fatal(err)
	}
	opts, err := LoadWeb([]string{"--config", path}, func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	var decoded sampleCfg
	ok, err := DecodeModule(opts.Modules, "sample_mod", &decoded)
	if err != nil || !ok || decoded.Workers != 4 || decoded.Mode != "fast" {
		t.Fatalf("module decode failed: ok=%v cfg=%+v err=%v", ok, decoded, err)
	}

	// Unregistered module fails closed.
	if err := os.WriteFile(path, []byte("version: 1\nmodules:\n  unregistered: {}\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadWeb([]string{"--config", path}, func(string) string { return "" }); err == nil {
		t.Fatal("accepted unregistered module section")
	}

	// Module validator failure rejects startup.
	if err := os.WriteFile(path, []byte("version: 1\nmodules:\n  sample_mod:\n    workers: 0\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadWeb([]string{"--config", path}, func(string) string { return "" }); err == nil {
		t.Fatal("accepted invalid module config")
	}
}

func TestLoadDesktopConfiguration(t *testing.T) {
	t.Cleanup(resetSectionsForTest)
	if err := RegisterSection(SectionSpec{Namespace: "local_sync"}); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	// Absent file falls back to defaults and env.
	defaults, err := LoadDesktop(dir, func(k string) string {
		if k == "APP_LOG_LEVEL" {
			return "debug"
		}
		return ""
	})
	if err != nil || defaults.Log.Level != "debug" || defaults.ConfigPath != "" {
		t.Fatalf("desktop defaults failed: %+v %v", defaults, err)
	}

	cfgPath := filepath.Join(dir, DefaultFileName)
	content := `version: 1
logging:
  level: warn
  max_age_days: 7
standalone:
  upload:
    max_size_mb: 256
    part_size_mb: 12
updates:
  repository: org/desktop-app
modules:
  local_sync:
    interval: 30s
`
	if err := os.WriteFile(cfgPath, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
	loaded, err := LoadDesktop(dir, func(k string) string {
		if k == "APP_LOG_LEVEL" {
			return "error"
		}
		return ""
	})
	if err != nil {
		t.Fatal(err)
	}
	if loaded.ConfigPath != cfgPath || loaded.Log.Level != "error" || loaded.Log.MaxAgeDays != 7 || loaded.Upload.MaxSizeMB != 256 || loaded.Upload.PartSizeMB != 12 || loaded.Updates.Repository != "org/desktop-app" {
		t.Fatalf("unexpected desktop config: %+v", loaded)
	}
	var mod struct {
		Interval string `yaml:"interval"`
	}
	ok, err := DecodeModule(loaded.Modules, "local_sync", &mod)
	if err != nil || !ok || mod.Interval != "30s" {
		t.Fatalf("desktop module decode failed: ok=%v mod=%+v err=%v", ok, mod, err)
	}

	// Generated desktop template round-trips through LoadDesktop.
	desktopDir := t.TempDir()
	desktopCfgPath := filepath.Join(desktopDir, DefaultFileName)
	if err := GenerateForProfile(desktopCfgPath, "desktop"); err != nil {
		t.Fatal(err)
	}
	desktopLoaded, err := LoadDesktop(desktopDir, nil)
	if err != nil || desktopLoaded.ConfigPath != desktopCfgPath || desktopLoaded.Log.Level != "info" || desktopLoaded.Upload.MaxSizeMB != 100 {
		t.Fatalf("desktop generated template failed to load: %+v %v", desktopLoaded, err)
	}

	// Reject web-only sections in desktop config.
	for _, invalid := range []string{
		"version: 1\nserver:\n  listen: 127.0.0.1:3000\n",
		"version: 1\napp:\n  profile: web-standalone\n",
		"listen: 127.0.0.1:3000\n",
	} {
		if err := os.WriteFile(cfgPath, []byte(invalid), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := LoadDesktop(dir, nil); err == nil {
			t.Errorf("desktop accepted invalid config:\n%s", invalid)
		}
	}
}

func TestWebConfigAutoDiscoveryAndDefaultGenerate(t *testing.T) {
	dir := t.TempDir()
	if resolved, err := filepath.EvalSymlinks(dir); err == nil {
		dir = resolved
	}
	cfgPath := filepath.Join(dir, DefaultFileName)
	if err := Generate(cfgPath); err != nil {
		t.Fatal(err)
	}
	// Default unprofiled generate must stay runnable on the default web-platform profile.
	raw, err := os.ReadFile(cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("standalone:")) {
		t.Fatalf("unprofiled template should omit standalone upload section:\n%s", string(raw))
	}

	prev, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(dir); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chdir(prev) })

	if err := os.WriteFile(cfgPath, []byte("version: 1\nserver:\n  listen: 127.0.0.1:4321\nupdates:\n  trust_file: ./trust.json\n"), 0600); err != nil {
		t.Fatal(err)
	}
	wantTrust := filepath.Join(dir, "trust.json")
	autoLoaded, err := LoadWeb(nil, func(string) string { return "" })
	if err != nil {
		t.Fatalf("auto-discovery failed: %v", err)
	}
	if autoLoaded.ConfigSource != "auto" || autoLoaded.Listen != "127.0.0.1:4321" || autoLoaded.Updates.TrustFile != wantTrust || autoLoaded.HasStandaloneUpload {
		t.Fatalf("unexpected auto-discovered config: %+v (want trust %q)", autoLoaded, wantTrust)
	}
	// CLI flags still override auto-discovered config values.
	flagOverride, err := LoadWeb([]string{"--listen", "127.0.0.1:5432"}, func(string) string { return "" })
	if err != nil || flagOverride.Listen != "127.0.0.1:5432" || flagOverride.ConfigSource != "auto" {
		t.Fatalf("flag override over auto-discovered config failed: %+v %v", flagOverride, err)
	}

	// Relative paths inside an external --config file resolve against that file's directory, not CWD.
	extDir := t.TempDir()
	extCfg := filepath.Join(extDir, "config.yaml")
	if err := os.WriteFile(extCfg, []byte("version: 1\napp:\n  data_dir: ./ext-data\nupdates:\n  trust_file: ./keys.json\n"), 0600); err != nil {
		t.Fatal(err)
	}
	extLoaded, err := LoadWeb([]string{"--config", extCfg}, func(string) string { return "" })
	if err != nil || extLoaded.ConfigSource != "flag" || extLoaded.DataDir != filepath.Join(extDir, "ext-data") || extLoaded.Updates.TrustFile != filepath.Join(extDir, "keys.json") {
		t.Fatalf("external config relative path resolution failed: %+v %v", extLoaded, err)
	}

	updatesOnly, err := LoadUpdatesFile(cfgPath, func(string) string { return "" })
	if err != nil || updatesOnly.TrustFile != wantTrust {
		t.Fatalf("LoadUpdatesFile failed: %+v %v", updatesOnly, err)
	}
	envOverride, err := LoadUpdatesFile(cfgPath, func(k string) string {
		if k == "APP_UPDATE_TRUST_FILE" {
			return "/etc/unicore/trust.json"
		}
		return ""
	})
	if err != nil || envOverride.TrustFile != "/etc/unicore/trust.json" {
		t.Fatalf("LoadUpdatesFile env override failed: %+v %v", envOverride, err)
	}
}

func TestRegisteredModuleExamplesInGeneratedYAML(t *testing.T) {
	resetSectionsForTest()
	t.Cleanup(resetSectionsForTest)

	type sampleCfg struct {
		Enabled bool   `yaml:"enabled"`
		Timeout string `yaml:"timeout"`
	}
	validateSample := func(raw []byte) error {
		var cfg sampleCfg
		ok, err := DecodeModule(map[string][]byte{"sample": raw}, "sample", &cfg)
		if err != nil || !ok {
			return errors.New("invalid sample config")
		}
		if cfg.Timeout == "" {
			return errors.New("timeout is required")
		}
		return nil
	}

	// Invalid example is rejected immediately at registration time.
	if err := RegisterSection(SectionSpec{
		Namespace: "sample",
		Validate:  validateSample,
		Example:   map[string]any{"enabled": true, "timeout": ""},
	}); err == nil {
		t.Fatal("expected RegisterSection to reject invalid Example")
	}

	// Valid example + placeholder-only module coexist cleanly.
	if err := RegisterSection(SectionSpec{
		Namespace:   "sample",
		Description: "Sample module settings",
		Validate:    validateSample,
		Example:     map[string]any{"enabled": true, "timeout": "30s"},
		Comments:    map[string]string{"timeout": "request deadline"},
	}); err != nil {
		t.Fatal(err)
	}
	if err := RegisterSection(SectionSpec{
		Namespace:   "bare",
		Description: "Bare module",
	}); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(t.TempDir(), DefaultFileName)
	if err := GenerateForProfile(path, "web-platform"); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	text := string(raw)
	if !bytes.Contains(raw, []byte("modules:\n")) || !bytes.Contains(raw, []byte("  # bare: {} # Bare module\n")) || !bytes.Contains(raw, []byte("  sample: # Sample module settings\n")) || !bytes.Contains(raw, []byte("    timeout: 30s # request deadline\n")) {
		t.Fatalf("unexpected generated module YAML:\n%s", text)
	}
	loaded, err := LoadWeb([]string{"--config", path}, func(string) string { return "" })
	if err != nil {
		t.Fatalf("generated YAML with module example failed to load: %v\n%s", err, text)
	}
	var decoded sampleCfg
	ok, err := DecodeModule(loaded.Modules, "sample", &decoded)
	if err != nil || !ok || !decoded.Enabled || decoded.Timeout != "30s" {
		t.Fatalf("DecodeModule round-trip failed: ok=%v decoded=%+v err=%v", ok, decoded, err)
	}
}
