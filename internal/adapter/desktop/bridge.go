// Author: yunnuo <ymz@ebox.vip>
// Description: Wails-independent bridge with the same DTOs and errors as HTTP.
package desktop

import (
	"context"
	"errors"
	"github.com/yunnuo/unicore/internal/files"
	"io"

	"github.com/yunnuo/unicore/internal/adapter/presenter"
	"github.com/yunnuo/unicore/internal/adapter/storage/inboxsql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/module"
	"github.com/yunnuo/unicore/internal/monitor"
	"github.com/yunnuo/unicore/internal/notify"
	"github.com/yunnuo/unicore/internal/runtime"
	"github.com/yunnuo/unicore/internal/settings"
	"github.com/yunnuo/unicore/internal/updateport"
	"github.com/yunnuo/unicore/internal/usecase"
)


type Bridge struct {
	// Notifications is the server-side module delivery surface, never an IPC send API.
	Notifications *notify.Notifier
	inbox         *inboxsql.Repository
	inboxEvents   inboxPublisher
	updates       updateport.API
	core          usecase.Executor
	settings      *settings.Service
	files         *files.Service
	saveFile      func(string, io.Reader) error
	monitor       *monitor.Service
}

func New(core usecase.Executor) *Bridge { return &Bridge{core: core} }

func NewLocal(core usecase.Executor, service *settings.Service, store *sqlstore.Store, fileServices ...*files.Service) *Bridge {
	b := New(core)
	b.ConfigureLocal(service, store, fileServices...)
	return b
}

// ConfigureLocal attaches the local SQLite store, settings, files and module
// bridge contributions after the single-instance lock has been claimed.
func (b *Bridge) ConfigureLocal(service *settings.Service, store *sqlstore.Store, fileServices ...*files.Service) {
	b.settings = service
	if store != nil {
		b.inbox = &inboxsql.Repository{Store: store}
		registry := notify.NewRegistry()
		for _, definition := range append([]notify.Definition{{Type: "system", TitleZh: "系统", TitleEn: "System"}}, module.NotificationTypes()...) {
			if err := registry.Register(definition); err != nil {
				panic(err)
			}
		}
		b.Notifications = &notify.Notifier{Registry: registry, Inbox: b.inbox, Hub: &b.inboxEvents,
			EventStore: func() (*sqlstore.Store, notify.EventQueue) { return store, nil },
		}
	}
	if len(fileServices) > 0 {
		b.files = fileServices[0]
	}
	applyBridgeContributions(b, BridgeDeps{Core: b.core, Settings: service, Store: store, Files: b.files, Notify: b.Notifications})
}


// SetMonitor installs the runtime monitor service assembled by the desktop
// composition root; without it the snapshot method reports NOT_AVAILABLE.
func (b *Bridge) SetMonitor(service *monitor.Service) { b.monitor = service }

// MonitorSnapshot mirrors the standalone local HTTP view with the same DTO:
// desktop has no HTTP service, so its HTTP card stays not-applicable.
func (b *Bridge) MonitorSnapshot() contracts.MonitorSnapshotResponse {
	requestID := presenter.RequestID()
	if b.monitor == nil {
		return contracts.MonitorSnapshotResponse{Code: "NOT_AVAILABLE", Message: "监控尚未就绪", RequestID: requestID}
	}
	return contracts.MonitorSnapshotResponse{Code: "OK", Data: b.monitor.Snapshot(context.Background()), RequestID: requestID}
}

// MonitorEvents mirrors the standalone local events view: the same in-process
// ring buffer, memory only, reset on restart.
func (b *Bridge) MonitorEvents() contracts.MonitorEventListResponse {
	requestID := presenter.RequestID()
	if b.monitor == nil {
		return contracts.MonitorEventListResponse{Code: "NOT_AVAILABLE", Message: "监控尚未就绪", RequestID: requestID}
	}
	return contracts.MonitorEventListResponse{Code: "OK", Data: b.monitor.Events(100), RequestID: requestID}
}

func notAvailable() string { return contracts.ErrorCatalog["NOT_AVAILABLE"].Message }


func (b *Bridge) Bootstrap() contracts.BootstrapResponse {
	data := runtime.Metadata(runtime.Desktop, "native")
	data.Capabilities.Updater = b.updates != nil
	if b.settings != nil {
		data.Stage = "M3b"
		data.Capabilities.Database = true
		data.Capabilities.Settings = false
	}
	return contracts.BootstrapResponse{Code: "OK", Data: data, RequestID: presenter.RequestID()}
}

func (b *Bridge) Settings() contracts.SettingsResponse {
	requestID := presenter.RequestID()
	if b.settings == nil {
		return contracts.SettingsResponse{Code: "NOT_AVAILABLE", Message: "设置存储未初始化", RequestID: requestID}
	}
	data, err := b.settings.List(context.Background())
	if err != nil {
		return contracts.SettingsResponse{Code: "INTERNAL_ERROR", Message: "无法读取设置", RequestID: requestID}
	}
	return contracts.SettingsResponse{Code: "OK", Data: data, RequestID: requestID}
}
func (b *Bridge) PatchSettings(input contracts.SettingPatch) contracts.SettingsResponse {
	requestID := presenter.RequestID()
	if b.settings == nil {
		return contracts.SettingsResponse{Code: "NOT_AVAILABLE", Message: "设置存储未初始化", RequestID: requestID}
	}
	data, err := b.settings.Patch(context.Background(), input, "desktop")
	if err != nil {
		code := "INTERNAL_ERROR"
		if errors.Is(err, settings.ErrInvalid) {
			code = "INVALID_INPUT"
		}
		return contracts.SettingsResponse{Code: code, Message: contracts.ErrorCatalog[code].Message, RequestID: requestID}
	}
	return contracts.SettingsResponse{Code: "OK", Data: data, RequestID: requestID}
}

func (b *Bridge) Execute(input contracts.ExecuteInput) contracts.ExecuteResponse {
	requestID := presenter.RequestID()
	output, err := b.core.Execute(context.Background(), input)
	if err != nil {
		failure := presenter.Error(err, requestID)
		return contracts.ExecuteResponse{Code: failure.Code, Message: failure.Message, RequestID: requestID}
	}
	return contracts.ExecuteResponse{Code: "OK", Data: output, RequestID: requestID}
}
