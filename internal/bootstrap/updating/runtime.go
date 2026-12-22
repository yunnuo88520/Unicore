// Author: yunnuo <ymz@ebox.vip>
// Description: Assemble configurable update channels and trust for Web/desktop, without platform identity imports.
package updating

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/yunnuo/unicore/assets/brand"
	updateassets "github.com/yunnuo/unicore/assets/updates"
	"github.com/yunnuo/unicore/internal/adapter/updatechannel"
	"github.com/yunnuo/unicore/internal/adapter/updateinstall"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/config"
	"github.com/yunnuo/unicore/internal/edition"
	"github.com/yunnuo/unicore/internal/updates"
	"github.com/yunnuo/unicore/migrations/catalogdata"
	"os"
	"path/filepath"
	"runtime"
	"time"
)

type Configuration struct {
	Repository    string            `json:"repository"`
	Channel       string            `json:"channel"`
	Keys          map[string]string `json:"keys"`
	AllowUnsigned bool              `json:"allow_unsigned_platform"`
}

func resolveOverrides(overrides ...config.Updates) config.Updates {
	var merged config.Updates
	if len(overrides) > 0 {
		merged = overrides[0]
	}
	if v := os.Getenv("APP_UPDATE_REPOSITORY"); v != "" {
		merged.Repository = v
	}
	if v := os.Getenv("APP_UPDATE_FEED_URL"); v != "" {
		merged.FeedURL = v
	}
	if v := os.Getenv("APP_UPDATE_TRUST_FILE"); v != "" {
		merged.TrustFile = v
	}
	if v := os.Getenv("APP_UPDATE_CA_FILE"); v != "" {
		merged.CAFile = v
	}
	if v := os.Getenv("APP_UPDATE_INSTALL_DIR"); v != "" {
		merged.InstallDir = v
	}
	if v := os.Getenv("APP_UPDATE_RESTART"); v != "" {
		merged.Restart = v
	}
	return merged
}

func configuration(overrides config.Updates) (Configuration, updates.Trust, error) {
	var c Configuration
	var identity struct {
		BundleID string `json:"bundleId"`
	}
	if json.Unmarshal(updateassets.Config, &c) != nil || json.Unmarshal(brand.Identity, &identity) != nil {
		return c, updates.Trust{}, updates.ErrRejected
	}
	if file := overrides.TrustFile; file != "" {
		raw, e := os.ReadFile(file)
		if e != nil || len(raw) > 32768 || json.Unmarshal(raw, &c) != nil {
			return c, updates.Trust{}, updates.ErrRejected
		}
	}
	if repository := overrides.Repository; repository != "" {
		c.Repository = repository
	}
	return c, updates.Trust{Application: identity.BundleID, Keys: c.Keys, AllowUnsignedPlatform: c.AllowUnsigned}, nil
}
func resolveHelperOverrides() (config.Updates, error) {
	if configPath := os.Getenv("APP_CONFIG"); configPath != "" {
		fromFile, err := config.LoadUpdatesFile(configPath, os.Getenv)
		if err != nil {
			return config.Updates{}, err
		}
		return resolveOverrides(fromFile), nil
	}
	return resolveOverrides(), nil
}

// helperEnv forwards operator-configured trust and repository overrides from
// the already-loaded startup configuration into detached update helper
// processes (apply and recovery). Paths are resolved to absolute form before
// the helper switches its working directory into the job folder, and keys are
// never read from plan.json or the incoming release.
func helperEnv(overrides config.Updates) []string {
	var extra []string
	if overrides.TrustFile != "" && os.Getenv("APP_UPDATE_TRUST_FILE") == "" {
		trustPath := overrides.TrustFile
		if abs, err := filepath.Abs(trustPath); err == nil {
			trustPath = abs
		}
		extra = append(extra, "APP_UPDATE_TRUST_FILE="+trustPath)
	}
	if overrides.Repository != "" && os.Getenv("APP_UPDATE_REPOSITORY") == "" {
		extra = append(extra, "APP_UPDATE_REPOSITORY="+overrides.Repository)
	}
	return extra
}

func Helper(args []string) (bool, error) {
	if len(args) == 0 || args[0] != "--internal-apply-update" && args[0] != "--internal-recover-update" {
		return false, nil
	}
	if len(args) != 2 {
		return true, updates.ErrRejected
	}
	resolved, e := resolveHelperOverrides()
	if e != nil {
		return true, updates.ErrRejected
	}
	_, trust, e := configuration(resolved)
	if e != nil {
		return true, e
	}
	return true, updateinstall.RunHelper(args[1], trust, buildinfo.Version, args[0] == "--internal-recover-update")
}
func Guard(dataDir string, overrides ...config.Updates) error {
	directory, err := filepath.Abs(dataDir)
	if err != nil {
		return err
	}
	return updateinstall.Guard(directory, buildinfo.Version, helperEnv(resolveOverrides(overrides...))...)
}
func currentTarget(profile string) updates.Target {
	metadata := catalogdata.Catalog
	selected := metadata.Profiles[profile]
	return updates.Target{Profile: profile, OS: runtime.GOOS, Arch: runtime.GOARCH, SchemaGeneration: metadata.SchemaGeneration, SchemaFingerprint: selected.SchemaFingerprint, License: edition.License, Updater: true, NotesDisabled: !edition.Notes}
}
func Healthy(dataDir, profile string) {
	directory, err := filepath.Abs(dataDir)
	if err == nil {
		updateinstall.MarkHealthy(directory, buildinfo.Version, currentTarget(profile))
	}
}
func New(ctx context.Context, dataDir, deployment string, profile func() string, shutdown func(), overrides ...config.Updates) (*updates.Service, error) {
	resolved := resolveOverrides(overrides...)
	c, trust, e := configuration(resolved)
	if e != nil {
		return nil, e
	}
	var provider updates.Provider = updatechannel.Offline{}
	if c.Repository != "" || resolved.FeedURL != "" {
		var channel *updatechannel.HTTP
		channel, e = updatechannel.New(c.Repository, resolved.FeedURL)
		if e != nil {
			return nil, e
		}
		if e = channel.WithRootCA(resolved.CAFile); e != nil {
			return nil, e
		}
		provider = channel
	}
	current := func() updates.Target { return currentTarget(profile()) }
	directory, e := filepath.Abs(dataDir)
	if e != nil {
		return nil, e
	}
	installer := updateinstall.New(updateinstall.Options{DataDir: directory, InstallDir: resolved.InstallDir, Deployment: deployment, Version: buildinfo.Version, RestartMode: resolved.Restart, Args: os.Args[1:], HelperEnv: helperEnv(resolved), Target: current, Trust: trust, Provider: provider, Shutdown: shutdown})
	var embedded struct {
		Releases []updates.Release `json:"releases"`
	}
	if json.Unmarshal(updateassets.History, &embedded) != nil {
		return nil, errors.New("invalid embedded release history")
	}
	service := &updates.Service{Provider: provider, Cache: updatechannel.FileCache{Directory: filepath.Join(directory, "updates")}, Installer: installer, Trust: trust, Version: buildinfo.Version, Channel: c.Channel, Current: current, Embedded: embedded.Releases}
	if _, online := provider.(*updatechannel.HTTP); online {
		go service.RunChecks(ctx)
	}
	// A supervisor-owned target drains cooperatively if its startup health confirmation expires.
	go func() {
		ticker := time.NewTicker(250 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if updateinstall.RollbackRequested(directory) {
					shutdown()
					return
				}
			}
		}
	}()
	return service, nil
}
