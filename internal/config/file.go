// Author: yunnuo <ymz@ebox.vip>
// Description: Explicit grouped YAML/JSON startup configuration (with flat v0 compatibility); environment and flags remain higher priority.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"go.yaml.in/yaml/v3"
)

const (
	DefaultFileName = "config.yaml"
	SchemaVersion   = 1
)

// File represents the grouped v1 startup configuration schema.
// Installation records, database credentials, and secrets stay in the data directory.
type File struct {
	Version    int             `json:"version,omitempty" yaml:"version,omitempty"`
	App        *AppFile        `json:"app,omitempty" yaml:"app,omitempty"`
	Server     *ServerFile     `json:"server,omitempty" yaml:"server,omitempty"`
	Logging    *LoggingFile    `json:"logging,omitempty" yaml:"logging,omitempty"`
	Monitoring *MonitoringFile `json:"monitoring,omitempty" yaml:"monitoring,omitempty"`
	Updates    *UpdatesFile    `json:"updates,omitempty" yaml:"updates,omitempty"`
	Standalone *StandaloneFile `json:"standalone,omitempty" yaml:"standalone,omitempty"`
	Modules    map[string]any  `json:"modules,omitempty" yaml:"modules,omitempty"`
}

type AppFile struct {
	Profile    string `json:"profile,omitempty" yaml:"profile,omitempty"`
	DataDir    string `json:"data_dir,omitempty" yaml:"data_dir,omitempty"`
	Deployment string `json:"deployment,omitempty" yaml:"deployment,omitempty"`
}

type ServerFile struct {
	Listen           string `json:"listen,omitempty" yaml:"listen,omitempty"`
	ShutdownTimeout  string `json:"shutdown_timeout,omitempty" yaml:"shutdown_timeout,omitempty"`
	ReadinessTimeout string `json:"readiness_timeout,omitempty" yaml:"readiness_timeout,omitempty"`
	APIDocs          *bool  `json:"api_docs,omitempty" yaml:"api_docs,omitempty"`
}

type LoggingFile struct {
	Level      string `json:"level,omitempty" yaml:"level,omitempty"`
	Format     string `json:"format,omitempty" yaml:"format,omitempty"`
	File       *bool  `json:"file,omitempty" yaml:"file,omitempty"`
	MaxAgeDays *int   `json:"max_age_days,omitempty" yaml:"max_age_days,omitempty"`
	MaxSizeMB  *int   `json:"max_size_mb,omitempty" yaml:"max_size_mb,omitempty"`
	MaxTotalMB *int   `json:"max_total_mb,omitempty" yaml:"max_total_mb,omitempty"`
}

type MonitoringFile struct {
	Listen string `json:"listen,omitempty" yaml:"listen,omitempty"`
}

type UpdatesFile struct {
	Repository string `json:"repository,omitempty" yaml:"repository,omitempty"`
	FeedURL    string `json:"feed_url,omitempty" yaml:"feed_url,omitempty"`
	TrustFile  string `json:"trust_file,omitempty" yaml:"trust_file,omitempty"`
	CAFile     string `json:"ca_file,omitempty" yaml:"ca_file,omitempty"`
	InstallDir string `json:"install_dir,omitempty" yaml:"install_dir,omitempty"`
	Restart    string `json:"restart,omitempty" yaml:"restart,omitempty"`
}

type StandaloneFile struct {
	Upload *UploadFile `json:"upload,omitempty" yaml:"upload,omitempty"`
}

type UploadFile struct {
	MaxSizeMB         *int    `json:"max_size_mb,omitempty" yaml:"max_size_mb,omitempty"`
	PartSizeMB        *int    `json:"part_size_mb,omitempty" yaml:"part_size_mb,omitempty"`
	AllowedExtensions *string `json:"allowed_extensions,omitempty" yaml:"allowed_extensions,omitempty"`
}

// FromWeb projects a resolved Web configuration into the grouped File schema
// without dropping logging, standalone upload, updater, or module fields.
func FromWeb(w Web) File {
	apiDocs := w.APIDocs
	logFile := w.Log.File
	logAge := w.Log.MaxAgeDays
	logSize := w.Log.MaxSizeMB
	logTotal := w.Log.MaxTotalMB
	file := File{
		Version: SchemaVersion,
		App: &AppFile{
			Profile:    w.Profile,
			DataDir:    w.DataDir,
			Deployment: w.Deployment,
		},
		Server: &ServerFile{
			Listen:           w.Listen,
			ShutdownTimeout:  w.ShutdownTimeout.String(),
			ReadinessTimeout: w.ReadinessTimeout.String(),
			APIDocs:          &apiDocs,
		},
		Logging: &LoggingFile{
			Level:      w.Log.Level,
			Format:     w.Log.Format,
			File:       &logFile,
			MaxAgeDays: &logAge,
			MaxSizeMB:  &logSize,
			MaxTotalMB: &logTotal,
		},
	}
	if w.MonitorListen != "" {
		file.Monitoring = &MonitoringFile{Listen: w.MonitorListen}
	}
	if !w.Updates.IsZero() {
		file.Updates = &UpdatesFile{
			Repository: w.Updates.Repository,
			FeedURL:    w.Updates.FeedURL,
			TrustFile:  w.Updates.TrustFile,
			CAFile:     w.Updates.CAFile,
			InstallDir: w.Updates.InstallDir,
			Restart:    w.Updates.Restart,
		}
	}
	if w.Profile != "web-platform" || w.HasStandaloneUpload {
		maxSize := w.Upload.MaxSizeMB
		partSize := w.Upload.PartSizeMB
		upload := &UploadFile{
			MaxSizeMB:  &maxSize,
			PartSizeMB: &partSize,
		}
		if w.Upload.AllowedExtensions != "" {
			exts := w.Upload.AllowedExtensions
			upload.AllowedExtensions = &exts
		}
		file.Standalone = &StandaloneFile{Upload: upload}
	}
	if len(w.Modules) > 0 {
		file.Modules = make(map[string]any, len(w.Modules))
		for ns, raw := range w.Modules {
			var decoded any
			if err := yaml.Unmarshal(raw, &decoded); err == nil {
				file.Modules[ns] = decoded
			}
		}
	}
	return file
}

type decodedFile struct {
	values        map[string]string
	modules       map[string][]byte
	hasUploadKeys bool
	isGrouped     bool
}

func webFileLookup(path string, lookup Lookup) (Lookup, map[string][]byte, bool, error) {
	parsed, err := readConfigFile(path, false)
	if err != nil {
		return nil, nil, false, err
	}
	return mergeLookup(parsed.values, lookup), parsed.modules, parsed.hasUploadKeys, nil
}

func desktopFileLookup(path string, lookup Lookup) (Lookup, map[string][]byte, error) {
	parsed, err := readConfigFile(path, true)
	if err != nil {
		return nil, nil, err
	}
	return mergeLookup(parsed.values, lookup), parsed.modules, nil
}

func mergeLookup(values map[string]string, higher Lookup) Lookup {
	return func(key string) string {
		if v := higher(key); v != "" {
			return v
		}
		return values[key]
	}
}

func readConfigFile(path string, desktopOnly bool) (decodedFile, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return decodedFile{}, fmt.Errorf("read startup configuration: %w", err)
	}
	var parsed decodedFile
	if strings.EqualFold(filepath.Ext(path), ".json") {
		parsed, err = decodeJSON(data, desktopOnly)
	} else {
		parsed, err = decodeYAML(data, desktopOnly)
	}
	if err != nil {
		return decodedFile{}, err
	}
	if parsed.isGrouped {
		resolveFilePaths(path, parsed.values)
	}
	return parsed, nil
}

// resolveFilePaths anchors relative filesystem paths inside a startup config
// file to the directory containing that file (flags and APP_* env vars stay
// relative to the process working directory).
func resolveFilePaths(configPath string, values map[string]string) {
	absConfig, err := filepath.Abs(configPath)
	if err != nil {
		return
	}
	baseDir := filepath.Dir(absConfig)
	for _, key := range []string{"APP_DATA_DIR", "APP_UPDATE_TRUST_FILE", "APP_UPDATE_CA_FILE", "APP_UPDATE_INSTALL_DIR"} {
		v := strings.TrimSpace(values[key])
		if v == "" || filepath.IsAbs(v) || strings.HasPrefix(v, "~") {
			continue
		}
		values[key] = filepath.Join(baseDir, v)
	}
}

// Generate writes a new private startup file and refuses replacement, including symlinks.
// Default data_dir is always "data" (relative to the current working directory).
func Generate(path string) error {
	return GenerateForProfile(path, "")
}

// GenerateForProfile writes a profile-aware grouped startup configuration file
// with bilingual comments (for YAML) or structured JSON (for .json).
// Supported profiles: "", "web-platform", "web-standalone", "desktop".
// Default data_dir is always "data" (relative to the current working directory).
func GenerateForProfile(path, profile string) error {
	if profile != "" && profile != "web-platform" && profile != "web-standalone" && profile != "desktop" {
		return fmt.Errorf("invalid profile %q (use web-platform, web-standalone, or desktop)", profile)
	}
	defaults, err := LoadWeb(nil, func(string) string { return "" })
	if err != nil {
		return err
	}
	var data []byte
	if profile == "desktop" {
		if strings.EqualFold(filepath.Ext(path), ".json") {
			logAge := defaults.Log.MaxAgeDays
			logSize := defaults.Log.MaxSizeMB
			logTotal := defaults.Log.MaxTotalMB
			maxSize := defaults.Upload.MaxSizeMB
			partSize := defaults.Upload.PartSizeMB
			file := File{
				Version: SchemaVersion,
				Logging: &LoggingFile{
					Level:      defaults.Log.Level,
					Format:     defaults.Log.Format,
					MaxAgeDays: &logAge,
					MaxSizeMB:  &logSize,
					MaxTotalMB: &logTotal,
				},
				Standalone: &StandaloneFile{
					Upload: &UploadFile{
						MaxSizeMB:  &maxSize,
						PartSizeMB: &partSize,
					},
				},
			}
			data, err = json.MarshalIndent(file, "", "  ")
			if err != nil {
				return err
			}
		} else {
			data = renderDesktopCommentedYAML(defaults)
		}
	} else {
		defaults.Profile = profile
		if strings.EqualFold(filepath.Ext(path), ".json") {
			defaults.Deployment = "tar"
			file := FromWeb(defaults)
			data, err = json.MarshalIndent(file, "", "  ")
			if err != nil {
				return err
			}
		} else {
			data = renderCommentedYAML(defaults, profile)
		}
	}
	out, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return fmt.Errorf("create configuration (existing files are never overwritten): %w", err)
	}
	_, err = out.Write(append(bytes.TrimRight(data, "\n"), '\n'))
	return errors.Join(err, out.Close())
}

func renderDesktopCommentedYAML(defaults Web) []byte {
	var buf bytes.Buffer
	buf.WriteString("# Unicore desktop startup configuration (<data_dir>/config.yaml)\n")
	buf.WriteString("# Priority: APP_* env > this file > defaults\n")
	buf.WriteString("version: 1\n\n")

	buf.WriteString("logging:\n")
	fmt.Fprintf(&buf, "  level: %s # debug | info | warn | error\n", defaults.Log.Level)
	fmt.Fprintf(&buf, "  format: %s # json | text\n\n", defaults.Log.Format)

	buf.WriteString("standalone:\n")
	buf.WriteString("  upload:\n")
	fmt.Fprintf(&buf, "    max_size_mb: %d\n", defaults.Upload.MaxSizeMB)
	fmt.Fprintf(&buf, "    part_size_mb: %d\n", defaults.Upload.PartSizeMB)
	buf.WriteString("    allowed_extensions: \"\"\n")

	writeModuleSections(&buf, RegisteredSections())
	return buf.Bytes()
}

func renderCommentedYAML(defaults Web, profile string) []byte {
	var buf bytes.Buffer
	buf.WriteString("# Unicore startup configuration (flags > APP_* env > this file > defaults)\n")
	buf.WriteString("# Database credentials, secrets, and admin settings stay in data_dir / DB.\n")
	buf.WriteString("version: 1\n\n")

	buf.WriteString("app:\n")
	if profile != "" {
		fmt.Fprintf(&buf, "  profile: %s\n", profile)
	}
	fmt.Fprintf(&buf, "  data_dir: %s # relative to this file\n\n", defaults.DataDir)

	buf.WriteString("server:\n")
	fmt.Fprintf(&buf, "  listen: %s\n\n", defaults.Listen)

	buf.WriteString("logging:\n")
	fmt.Fprintf(&buf, "  level: %s # debug | info | warn | error\n", defaults.Log.Level)
	fmt.Fprintf(&buf, "  format: %s # json | text\n", defaults.Log.Format)
	fmt.Fprintf(&buf, "  file: %t # also write rotated logs under <data_dir>/logs\n", defaults.Log.File)

	if profile == "web-standalone" {
		buf.WriteString("\nstandalone:\n")
		buf.WriteString("  upload:\n")
		fmt.Fprintf(&buf, "    max_size_mb: %d\n", defaults.Upload.MaxSizeMB)
		fmt.Fprintf(&buf, "    part_size_mb: %d\n", defaults.Upload.PartSizeMB)
		buf.WriteString("    allowed_extensions: \"\"\n")
	}

	writeModuleSections(&buf, RegisteredSections())
	return buf.Bytes()
}

func sanitizeComment(text string) string {
	return strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(text, "\r", " "), "\n", " "))
}

func writeModuleSections(buf *bytes.Buffer, sections []SectionSpec) {
	if len(sections) == 0 {
		return
	}
	hasExamples := false
	for _, spec := range sections {
		if len(spec.Example) > 0 {
			hasExamples = true
			break
		}
	}
	if !hasExamples {
		buf.WriteString("\n# modules:\n")
		for _, spec := range sections {
			if desc := sanitizeComment(spec.Description); desc != "" {
				fmt.Fprintf(buf, "#   %s: {} # %s\n", spec.Namespace, desc)
			} else {
				fmt.Fprintf(buf, "#   %s: {}\n", spec.Namespace)
			}
		}
		return
	}
	buf.WriteString("\nmodules:\n")
	for _, spec := range sections {
		desc := sanitizeComment(spec.Description)
		if len(spec.Example) == 0 {
			if desc != "" {
				fmt.Fprintf(buf, "  # %s: {} # %s\n", spec.Namespace, desc)
			} else {
				fmt.Fprintf(buf, "  # %s: {}\n", spec.Namespace)
			}
			continue
		}
		if desc != "" {
			fmt.Fprintf(buf, "  %s: # %s\n", spec.Namespace, desc)
		} else {
			fmt.Fprintf(buf, "  %s:\n", spec.Namespace)
		}
		keys := make([]string, 0, len(spec.Example))
		for k := range spec.Example {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			entryBytes, err := yaml.Marshal(map[string]any{k: spec.Example[k]})
			if err != nil {
				continue
			}
			lines := strings.Split(strings.TrimRight(string(entryBytes), "\n"), "\n")
			comment := sanitizeComment(spec.Comments[k])
			for i, line := range lines {
				if i == 0 && comment != "" {
					fmt.Fprintf(buf, "    %s # %s\n", line, comment)
				} else {
					fmt.Fprintf(buf, "    %s\n", line)
				}
			}
		}
	}
}

func decodeJSON(data []byte, desktopOnly bool) (decodedFile, error) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return decodedFile{}, errors.New("startup configuration must be a JSON object")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	var check any
	if err := decoder.Decode(&check); err != nil {
		return decodedFile{}, errors.New("invalid startup configuration JSON")
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return decodedFile{}, errors.New("unexpected data after startup configuration")
	}
	return decodeYAML(data, desktopOnly)
}

var (
	groupedTopKeys = map[string]bool{
		"version":    true,
		"app":        true,
		"server":     true,
		"logging":    true,
		"monitoring": true,
		"updates":    true,
		"standalone": true,
		"modules":    true,
	}
	desktopTopKeys = map[string]bool{
		"version":    true,
		"logging":    true,
		"updates":    true,
		"standalone": true,
		"modules":    true,
	}
	flatKeySpecs = map[string]scalarSpec{
		"listen":                    {env: "APP_LISTEN", tag: "!!str"},
		"profile":                   {env: "APP_PROFILE", tag: "!!str", allowEmpty: true},
		"data_dir":                  {env: "APP_DATA_DIR", tag: "!!str"},
		"deployment":                {env: "APP_DEPLOYMENT_KIND", tag: "!!str"},
		"log_level":                 {env: "APP_LOG_LEVEL", tag: "!!str"},
		"log_format":                {env: "APP_LOG_FORMAT", tag: "!!str"},
		"log_file":                  {env: "APP_LOG_FILE", tag: "!!bool"},
		"log_max_age_days":          {env: "APP_LOG_MAX_AGE_DAYS", tag: "!!int"},
		"log_max_size_mb":           {env: "APP_LOG_MAX_SIZE_MB", tag: "!!int"},
		"log_max_total_mb":          {env: "APP_LOG_MAX_TOTAL_MB", tag: "!!int"},
		"upload_max_size_mb":        {env: "APP_UPLOAD_MAX_SIZE_MB", tag: "!!int", isUpload: true},
		"upload_part_size_mb":       {env: "APP_UPLOAD_PART_SIZE_MB", tag: "!!int", isUpload: true},
		"upload_allowed_extensions": {env: "APP_UPLOAD_ALLOWED_EXTENSIONS", tag: "!!str", allowEmpty: true, isUpload: true},
		"monitor_listen":            {env: "APP_MONITOR_LISTEN", tag: "!!str", allowEmpty: true},
		"shutdown_timeout":          {env: "APP_SHUTDOWN_TIMEOUT", tag: "!!str"},
		"readiness_timeout":         {env: "APP_READINESS_TIMEOUT", tag: "!!str"},
		"api_docs":                  {env: "APP_API_DOCS", tag: "!!bool"},
	}
	appSpecs = map[string]scalarSpec{
		"profile":    {env: "APP_PROFILE", tag: "!!str", allowEmpty: true},
		"data_dir":   {env: "APP_DATA_DIR", tag: "!!str"},
		"deployment": {env: "APP_DEPLOYMENT_KIND", tag: "!!str"},
	}
	serverSpecs = map[string]scalarSpec{
		"listen":            {env: "APP_LISTEN", tag: "!!str"},
		"shutdown_timeout":  {env: "APP_SHUTDOWN_TIMEOUT", tag: "!!str"},
		"readiness_timeout": {env: "APP_READINESS_TIMEOUT", tag: "!!str"},
		"api_docs":          {env: "APP_API_DOCS", tag: "!!bool"},
	}
	loggingSpecs = map[string]scalarSpec{
		"level":        {env: "APP_LOG_LEVEL", tag: "!!str"},
		"format":       {env: "APP_LOG_FORMAT", tag: "!!str"},
		"file":         {env: "APP_LOG_FILE", tag: "!!bool"},
		"max_age_days": {env: "APP_LOG_MAX_AGE_DAYS", tag: "!!int"},
		"max_size_mb":  {env: "APP_LOG_MAX_SIZE_MB", tag: "!!int"},
		"max_total_mb": {env: "APP_LOG_MAX_TOTAL_MB", tag: "!!int"},
	}
	monitoringSpecs = map[string]scalarSpec{
		"listen": {env: "APP_MONITOR_LISTEN", tag: "!!str", allowEmpty: true},
	}
	updatesSpecs = map[string]scalarSpec{
		"repository":  {env: "APP_UPDATE_REPOSITORY", tag: "!!str", allowEmpty: true},
		"feed_url":    {env: "APP_UPDATE_FEED_URL", tag: "!!str", allowEmpty: true},
		"trust_file":  {env: "APP_UPDATE_TRUST_FILE", tag: "!!str", allowEmpty: true},
		"ca_file":     {env: "APP_UPDATE_CA_FILE", tag: "!!str", allowEmpty: true},
		"install_dir": {env: "APP_UPDATE_INSTALL_DIR", tag: "!!str", allowEmpty: true},
		"restart":     {env: "APP_UPDATE_RESTART", tag: "!!str", allowEmpty: true},
	}
	uploadSpecs = map[string]scalarSpec{
		"max_size_mb":        {env: "APP_UPLOAD_MAX_SIZE_MB", tag: "!!int", isUpload: true},
		"part_size_mb":       {env: "APP_UPLOAD_PART_SIZE_MB", tag: "!!int", isUpload: true},
		"allowed_extensions": {env: "APP_UPLOAD_ALLOWED_EXTENSIONS", tag: "!!str", allowEmpty: true, isUpload: true},
	}
)

type scalarSpec struct {
	env        string
	tag        string
	allowEmpty bool
	isUpload   bool
}

func decodeYAML(data []byte, desktopOnly bool) (decodedFile, error) {
	result := decodedFile{values: map[string]string{}}
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	var document yaml.Node
	if err := decoder.Decode(&document); err != nil || len(document.Content) != 1 || document.Content[0].Kind != yaml.MappingNode {
		return decodedFile{}, errors.New("startup configuration must be a YAML mapping")
	}
	if err := decoder.Decode(new(yaml.Node)); err != io.EOF {
		return decodedFile{}, errors.New("unexpected data after startup configuration")
	}
	root := document.Content[0]
	if err := rejectAliases(root); err != nil {
		return decodedFile{}, err
	}

	seen := map[string]bool{}
	hasGrouped := false
	hasFlat := false
	for i := 0; i < len(root.Content); i += 2 {
		key := root.Content[i]
		if key.Kind != yaml.ScalarNode || key.Tag != "!!str" || seen[key.Value] {
			return decodedFile{}, errors.New("unknown or duplicate startup configuration field")
		}
		seen[key.Value] = true
		if groupedTopKeys[key.Value] {
			hasGrouped = true
		} else if _, ok := flatKeySpecs[key.Value]; ok {
			hasFlat = true
		} else {
			return decodedFile{}, fmt.Errorf("unknown startup configuration field %q", key.Value)
		}
	}
	if hasGrouped && hasFlat {
		return decodedFile{}, errors.New("cannot mix grouped v1 sections with legacy flat startup fields")
	}
	result.isGrouped = hasGrouped
	if desktopOnly {
		if hasFlat {
			return decodedFile{}, errors.New("desktop configuration must use grouped v1 format (logging, standalone, updates, modules)")
		}
		for k := range seen {
			if !desktopTopKeys[k] {
				return decodedFile{}, fmt.Errorf("desktop configuration does not support section %q", k)
			}
		}
	}

	if hasFlat {
		if err := decodeScalarSection(root, flatKeySpecs, &result); err != nil {
			return decodedFile{}, err
		}
		return result, nil
	}

	for i := 0; i < len(root.Content); i += 2 {
		key, val := root.Content[i].Value, root.Content[i+1]
		switch key {
		case "version":
			if val.Kind != yaml.ScalarNode || val.Tag != "!!int" {
				return decodedFile{}, errors.New("configuration version must be integer 1")
			}
			v, err := strconv.Atoi(val.Value)
			if err != nil || v != SchemaVersion {
				return decodedFile{}, fmt.Errorf("unsupported configuration version %q (expected %d)", val.Value, SchemaVersion)
			}
		case "app":
			if err := decodeNestedScalars(val, appSpecs, &result); err != nil {
				return decodedFile{}, err
			}
		case "server":
			if err := decodeNestedScalars(val, serverSpecs, &result); err != nil {
				return decodedFile{}, err
			}
		case "logging":
			if err := decodeNestedScalars(val, loggingSpecs, &result); err != nil {
				return decodedFile{}, err
			}
		case "monitoring":
			if err := decodeNestedScalars(val, monitoringSpecs, &result); err != nil {
				return decodedFile{}, err
			}
		case "updates":
			if err := decodeNestedScalars(val, updatesSpecs, &result); err != nil {
				return decodedFile{}, err
			}
		case "standalone":
			if err := decodeStandaloneSection(val, &result); err != nil {
				return decodedFile{}, err
			}
		case "modules":
			if err := decodeModulesSection(val, &result); err != nil {
				return decodedFile{}, err
			}
		}
	}
	return result, nil
}

func rejectAliases(node *yaml.Node) error {
	if node == nil {
		return nil
	}
	if node.Kind == yaml.AliasNode || node.Anchor != "" {
		return errors.New("YAML anchors and aliases are not allowed in startup configuration")
	}
	for _, child := range node.Content {
		if err := rejectAliases(child); err != nil {
			return err
		}
	}
	return nil
}

func decodeNestedScalars(node *yaml.Node, specs map[string]scalarSpec, out *decodedFile) error {
	if node.Kind != yaml.MappingNode {
		return errors.New("startup configuration section must be a mapping")
	}
	return decodeScalarSection(node, specs, out)
}

func decodeScalarSection(node *yaml.Node, specs map[string]scalarSpec, out *decodedFile) error {
	seen := map[string]bool{}
	for i := 0; i < len(node.Content); i += 2 {
		key, val := node.Content[i], node.Content[i+1]
		if key.Kind != yaml.ScalarNode || key.Tag != "!!str" || seen[key.Value] {
			return errors.New("unknown or duplicate startup configuration field")
		}
		spec, ok := specs[key.Value]
		if !ok {
			return fmt.Errorf("unknown startup configuration field %q", key.Value)
		}
		seen[key.Value] = true
		if val.Kind != yaml.ScalarNode || val.Tag != spec.tag {
			return errors.New("invalid startup configuration field type")
		}
		if spec.tag == "!!str" && !spec.allowEmpty && val.Value == "" {
			return errors.New("required startup configuration fields cannot be empty")
		}
		switch spec.tag {
		case "!!bool":
			var b bool
			if err := val.Decode(&b); err != nil {
				return errors.New("invalid startup configuration field type")
			}
			out.values[spec.env] = strconv.FormatBool(b)
		case "!!int":
			var n int
			if err := val.Decode(&n); err != nil {
				return errors.New("invalid startup configuration field type")
			}
			out.values[spec.env] = strconv.Itoa(n)
		default:
			out.values[spec.env] = val.Value
		}
		if spec.isUpload {
			out.hasUploadKeys = true
		}
	}
	return nil
}

func decodeStandaloneSection(node *yaml.Node, out *decodedFile) error {
	if node.Kind != yaml.MappingNode {
		return errors.New("standalone section must be a mapping")
	}
	seen := map[string]bool{}
	for i := 0; i < len(node.Content); i += 2 {
		key, val := node.Content[i], node.Content[i+1]
		if key.Kind != yaml.ScalarNode || key.Tag != "!!str" || seen[key.Value] {
			return errors.New("unknown or duplicate standalone configuration field")
		}
		seen[key.Value] = true
		if key.Value != "upload" {
			return fmt.Errorf("unknown standalone configuration field %q", key.Value)
		}
		if err := decodeNestedScalars(val, uploadSpecs, out); err != nil {
			return err
		}
	}
	return nil
}

func decodeModulesSection(node *yaml.Node, out *decodedFile) error {
	if node.Kind != yaml.MappingNode {
		return errors.New("modules section must be a mapping")
	}
	seen := map[string]bool{}
	for i := 0; i < len(node.Content); i += 2 {
		key, val := node.Content[i], node.Content[i+1]
		if key.Kind != yaml.ScalarNode || key.Tag != "!!str" || seen[key.Value] {
			return errors.New("unknown or duplicate module configuration section")
		}
		seen[key.Value] = true
		spec, ok := lookupSection(key.Value)
		if !ok {
			return fmt.Errorf("unknown module configuration section %q", key.Value)
		}
		if val.Kind == yaml.ScalarNode && val.Tag == "!!null" {
			return fmt.Errorf("module configuration section %q cannot be null", key.Value)
		}
		raw, err := yaml.Marshal(val)
		if err != nil {
			return fmt.Errorf("encode module configuration %q: %w", key.Value, err)
		}
		if spec.Validate != nil {
			if err := spec.Validate(raw); err != nil {
				return fmt.Errorf("invalid module configuration %q: %w", key.Value, err)
			}
		}
		if out.modules == nil {
			out.modules = map[string][]byte{}
		}
		out.modules[key.Value] = raw
	}
	return nil
}
