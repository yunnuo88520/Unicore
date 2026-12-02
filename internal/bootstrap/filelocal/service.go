// Author: yunnuo <ymz@ebox.vip>
// Description: Local business-file composition shared by Standalone carriers, without cloud or identity dependencies.
package filelocal

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/yunnuo/unicore/internal/adapter/bloblocal"
	"github.com/yunnuo/unicore/internal/adapter/storage/filesql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/internal/blob"
	"github.com/yunnuo/unicore/internal/files"
	"github.com/yunnuo/unicore/internal/secret"
)

// Policy configures standalone/desktop local upload limits without requiring online settings tables.
type Policy struct {
	MaxSizeMB         int
	PartSizeMB        int
	AllowedExtensions string
}

type policy struct {
	config Policy
}

func (p policy) Value(_ context.Context, key string) (string, error) {
	switch key {
	case "storage.active":
		return "local", nil
	case "storage.upload_paths":
		return "", nil
	case "storage.allowed_extensions":
		return strings.Join(files.ParseExtensions(p.config.AllowedExtensions), "\n"), nil
	case "storage.max_size_mb":
		if p.config.MaxSizeMB > 0 {
			return strconv.Itoa(p.config.MaxSizeMB), nil
		}
	case "storage.part_size_mb":
		if p.config.PartSizeMB > 0 {
			return strconv.Itoa(p.config.PartSizeMB), nil
		}
	}
	return "", errors.New("local upload policy uses defaults")
}
func New(store *sqlstore.Store, directory string) (*files.Service, error) {
	return NewWithPolicy(store, directory, Policy{})
}
func NewWithPolicy(store *sqlstore.Store, directory string, cfg Policy) (*files.Service, error) {
	key, err := secret.Open(directory, "")
	if err != nil {
		return nil, err
	}
	return WithPolicy(store, directory, key, cfg)
}
func WithSecrets(store *sqlstore.Store, directory string, key files.Secrets) (*files.Service, error) {
	return WithPolicy(store, directory, key, Policy{})
}
func WithPolicy(store *sqlstore.Store, directory string, key files.Secrets, cfg Policy) (*files.Service, error) {
	service := &files.Service{Repo: &filesql.Repository{Store: store}, Settings: policy{config: cfg}, Secrets: key, Factory: func(location files.Location, _ files.Credentials) (blob.Store, error) {
		if location.ID != "local" || location.Provider != "local" {
			return nil, files.ErrUnavailable
		}
		return bloblocal.New(filepath.Join(directory, "files")), nil
	}}
	service.References = localFileReferenceCheckers(store)
	if err := service.Cleanup(context.Background()); err != nil {
		return nil, err
	}
	return service, nil
}

// StartCleanup runs bounded retries and returns a stop function that drains before DB close.
func StartCleanup(service *files.Service) func() {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				work, finish := context.WithTimeout(ctx, 30*time.Second)
				err := service.Cleanup(work)
				finish()
				if err != nil && ctx.Err() == nil {
					slog.Warn("file cleanup unavailable", "event", "files.cleanup_unavailable")
				}
			}
		}
	}()
	return func() { cancel(); <-done }
}
