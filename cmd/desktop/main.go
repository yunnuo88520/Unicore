//go:build desktop || bindings

// Author: yunnuo <ymz@ebox.vip>
// Description: Native Wails v2 shell; the desktop build tag isolates platform dependencies.
package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/yunnuo/unicore/assets/brand"
	"github.com/yunnuo/unicore/assets/theme"
	"github.com/yunnuo/unicore/internal/config"
	"github.com/yunnuo/unicore/internal/logging"
	"github.com/yunnuo/unicore/internal/module"
	notesmodule "github.com/yunnuo/unicore/internal/modules/notes"
	_ "github.com/yunnuo/unicore/internal/modules/notes/desktop"
	"github.com/yunnuo/unicore/internal/monitor"
	"github.com/yunnuo/unicore/internal/runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
	desktopassets "github.com/yunnuo/unicore/apps/desktop"
	"github.com/yunnuo/unicore/internal/adapter/desktop"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/bootstrap"
	"github.com/yunnuo/unicore/internal/bootstrap/filelocal"
	"github.com/yunnuo/unicore/internal/bootstrap/local"
	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/contracts"
)

// desktopLogSink outlives runDesktop so the final stop_failed record still
// reaches the log file before the process exits.
var desktopLogSink *logging.FileSink

func main() {
	defer func() {
		if desktopLogSink != nil {
			_ = desktopLogSink.Close()
		}
	}()
	if handled, err := updateHelper(os.Args[1:]); handled {
		if err != nil {
			os.Exit(1)
		}
		return
	}
	if err := runDesktop(); err != nil {
		slog.Error("desktop stopped", "event", "desktop.stop_failed", "error", err)
		showStartupError(err)
		os.Exit(1)
	}
}

func runDesktop() (result error) {
	startedAt := time.Now()
	module.Register(notesmodule.Module)
	var desktopDataDir string
	if !generatingBindings {
		if resolved, err := local.ResolveDir(os.Getenv("APP_DATA_DIR")); err == nil {
			desktopDataDir = resolved
		}
	}
	desktopCfg, err := config.LoadDesktop(desktopDataDir, os.Getenv)
	if err != nil {
		return err
	}
	optionsLog := desktopCfg.Log
	optionsUpload := desktopCfg.Upload
	// Binding generation must not initialize or touch real user data.
	bridge := desktop.New(bootstrap.Core())
	// Desktop always keeps durable logs under the data directory; stderr
	// remains attached so dev runs still stream to the console. A broken sink
	// degrades to stderr instead of failing startup.
	var sink *logging.FileSink
	logWriter := io.Writer(os.Stderr)
	if !generatingBindings {
		if desktopDataDir != "" {
			opened, err := logging.OpenFileSink(logging.FileOptions{Dir: filepath.Join(desktopDataDir, "logs"), MaxAgeDays: optionsLog.MaxAgeDays, MaxSizeMB: optionsLog.MaxSizeMB, MaxTotalMB: optionsLog.MaxTotalMB})
			if err != nil {
				slog.Warn("log file unavailable", "event", "log.file_unavailable", "error", err.Error())
			} else {
				sink = opened
				logWriter = io.MultiWriter(os.Stderr, sink)
			}
		} else {
			slog.Warn("log file unavailable", "event", "log.file_unavailable", "error", "data directory unavailable")
		}
	}
	logger, err := logging.New(logWriter, optionsLog, "desktop")
	if err != nil {
		return err
	}
	slog.SetDefault(logger)
	if desktopCfg.ConfigPath != "" {
		slog.Info("desktop configuration loaded", "event", "config.loaded", "source", "file", "path", desktopCfg.ConfigPath)
	}
	if sink != nil {
		desktopLogSink = sink
		sweepCtx, stopSweep := context.WithCancel(context.Background())
		defer stopSweep()
		sink.Start(sweepCtx, time.Hour)
		sink.SetRetention(func() int { return optionsLog.MaxAgeDays })
	}
	var (
		appCtx          context.Context
		startupErr      error
		closeStore      = func() error { return nil }
		stopFileCleanup = func() {}
		stopAlertEngine = func() {}
		cancelUpdates   = func() {}
	)
	defer func() {
		cancelUpdates()
		stopAlertEngine()
		stopFileCleanup()
		result = errors.Join(result, closeStore())
	}()
	var singleInstance *options.SingleInstanceLock
	if !generatingBindings && desktopDataDir != "" {
		// Scope the OS single-instance lock to (product, dataDir) so different
		// derived apps or isolated APP_DATA_DIR sessions can coexist while
		// re-launching the same app brings its existing window to the foreground.
		singleInstance = &options.SingleInstanceLock{
			UniqueId: singleInstanceID(buildinfo.ProductSlug, desktopDataDir),
			OnSecondInstanceLaunch: func(_ options.SecondInstanceData) {
				if appCtx == nil {
					return
				}
				wailsruntime.WindowUnminimise(appCtx)
				wailsruntime.Show(appCtx)
				wailsruntime.WindowShow(appCtx)
			},
		}
	}
	if err := wails.Run(&options.App{
		SingleInstanceLock: singleInstance,
		OnStartup: func(ctx context.Context) {
			appCtx = ctx
			if !generatingBindings {
				if err := updateGuard(desktopCfg.Updates); err != nil {
					startupErr = err
					wailsruntime.Quit(ctx)
					return
				}
				store, service, err := local.Open(context.Background(), os.Getenv("APP_DATA_DIR"))
				if err != nil {
					startupErr = err
					wailsruntime.Quit(ctx)
					return
				}
				closeStore = store.Close
				directory, err := local.ResolveDir(os.Getenv("APP_DATA_DIR"))
				if err != nil {
					startupErr = err
					wailsruntime.Quit(ctx)
					return
				}
				fileService, err := filelocal.NewWithPolicy(store, directory, filelocal.Policy{
					MaxSizeMB:         optionsUpload.MaxSizeMB,
					PartSizeMB:        optionsUpload.PartSizeMB,
					AllowedExtensions: optionsUpload.AllowedExtensions,
				})
				if err != nil {
					startupErr = err
					wailsruntime.Quit(ctx)
					return
				}
				stopFileCleanup = filelocal.StartCleanup(fileService)
				bridge.ConfigureLocal(service, store, fileService)
				// No HTTP face on desktop: the snapshot's HTTP card stays not-applicable
				// while process, Go runtime and SQLite views stay equivalent.
				monitorEvents := monitor.NewEventSink(200)
				monitorEvents.Append(monitor.EventLifecycle, monitor.SeverityInfo, "实例已启动", "v"+buildinfo.Version)
				monitorService := monitor.New(monitor.Options{Profile: runtime.Desktop, StartedAt: startedAt, DB: func() *sql.DB { return store.DB }, Runtime: monitor.StdlibRuntime, Host: monitor.DefaultHost(func() string { return os.Getenv("APP_DATA_DIR") }), Events: monitorEvents})
				// Local alerting: the built-in default rules run with no external
				// notification exit, identical to the Web Standalone carrier.
				alertEngine := monitor.NewAlertEngine(func(ctx context.Context) contracts.MonitorSnapshot { return monitorService.Snapshot(ctx) },
					monitorEvents, monitor.NoopNotifier{}, false, monitor.AlertOptions{InstanceID: sqlstore.ID()})
				alertEngine.SetRules(monitor.DefaultAlertRules(false))
				alertEngine.Start()
				stopAlertEngine = alertEngine.Stop
				monitorService.SetAlertEngine(alertEngine)
				bridge.SetMonitor(monitorService)
			}
			bridge.SetInboxEventEmitter(func(event string) { wailsruntime.EventsEmit(ctx, event) })
			bridge.SetFileSaver(func(name string, source io.Reader) error {
				destination, err := wailsruntime.SaveFileDialog(ctx, wailsruntime.SaveDialogOptions{DefaultFilename: name, CanCreateDirectories: true})
				if err != nil {
					return err
				}
				if destination == "" {
					return nil
				}
				target, err := os.CreateTemp(filepath.Dir(destination), ".unicore-download-*")
				if err != nil {
					return err
				}
				defer os.Remove(target.Name())
				_, err = io.Copy(target, source)
				err = errors.Join(err, target.Close())
				if err != nil {
					return err
				}
				return os.Rename(target.Name(), destination)
			})
			if !generatingBindings {
				var updateCtx context.Context
				updateCtx, cancelUpdates = context.WithCancel(ctx)
				api, e := updateService(updateCtx, desktopCfg.Updates, func() { wailsruntime.Quit(ctx) })
				if e != nil {
					slog.Error("updates unavailable", "event", "update.configuration_failed")
				} else {
					bridge.SetUpdates(api)
				}
				startTray(ctx)
			}
		},
		OnDomReady: func(ctx context.Context) {
			if !generatingBindings && startupErr == nil {
				updateHealthy()
			}
		},
		OnShutdown: func(ctx context.Context) { cancelUpdates(); stopTray() },
		Title:      theme.Current.Brand.Name, Width: 1280, Height: 840, MinWidth: 375, MinHeight: 600,
		HideWindowOnClose: true,
		BackgroundColour: nativeBackground(),
		Mac: &mac.Options{
			TitleBar: &mac.TitleBar{FullSizeContent: true, HideTitle: true, TitlebarAppearsTransparent: true},
			About:    &mac.AboutInfo{Title: theme.Current.Brand.Name, Message: "Go + React · yunnuo · ymz@ebox.vip", Icon: brand.AppIcon},
		},
		Linux:            &linux.Options{Icon: brand.AppIcon, ProgramName: buildinfo.ProductSlug, WebviewGpuPolicy: linux.WebviewGpuPolicyNever},
		AssetServer:      &assetserver.Options{Assets: desktopassets.FS()},
		Bind:             []interface{}{bridge},
	}); err != nil {
		return err
	}
	return startupErr
}

// singleInstanceID derives a deterministic UUID-shaped lock identifier from the
// product slug and resolved data directory.
func singleInstanceID(productSlug, dataDir string) string {
	sum := sha256.Sum256([]byte(productSlug + "\x00" + filepath.Clean(dataDir)))
	return fmt.Sprintf("%x-%x-%x-%x-%x", sum[0:4], sum[4:6], sum[6:8], sum[8:10], sum[10:16])
}

func nativeBackground() *options.RGBA {
	value, _ := strconv.ParseUint(theme.Current.Light["bg"][1:], 16, 24)
	return &options.RGBA{R: uint8(value >> 16), G: uint8(value >> 8), B: uint8(value), A: 255}
}
