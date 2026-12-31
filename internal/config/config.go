// Author: yunnuo <ymz@ebox.vip>
// Description: Typed defaults, environment and flag precedence; secret values remain in composition roots.
package config

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/yunnuo/unicore/internal/buildinfo"
)

type Lookup func(string) string

// Log carries boot-time logging knobs; retention for the platform profile is
// overridden at runtime through the logging.retention_days setting.
type Log struct {
	Level, Format string
	File          bool
	MaxAgeDays    int
	MaxSizeMB     int
	MaxTotalMB    int
}

func Logging(lookup Lookup) (Log, error) {
	options := Log{Level: value(lookup, "APP_LOG_LEVEL", "info"), Format: value(lookup, "APP_LOG_FORMAT", "json")}
	file, err := fileFlag(lookup("APP_LOG_FILE"), false)
	if err != nil {
		return Log{}, err
	}
	options.File = file
	if options.MaxAgeDays, err = intValue(lookup("APP_LOG_MAX_AGE_DAYS"), 0); err != nil {
		return Log{}, err
	}
	if options.MaxSizeMB, err = intValue(lookup("APP_LOG_MAX_SIZE_MB"), 10); err != nil {
		return Log{}, err
	}
	if options.MaxTotalMB, err = intValue(lookup("APP_LOG_MAX_TOTAL_MB"), 500); err != nil {
		return Log{}, err
	}
	return options, options.Validate()
}

func fileFlag(raw string, fallback bool) (bool, error) {
	if raw == "" {
		return fallback, nil
	}
	parsed, err := strconv.ParseBool(raw)
	if err != nil {
		return fallback, fmt.Errorf("log file must be true/false")
	}
	return parsed, nil
}

// intValue parses an optional integer option; range checks live in Log.Validate.
func intValue(raw string, fallback int) (int, error) {
	if raw == "" {
		return fallback, nil
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil {
		return fallback, fmt.Errorf("log size and retention options must be integers")
	}
	return parsed, nil
}
func (options Log) Validate() error {
	if options.Level != "debug" && options.Level != "info" && options.Level != "warn" && options.Level != "error" {
		return fmt.Errorf("log level must be debug/info/warn/error")
	}
	if options.Format != "json" && options.Format != "text" {
		return fmt.Errorf("log format must be json/text")
	}
	if options.MaxAgeDays < 0 || options.MaxAgeDays > 36500 {
		return fmt.Errorf("log max age days must be between 0 and 36500")
	}
	if options.MaxSizeMB < 1 || options.MaxSizeMB > 512 {
		return fmt.Errorf("log max size MB must be between 1 and 512")
	}
	if options.MaxTotalMB < 0 || options.MaxTotalMB > 1048576 {
		return fmt.Errorf("log max total MB must be between 0 and 1048576")
	}
	if options.MaxTotalMB != 0 && options.MaxTotalMB < options.MaxSizeMB {
		return fmt.Errorf("log total size must be zero (unlimited) or at least the single-file size")
	}
	return nil
}

type Upload struct {
	MaxSizeMB         int
	PartSizeMB        int
	AllowedExtensions string
}

var uploadExtensionPattern = regexp.MustCompile(`^\.?[a-zA-Z0-9]+(?:[._-][a-zA-Z0-9]+)*$`)

// UploadConfig parses local upload policy overrides from environment or config lookup.
func UploadConfig(lookup Lookup) (Upload, error) {
	options := Upload{AllowedExtensions: strings.TrimSpace(lookup("APP_UPLOAD_ALLOWED_EXTENSIONS"))}
	var err error
	if options.MaxSizeMB, err = intValue(lookup("APP_UPLOAD_MAX_SIZE_MB"), 100); err != nil {
		return Upload{}, fmt.Errorf("upload max size MB must be an integer")
	}
	if options.PartSizeMB, err = intValue(lookup("APP_UPLOAD_PART_SIZE_MB"), 8); err != nil {
		return Upload{}, fmt.Errorf("upload part size MB must be an integer")
	}
	return options, options.Validate()
}

func (options Upload) Validate() error {
	if options.MaxSizeMB < 1 || options.MaxSizeMB > 65536 {
		return fmt.Errorf("upload max size MB must be between 1 and 65536")
	}
	if options.PartSizeMB < 5 || options.PartSizeMB > 64 {
		return fmt.Errorf("upload part size MB must be between 5 and 64")
	}
	if len(options.AllowedExtensions) > 16000 {
		return fmt.Errorf("upload allowed extensions exceed 16000 characters")
	}
	count := 0
	for _, entry := range strings.FieldsFunc(options.AllowedExtensions, func(r rune) bool { return r == '\n' || r == '\r' || r == ',' }) {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		count++
		if count > 200 || len(entry) > 40 || !uploadExtensionPattern.MatchString(entry) {
			return fmt.Errorf("invalid upload extension %q", entry)
		}
	}
	return nil
}

// Updates carries optional non-secret updater runtime overrides.
type Updates struct {
	Repository string
	FeedURL    string
	TrustFile  string
	CAFile     string
	InstallDir string
	Restart    string
}

// UpdatesConfig parses optional updater overrides from environment or config lookup.
func UpdatesConfig(lookup Lookup) (Updates, error) {
	options := Updates{
		Repository: strings.TrimSpace(lookup("APP_UPDATE_REPOSITORY")),
		FeedURL:    strings.TrimSpace(lookup("APP_UPDATE_FEED_URL")),
		TrustFile:  strings.TrimSpace(lookup("APP_UPDATE_TRUST_FILE")),
		CAFile:     strings.TrimSpace(lookup("APP_UPDATE_CA_FILE")),
		InstallDir: strings.TrimSpace(lookup("APP_UPDATE_INSTALL_DIR")),
		Restart:    strings.TrimSpace(lookup("APP_UPDATE_RESTART")),
	}
	return options, options.Validate()
}

func (options Updates) Validate() error {
	if options.Restart != "" && options.Restart != "self" && options.Restart != "supervisor" {
		return fmt.Errorf("update restart mode must be self or supervisor")
	}
	return nil
}

// IsZero reports whether all updater overrides are empty.
func (options Updates) IsZero() bool {
	return options.Repository == "" && options.FeedURL == "" && options.TrustFile == "" && options.CAFile == "" && options.InstallDir == "" && options.Restart == ""
}

type Web struct {
	Listen, Profile, DataDir, Deployment, MonitorListen string
	Log                                                 Log
	Upload                                              Upload
	Updates                                             Updates
	ShutdownTimeout, ReadinessTimeout                   time.Duration
	APIDocs                                             bool
	Modules                                             map[string][]byte
	ConfigPath                                          string
	ConfigSource                                        string
	HasStandaloneUpload                                 bool
}

// Desktop holds boot-time options for the Standalone GUI carrier.
type Desktop struct {
	Log        Log
	Upload     Upload
	Updates    Updates
	Modules    map[string][]byte
	ConfigPath string
}

// ManagedStartupEnvKeys returns the canonical list of APP_* environment keys
// managed by startup configuration (kept out of service secret --env-file).
func ManagedStartupEnvKeys() []string {
	return []string{
		"APP_CONFIG",
		"APP_LISTEN",
		"APP_DATA_DIR",
		"APP_PROFILE",
		"APP_DEPLOYMENT_KIND",
		"APP_LOG_LEVEL",
		"APP_LOG_FORMAT",
		"APP_LOG_FILE",
		"APP_LOG_MAX_AGE_DAYS",
		"APP_LOG_MAX_SIZE_MB",
		"APP_LOG_MAX_TOTAL_MB",
		"APP_UPLOAD_MAX_SIZE_MB",
		"APP_UPLOAD_PART_SIZE_MB",
		"APP_UPLOAD_ALLOWED_EXTENSIONS",
		"APP_MONITOR_LISTEN",
		"APP_SHUTDOWN_TIMEOUT",
		"APP_READINESS_TIMEOUT",
		"APP_API_DOCS",
		"APP_UPDATE_REPOSITORY",
		"APP_UPDATE_FEED_URL",
		"APP_UPDATE_TRUST_FILE",
		"APP_UPDATE_CA_FILE",
		"APP_UPDATE_INSTALL_DIR",
		"APP_UPDATE_RESTART",
	}
}

// LoadDesktop loads optional <dataDir>/config.yaml for the Standalone GUI carrier,
// giving APP_* environment variables higher priority than file values.
func LoadDesktop(dataDir string, lookup Lookup) (Desktop, error) {
	if lookup == nil {
		lookup = func(string) string { return "" }
	}
	effective := lookup
	var modules map[string][]byte
	var configPath string
	if dataDir != "" {
		candidate := filepath.Join(dataDir, DefaultFileName)
		if _, err := os.Stat(candidate); err == nil {
			var loadErr error
			effective, modules, loadErr = desktopFileLookup(candidate, lookup)
			if loadErr != nil {
				return Desktop{}, loadErr
			}
			configPath = candidate
		} else if !errors.Is(err, os.ErrNotExist) {
			return Desktop{}, fmt.Errorf("stat desktop configuration: %w", err)
		}
	}
	logOptions, err := Logging(effective)
	if err != nil {
		return Desktop{}, err
	}
	uploadOptions, err := UploadConfig(effective)
	if err != nil {
		return Desktop{}, err
	}
	updateOptions, err := UpdatesConfig(effective)
	if err != nil {
		return Desktop{}, err
	}
	return Desktop{
		Log:        logOptions,
		Upload:     uploadOptions,
		Updates:    updateOptions,
		Modules:    modules,
		ConfigPath: configPath,
	}, nil
}

// LoadUpdatesFile reads only the updates section from a startup YAML/JSON file,
// giving APP_UPDATE_* environment variables higher priority than file values.
func LoadUpdatesFile(path string, lookup Lookup) (Updates, error) {
	if lookup == nil {
		lookup = func(string) string { return "" }
	}
	if strings.TrimSpace(path) == "" {
		return UpdatesConfig(lookup)
	}
	effective, _, _, err := webFileLookup(path, lookup)
	if err != nil {
		return Updates{}, err
	}
	return UpdatesConfig(effective)
}

func discoverWebConfig() string {
	candidates := []string{}
	if cwd, err := os.Getwd(); err == nil && cwd != "" {
		candidates = append(candidates, filepath.Join(cwd, DefaultFileName))
	}
	if exe, err := os.Executable(); err == nil && exe != "" {
		exeDir := filepath.Dir(exe)
		if resolved, err := filepath.EvalSymlinks(exe); err == nil {
			exeDir = filepath.Dir(resolved)
		}
		candidate := filepath.Join(exeDir, DefaultFileName)
		if len(candidates) == 0 || filepath.Clean(candidate) != filepath.Clean(candidates[0]) {
			candidates = append(candidates, candidate)
		}
	}
	for _, candidate := range candidates {
		info, err := os.Stat(candidate)
		if err == nil && !info.IsDir() {
			return candidate
		}
	}
	return ""
}

type webFlags struct {
	Web
	configPath, shutdown, ready, docs                string
	logFile, logAge, logSize, logTotal               string
	uploadMaxSize, uploadPartSize, uploadAllowedExts string
	hasConfigFlag, hasUploadFlag                     bool
}

func LoadWeb(args []string, lookup Lookup) (Web, error) {
	if lookup == nil {
		lookup = func(string) string { return "" }
	}
	parsed, err := parseWeb(args, lookup)
	if err != nil {
		return Web{}, err
	}
	configSource := "default"
	switch {
	case parsed.hasConfigFlag:
		configSource = "flag"
	case parsed.configPath != "":
		configSource = "env"
	default:
		if discovered := discoverWebConfig(); discovered != "" {
			parsed.configPath = discovered
			configSource = "auto"
		}
	}
	resolvedConfigPath := parsed.configPath
	var modules map[string][]byte
	var fileHasUpload bool
	effectiveLookup := lookup
	if resolvedConfigPath != "" {
		effectiveLookup, modules, fileHasUpload, err = webFileLookup(resolvedConfigPath, lookup)
		if err != nil {
			return Web{}, err
		}
		parsed, err = parseWeb(args, effectiveLookup)
		if err != nil {
			return Web{}, err
		}
	}
	options, err := parsed.validate(effectiveLookup)
	if err != nil {
		return Web{}, err
	}
	options.ConfigPath = resolvedConfigPath
	options.ConfigSource = configSource
	options.Modules = modules
	options.HasStandaloneUpload = parsed.hasUploadFlag ||
		fileHasUpload ||
		lookup("APP_UPLOAD_MAX_SIZE_MB") != "" ||
		lookup("APP_UPLOAD_PART_SIZE_MB") != "" ||
		lookup("APP_UPLOAD_ALLOWED_EXTENSIONS") != ""
	return options, nil
}

func parseWeb(args []string, lookup Lookup) (webFlags, error) {
	parsed := webFlags{}
	options := &parsed.Web
	flags := flag.NewFlagSet("server", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	flags.StringVar(&parsed.configPath, "config", lookup("APP_CONFIG"), "optional startup YAML/JSON configuration")
	flags.StringVar(&options.Listen, "listen", value(lookup, "APP_LISTEN", "127.0.0.1:3000"), "HTTP listen address")
	flags.StringVar(&options.Profile, "profile", lookup("APP_PROFILE"), "initial profile; persisted after install")
	flags.StringVar(&options.DataDir, "data-dir", value(lookup, "APP_DATA_DIR", "data"), "private data directory")
	flags.StringVar(&options.Deployment, "deployment", value(lookup, "APP_DEPLOYMENT_KIND", "development"), "development/tar/docker")
	flags.StringVar(&options.Log.Level, "log-level", value(lookup, "APP_LOG_LEVEL", "info"), "debug/info/warn/error")
	flags.StringVar(&options.Log.Format, "log-format", value(lookup, "APP_LOG_FORMAT", "json"), "json/text")
	flags.StringVar(&parsed.logFile, "log-file", lookup("APP_LOG_FILE"), "true/false: also write logs under <data-dir>/logs")
	flags.StringVar(&parsed.logAge, "log-max-age-days", lookup("APP_LOG_MAX_AGE_DAYS"), "rotated log retention in days; 0 keeps them forever")
	flags.StringVar(&parsed.logSize, "log-max-size-mb", lookup("APP_LOG_MAX_SIZE_MB"), "single log file rotation threshold in MB")
	flags.StringVar(&parsed.logTotal, "log-max-total-mb", lookup("APP_LOG_MAX_TOTAL_MB"), "total rotated log cap in MB; 0 disables the cap")
	flags.StringVar(&parsed.uploadMaxSize, "upload-max-size-mb", lookup("APP_UPLOAD_MAX_SIZE_MB"), "standalone single-file upload limit in MiB (1-65536)")
	flags.StringVar(&parsed.uploadPartSize, "upload-part-size-mb", lookup("APP_UPLOAD_PART_SIZE_MB"), "standalone multipart chunk size in MiB (5-64)")
	flags.StringVar(&parsed.uploadAllowedExts, "upload-allowed-extensions", lookup("APP_UPLOAD_ALLOWED_EXTENSIONS"), "standalone comma-separated allowed upload extensions")
	flags.StringVar(&options.MonitorListen, "monitor-listen", lookup("APP_MONITOR_LISTEN"), "optional literal loopback monitoring listener")
	flags.StringVar(&parsed.shutdown, "shutdown-timeout", value(lookup, "APP_SHUTDOWN_TIMEOUT", "5s"), "request drain deadline")
	flags.StringVar(&parsed.ready, "readiness-timeout", value(lookup, "APP_READINESS_TIMEOUT", "2s"), "dependency probe deadline")
	flags.StringVar(&parsed.docs, "api-docs", value(lookup, "APP_API_DOCS", "false"), "true/false: publish offline contract reference")
	if err := flags.Parse(args); err != nil {
		return parsed, fmt.Errorf("invalid server arguments: %w", err)
	}
	if flags.NArg() != 0 {
		return parsed, fmt.Errorf("unexpected positional server argument")
	}
	var emptyConfig bool
	flags.Visit(func(option *flag.Flag) {
		if option.Name == "config" {
			parsed.hasConfigFlag = true
			if parsed.configPath == "" {
				emptyConfig = true
			}
		}
		if option.Name == "upload-max-size-mb" || option.Name == "upload-part-size-mb" || option.Name == "upload-allowed-extensions" {
			parsed.hasUploadFlag = true
		}
	})
	if emptyConfig {
		return parsed, fmt.Errorf("--config requires a path")
	}
	return parsed, nil
}

func (parsed webFlags) validate(lookup Lookup) (Web, error) {
	options := parsed.Web
	file, err := fileFlag(parsed.logFile, false)
	if err != nil {
		return options, err
	}
	options.Log.File = file
	if options.Log.MaxAgeDays, err = intValue(parsed.logAge, 0); err != nil {
		return options, err
	}
	if options.Log.MaxSizeMB, err = intValue(parsed.logSize, 10); err != nil {
		return options, err
	}
	if options.Log.MaxTotalMB, err = intValue(parsed.logTotal, 500); err != nil {
		return options, err
	}
	if err = options.Log.Validate(); err != nil {
		return options, err
	}
	if options.Upload.MaxSizeMB, err = intValue(parsed.uploadMaxSize, 100); err != nil {
		return options, fmt.Errorf("upload max size MB must be an integer")
	}
	if options.Upload.PartSizeMB, err = intValue(parsed.uploadPartSize, 8); err != nil {
		return options, fmt.Errorf("upload part size MB must be an integer")
	}
	options.Upload.AllowedExtensions = strings.TrimSpace(parsed.uploadAllowedExts)
	if err = options.Upload.Validate(); err != nil {
		return options, err
	}
	if options.Updates, err = UpdatesConfig(lookup); err != nil {
		return options, err
	}
	if options.Profile != "" {
		if (options.Profile != "web-platform" && options.Profile != "web-standalone") || !slices.Contains(buildinfo.ApplicationProfiles, options.Profile) {
			return options, fmt.Errorf("invalid or disabled Web profile %q", options.Profile)
		}
	} else if !slices.Contains(buildinfo.ApplicationProfiles, "web-platform") && !slices.Contains(buildinfo.ApplicationProfiles, "web-standalone") {
		return options, fmt.Errorf("no Web profile enabled in product.identity.json")
	}
	if options.Deployment != "development" && options.Deployment != "tar" && options.Deployment != "docker" {
		return options, fmt.Errorf("invalid deployment kind")
	}
	if _, _, err := net.SplitHostPort(options.Listen); err != nil {
		return options, fmt.Errorf("invalid HTTP listen address")
	}
	if options.DataDir == "" {
		return options, fmt.Errorf("data directory is required")
	}
	if options.ShutdownTimeout, err = time.ParseDuration(parsed.shutdown); err != nil || options.ShutdownTimeout < 100*time.Millisecond || options.ShutdownTimeout > 2*time.Minute {
		return options, fmt.Errorf("shutdown timeout must be between 100ms and 2m")
	}
	if options.ReadinessTimeout, err = time.ParseDuration(parsed.ready); err != nil || options.ReadinessTimeout < 100*time.Millisecond || options.ReadinessTimeout > 10*time.Second {
		return options, fmt.Errorf("readiness timeout must be between 100ms and 10s")
	}
	if options.APIDocs, err = strconv.ParseBool(parsed.docs); err != nil {
		return options, fmt.Errorf("api-docs must be true/false")
	}
	if options.MonitorListen != "" {
		host, port, err := net.SplitHostPort(options.MonitorListen)
		if err != nil {
			return options, fmt.Errorf("invalid monitoring listen address")
		}
		ip := net.ParseIP(host)
		number, e := strconv.Atoi(port)
		if ip == nil || !ip.IsLoopback() || e != nil || number < 0 || number > 65535 {
			return options, fmt.Errorf("monitoring listener must use a literal loopback IP and valid port")
		}
	}
	return options, nil
}

func value(lookup Lookup, key, fallback string) string {
	if found := lookup(key); found != "" {
		return found
	}
	return fallback
}

const WebUsage = `Web server
Priority: flags > APP_* environment > explicit YAML/JSON file > defaults.
  --config PATH               APP_CONFIG (optional startup YAML/JSON file)
  --listen ADDRESS            APP_LISTEN (127.0.0.1:3000)
  --profile PROFILE           APP_PROFILE (installation choice)
  --data-dir PATH             APP_DATA_DIR (data)
  --deployment KIND           APP_DEPLOYMENT_KIND (development/tar/docker)
  --log-level LEVEL           APP_LOG_LEVEL (info)
  --log-format FORMAT         APP_LOG_FORMAT (json/text)
  --log-file=true|false       APP_LOG_FILE (false; desktop always writes files)
  --log-max-age-days DAYS     APP_LOG_MAX_AGE_DAYS (0 = keep rotated logs forever)
  --log-max-size-mb MB        APP_LOG_MAX_SIZE_MB (10)
  --log-max-total-mb MB          APP_LOG_MAX_TOTAL_MB (500; 0 = unlimited)
  --upload-max-size-mb MiB       APP_UPLOAD_MAX_SIZE_MB (100; standalone local limit)
  --upload-part-size-mb MiB      APP_UPLOAD_PART_SIZE_MB (8; standalone chunk size)
  --upload-allowed-extensions    APP_UPLOAD_ALLOWED_EXTENSIONS (empty = unrestricted)
  --shutdown-timeout DURATION    APP_SHUTDOWN_TIMEOUT (5s)
  --readiness-timeout DURATION APP_READINESS_TIMEOUT (2s)
  --api-docs=true|false       APP_API_DOCS (false)
  --monitor-listen ADDRESS    APP_MONITOR_LISTEN (off; literal loopback only)
`
