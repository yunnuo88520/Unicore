// Author: yunnuo <ymz@ebox.vip>
// Description: Single-request upload I/O permits unrelated reads and cancellation without resurrecting deleted files.
package files_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"sync/atomic"
	"testing"
	"time"

	"github.com/yunnuo/unicore/internal/blob"
	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/files"
)

type gatedUploadStore struct {
	blob.Store
	operation, key  string
	entered, resume chan struct{}
	started         atomic.Bool
}

func (s *gatedUploadStore) wait(ctx context.Context, operation, key string) error {
	if operation != s.operation || key != s.key || !s.started.CompareAndSwap(false, true) {
		return nil
	}
	close(s.entered)
	select {
	case <-s.resume:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
func (s *gatedUploadStore) Put(ctx context.Context, key string, r io.Reader, n int64, mime string) (blob.Object, error) {
	if err := s.wait(ctx, "put", key); err != nil {
		return blob.Object{}, err
	}
	return s.Store.Put(ctx, key, r, n, mime)
}
func (s *gatedUploadStore) Stat(ctx context.Context, key string) (blob.Object, error) {
	if err := s.wait(ctx, "stat", key); err != nil {
		return blob.Object{}, err
	}
	return s.Store.Stat(ctx, key)
}
func (s *gatedUploadStore) Hash(ctx context.Context, key string) (string, error) {
	if err := s.wait(ctx, "hash", key); err != nil {
		return "", err
	}
	return s.Store.(blob.Verifier).Hash(ctx, key)
}
func (s *gatedUploadStore) Copy(ctx context.Context, from, to, etag string) error {
	if err := s.wait(ctx, "copy", from); err != nil {
		return err
	}
	return s.Store.Copy(ctx, from, to, etag)
}

func TestSingleUploadIODoesNotHoldGlobalLock(t *testing.T) {
	for _, tc := range []struct {
		operation string
		cancel    bool
	}{
		{"put", false}, {"stat", false}, {"hash", false}, {"copy", false}, {"put", true}, {"copy", true},
	} {
		name := tc.operation
		if tc.cancel {
			name += "-cancel"
		}
		t.Run(name, func(t *testing.T) {
			m, actor, _ := setup(t)
			s := m.Files()
			ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
			defer cancel()
			payload := []byte("independent upload")
			begin := func() string {
				t.Helper()
				g, err := s.Upload(ctx, actor, contracts.FileUploadInput{OriginalName: "concurrent.txt", MimeType: "text/plain", Size: len(payload)})
				if err != nil {
					t.Fatal(err)
				}
				return g.FileID
			}
			other := begin()
			if err := s.Receive(ctx, actor, other, bytes.NewReader(payload), int64(len(payload))); err != nil {
				t.Fatal(err)
			}
			if _, err := s.Complete(ctx, actor, other); err != nil {
				t.Fatal(err)
			}
			id := begin()
			if tc.operation != "put" {
				if err := s.Receive(ctx, actor, id, bytes.NewReader(payload), int64(len(payload))); err != nil {
					t.Fatal(err)
				}
			}
			record, err := s.Repo.Get(ctx, id)
			if err != nil {
				t.Fatal(err)
			}
			original := s.Factory
			base, err := original(files.Location{StorageLocation: contracts.StorageLocation{ID: "local", Provider: "local"}}, files.Credentials{})
			if err != nil {
				t.Fatal(err)
			}
			gated := &gatedUploadStore{Store: base, operation: tc.operation, key: record.Staging, entered: make(chan struct{}), resume: make(chan struct{})}
			s.Factory = func(files.Location, files.Credentials) (blob.Store, error) { return gated, nil }
			done := make(chan error, 1)
			finished := make(chan struct{})
			go func() {
				defer close(finished)
				if tc.operation == "put" {
					done <- s.Receive(ctx, actor, id, bytes.NewReader(payload), int64(len(payload)))
					return
				}
				_, err := s.Complete(ctx, actor, id)
				done <- err
			}()
			defer func() { cancel(); <-finished }()
			select {
			case <-gated.entered:
			case <-ctx.Done():
				t.Fatal("I/O never started")
			}
			read := make(chan error, 1)
			go func() {
				if _, err := s.List(ctx, actor, "", 1, files.ScopeFilter{}); err != nil {
					read <- err
					return
				}
				_, err := s.Access(ctx, actor, other)
				if err == nil && tc.cancel {
					err = s.Delete(ctx, actor, id)
				}
				read <- err
			}()
			select {
			case err := <-read:
				if err != nil {
					t.Fatal(err)
				}
			case <-time.After(2 * time.Second):
				t.Fatal("slow I/O blocked unrelated metadata/access")
			}
			close(gated.resume)
			err = <-done
			if tc.cancel {
				if !errors.Is(err, files.ErrNotFound) {
					t.Fatal("cancellation ignored", err)
				}
				current, err := s.Repo.Get(ctx, id)
				if err != nil || current.State != "deleted" {
					t.Fatal("deleted upload resurrected", current, err)
				}
			} else if err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestBrandDeleteWaitsForReferenceCommit(t *testing.T) {
	m, _, _ := setup(t)
	s := m.Files()
	store, _, _, _ := m.Services()
	key := "guarded-brand.png"
	if _, err := s.BrandStore().Put(t.Context(), key, bytes.NewReader([]byte("brand")), 5, "image/png"); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	err := s.WithReferenceGuard(t.Context(), func() error {
		started := make(chan struct{})
		go func() { close(started); done <- s.BrandStore().Delete(t.Context(), key) }()
		<-started
		select {
		case err := <-done:
			t.Fatalf("brand delete bypassed reference guard: %v", err)
		case <-time.After(20 * time.Millisecond):
		}
		// A queued deletion must not take the metadata lock before referenceMu.
		metadata := make(chan error, 1)
		go func() {
			_, err := s.List(t.Context(), files.Actor{Admin: true}, "", 1, files.ScopeFilter{})
			metadata <- err
		}()
		select {
		case err := <-metadata:
			if err != nil {
				return err
			}
		case <-time.After(time.Second):
			t.Fatal("brand delete inverted the lock order")
		}
		return store.SaveSettings(t.Context(), map[string]string{"branding.logo": key}, "system")
	})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-done:
		if !errors.Is(err, files.ErrBusy) {
			t.Fatal("committed reference was deleted", err)
		}
	case <-time.After(time.Second):
		t.Fatal("brand delete deadlocked")
	}
}
