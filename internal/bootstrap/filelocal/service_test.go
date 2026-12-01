// Author: yunnuo <ymz@ebox.vip>
// Description: Verifies standalone/desktop local upload policy overrides from startup configuration.
package filelocal

import (
	"context"
	"testing"
)

func TestLocalPolicyOverridesAndDefaults(t *testing.T) {
	ctx := context.Background()
	defaults := policy{}
	if v, err := defaults.Value(ctx, "storage.active"); err != nil || v != "local" {
		t.Fatalf("storage.active = %q, %v", v, err)
	}
	if v, err := defaults.Value(ctx, "storage.allowed_extensions"); err != nil || v != "" {
		t.Fatalf("default allowed_extensions = %q, %v", v, err)
	}
	if _, err := defaults.Value(ctx, "storage.max_size_mb"); err == nil {
		t.Fatal("expected fallback error when MaxSizeMB is zero")
	}

	custom := policy{config: Policy{MaxSizeMB: 2048, PartSizeMB: 16, AllowedExtensions: " .ISO , tar.gz\n"}}
	if v, err := custom.Value(ctx, "storage.max_size_mb"); err != nil || v != "2048" {
		t.Fatalf("custom max_size_mb = %q, %v", v, err)
	}
	if v, err := custom.Value(ctx, "storage.part_size_mb"); err != nil || v != "16" {
		t.Fatalf("custom part_size_mb = %q, %v", v, err)
	}
	if v, err := custom.Value(ctx, "storage.allowed_extensions"); err != nil || v != "iso\ntar.gz" {
		t.Fatalf("custom allowed_extensions = %q, %v", v, err)
	}
}
