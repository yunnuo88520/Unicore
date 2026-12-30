// Author: yunnuo <ymz@ebox.vip>
// Description: Execute the real checker over small transitive Go dependency graphs.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestCLIOutboundClientAndForbiddenAssemblies(t *testing.T) {
	binary := filepath.Join(t.TempDir(), "check-boundaries")
	if runtime.GOOS == "windows" {
		binary += ".exe"
	}
	if out, err := exec.Command("go", "build", "-o", binary, ".").CombinedOutput(); err != nil {
		t.Fatalf("build checker: %v %s", err, out)
	}
	const app = "example.test/boundary"
	for _, tc := range []struct{ name, layer, dependency, forbidden string }{
		{"outbound client", "cli", "net/http", ""},
		{"application HTTP adapter", "cli", app + "/internal/adapter/http", app + "/internal/adapter/http"},
		{"platform identity", "cli", app + "/internal/platform", app + "/internal/platform"},
		{"SQL", "cli", "database/sql", "database/sql"},
		{"local SQL bootstrap", "cli", app + "/internal/bootstrap/local", app + "/internal/bootstrap/local"},
		{"Wails", "cli", "github.com/wailsapp/wails/v2", "github.com/wailsapp/wails/v2"},
		{"chi server router", "cli", "github.com/go-chi/chi/v5", "github.com/go-chi/chi/v5"},
		{"desktop production identity", "desktop", app + "/internal/platform", app + "/internal/platform"},
		{"domain HTTP", "domain", "net/http", "net/http"},
		{"usecase HTTP", "usecase", "net/http", "net/http"},
		{"module domain HTTP", "module-domain", "net/http", "net/http"},
		{"module usecase identity", "module-usecase", app + "/internal/platform", app + "/internal/platform"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			write := func(name, content string) {
				t.Helper()
				path := filepath.Join(dir, filepath.FromSlash(name))
				if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, []byte(content), 0600); err != nil {
					t.Fatal(err)
				}
			}
			write("go.mod", "module "+app+"\n\ngo 1.26.12\n")
			write("product.identity.json", "{}")
			for _, p := range []string{"internal/domain", "internal/usecase", "internal/bootstrap/local", "internal/bootstrap/filelocal", "internal/adapter/desktop", "internal/adapter/http", "internal/platform"} {
				write(p+"/fixture.go", "package fixture\n")
			}
			dep := tc.dependency
			if strings.HasPrefix(dep, "github.com/") {
				version := "v2.0.0"
				if strings.HasSuffix(dep, "/v5") {
					version = "v5.0.0"
				}
				write("go.mod", "module "+app+"\n\ngo 1.26.12\nrequire "+dep+" "+version+"\nreplace "+dep+" => ./external\n")
				write("external/go.mod", "module "+dep+"\n\ngo 1.26.12\n")
				write("external/fixture.go", "package fixture\n")
			}
			write("cmd/cli/main.go", "package main\nfunc main() {}\n")
			path := "internal/adapter/protocol/client.go"
			if tc.layer == "desktop" {
				write("cmd/desktop/main.go", "package main\nfunc main() {}\n")
				write("cmd/desktop/production.go", "//go:build desktop && production && updater\n\npackage main\nimport _ \""+app+"/internal/adapter/protocol\"\n")
			} else if tc.layer == "cli" {
				write("cmd/cli/main.go", "package main\nimport _ \""+app+"/internal/adapter/protocol\"\nfunc main() {}\n")
			} else {
				path = map[string]string{"domain": "internal/domain/fixture.go", "usecase": "internal/usecase/fixture.go", "module-domain": "internal/modules/demo/domain/fixture.go", "module-usecase": "internal/modules/demo/usecase/fixture.go"}[tc.layer]
			}
			write(path, "package fixture\nimport _ \""+dep+"\"\n")
			command := exec.Command(binary)
			if tc.layer == "desktop" {
				command.Args = append(command.Args, "--desktop")
			}
			command.Dir = dir
			out, err := command.CombinedOutput()
			if tc.forbidden == "" {
				if err != nil {
					t.Fatalf("client denied: %v %s", err, out)
				}
			} else if err == nil || !strings.Contains(string(out), "depends on forbidden package "+tc.forbidden) {
				t.Fatalf("expected boundary rejection %s: %v %s", tc.forbidden, err, out)
			}
		})
	}
	t.Run("disabled entries may be absent while domain boundaries remain enforced", func(t *testing.T) {
		dir := t.TempDir()
		write := func(path, text string) {
			t.Helper()
			full := filepath.Join(dir, path)
			if err := os.MkdirAll(filepath.Dir(full), 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(full, []byte(text), 0600); err != nil {
				t.Fatal(err)
			}
		}
		write("go.mod", "module example.test/selected\n\ngo 1.26.12\n")
		write("product.identity.json", `{"profiles":["web-platform"]}`)
		write("internal/domain/fixture.go", "package domain\n")
		write("internal/usecase/fixture.go", "package usecase\n")
		write("internal/bootstrap/filelocal/fixture.go", "package filelocal\n")
		run := func(args ...string) ([]byte, error) {
			command := exec.Command(binary, args...)
			command.Dir = dir
			return command.CombinedOutput()
		}
		if out, err := run(); err != nil {
			t.Fatalf("disabled entry required: %v %s", err, out)
		}
		if out, err := run("--desktop"); err != nil {
			t.Fatalf("disabled desktop required: %v %s", err, out)
		}
		write("internal/domain/fixture.go", "package domain\nimport _ \"net/http\"\n")
		if out, err := run(); err == nil || !strings.Contains(string(out), "depends on forbidden package net/http") {
			t.Fatalf("shared boundary skipped: %v %s", err, out)
		}
	})
	t.Run("unknown flag fails fast", func(t *testing.T) {
		out, err := exec.Command(binary, "--deskop").CombinedOutput()
		if err == nil || !strings.Contains(string(out), "usage:") {
			t.Fatalf("expected usage error for unknown flag: %v %s", err, out)
		}
	})
}

func TestDeclaredProfileValidation(t *testing.T) {
	for _, input := range []string{`{"profiles":[]}`, `{"profiles":null}`, `{"profiles":["cli","cli"]}`, `{"profiles":["web"]}`, `{"profiles":"cli"}`} {
		if _, err := readProfiles([]byte(input)); err == nil {
			t.Fatalf("accepted %s", input)
		}
	}
	for _, input := range []string{`{}`, `{"profiles":["web-platform"]}`, `{"profiles":["desktop"]}`} {
		if _, err := readProfiles([]byte(input)); err != nil {
			t.Fatal(err)
		}
	}
}
