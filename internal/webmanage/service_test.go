//go:build !windows

// Author: yunnuo <ymz@ebox.vip>
// Description: Verify system service directory creation ignores restrictive umask for newly created paths while preserving existing directory modes.
package webmanage

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

func TestMkdirAllWithModeAppliesExplicitPermissionsUnderUmask077(t *testing.T) {
	root := t.TempDir()
	existing := filepath.Join(root, "existing")
	if err := os.Mkdir(existing, 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(existing, 0o750); err != nil {
		t.Fatal(err)
	}

	prevMask := syscall.Umask(0o077)
	t.Cleanup(func() { syscall.Umask(prevMask) })

	nested := filepath.Join(existing, "unicore", "services")
	if err := mkdirAllWithMode(nested, 0o755); err != nil {
		t.Fatal(err)
	}

	// Pre-existing directory keeps its original mode.
	existingInfo, err := os.Stat(existing)
	if err != nil {
		t.Fatal(err)
	}
	if got := existingInfo.Mode().Perm(); got != 0o750 {
		t.Fatalf("existing directory mode changed: got %04o, want 0750", got)
	}

	// Every newly created directory gets 0755 despite umask 077.
	for _, created := range []string{filepath.Join(existing, "unicore"), nested} {
		info, err := os.Stat(created)
		if err != nil {
			t.Fatal(err)
		}
		if got := info.Mode().Perm(); got != 0o755 {
			t.Fatalf("%s mode = %04o, want 0755", created, got)
		}
	}
}
