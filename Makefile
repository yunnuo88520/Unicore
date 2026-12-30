# Author: yunnuo <ymz@ebox.vip>
SHELL := /bin/sh
override VERSION := $(shell cat VERSION)
COMMIT := $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)
BUILD_TIME := $(shell date -u +%Y-%m-%dT%H:%M:%SZ)
FEATURE_LICENSE ?= false
FEATURE_UPDATER ?= true
FEATURE_NOTES ?= true
RELEASE_TARGETS ?= linux/amd64,linux/arm64,darwin/amd64,darwin/arm64,windows/amd64,windows/arm64
RELEASE_PROFILES ?= $(shell node --input-type=module -e 'import {loadIdentity,profilePlan} from "./scripts/product-identity.mjs"; console.log(profilePlan(loadIdentity()).release_profiles)')
export FEATURE_LICENSE FEATURE_UPDATER FEATURE_NOTES
export RELEASE_TARGETS RELEASE_PROFILES
# Use the same validated defaults and omission tags as Vite and release tooling.
FEATURE_TAGS = $(shell node scripts/build-features.mjs --tags)
GO_MODULE := $(shell node -p "JSON.parse(require('fs').readFileSync('product.identity.json','utf8')).go.module")
CLI_COMMAND := $(shell node -p "JSON.parse(require('fs').readFileSync('product.identity.json','utf8')).cli.command")
OPS_COMMAND := $(shell node -p "JSON.parse(require('fs').readFileSync('product.identity.json','utf8')).cli.opsCommand")
LDFLAGS := -X $(GO_MODULE)/internal/buildinfo.Version=$(VERSION) -X $(GO_MODULE)/internal/buildinfo.Commit=$(COMMIT) -X $(GO_MODULE)/internal/buildinfo.BuildTime=$(BUILD_TIME)
# go build -o keeps the literal name, so Windows host builds must add .exe
# themselves or the produced binaries are not executable from cmd.exe.
EXE_SUFFIX := $(if $(filter Windows_NT,$(OS)),.exe,)

.PHONY: install dev dev-web dev-server dev-desktop dev-cli generate docs wiki wiki-publish test test-gen test-go test-web test-e2e test-features test-notes test-mcp build-web build-cli build-desktop build-all build-ops doctor dev-deps-up dev-deps-down release package package-desktop version docker-build compose-up compose-down test-deploy test-upgrade check-features audit
install:
	pnpm install --frozen-lockfile
	go mod download
dev:
	node scripts/dev.mjs
dev-web:
	pnpm --filter @unicore/web dev
dev-server: check-features
	pnpm version:sync
	go run -tags '$(FEATURE_TAGS)' ./cmd/server
dev-desktop: check-features
	pnpm design:generate
	cd cmd/desktop && wails dev -tags 'desktop,$(FEATURE_TAGS)'
dev-cli:
	go run ./cmd/cli $(ARGS)
generate:
	node scripts/update-history.mjs
	pnpm design:generate
	pnpm generate:migrations
docs: generate
	pnpm ai:context
	pnpm wiki:generate
	@if [ -f website/prepare.mjs ]; then node website/prepare.mjs; fi
wiki:
	pnpm wiki:generate
wiki-publish:
	pnpm wiki:publish
test: test-gen test-go test-web
test-gen:
	node scripts/update-history.mjs --check
	pnpm check:version
	pnpm check:release-notes
	node scripts/test-version.mjs
	pnpm test:tooling
	pnpm check:migrations
	pnpm test:migrations
	node scripts/build-features.mjs
	pnpm check:docs
	pnpm check:design
	pnpm check:residuals
	pnpm check:i18n
	pnpm check:contracts
	pnpm check:authors
	go run ./scripts/check-boundaries
test-go:
	go vet ./...
	go test -race ./...
	go test -race -tags updater ./cmd/server ./internal/adapter/http ./internal/adapter/desktop
	go test -race -tags no_notes ./internal/modules/notes ./internal/modules/notes/desktop ./migrations/runner ./internal/adapter/http -run 'TestNotesEdition|TestAPIRoutesMatchContract'
test-web:
	node scripts/build-features.mjs
	pnpm typecheck
	pnpm test
audit:
	pnpm audit:deps
test-e2e: build-web
	pnpm test:e2e
test-notes:
	pnpm test:notes
test-mcp:
	go test -race ./internal/mcp ./internal/platform/mcpauth ./internal/adapter/mcp ./internal/adapter/storage/platformsql -run 'TestMCP|TestBaseline|TestRegistry|TestFingerprint|TestPrincipal|TestAuthorize|TestSuperAdmin|TestAuthorization|TestScope|TestOrigin|TestLimits|TestLanguage|TestProtocol|TestClientIdentity'
	go test -race ./internal/adapter/http -run TestMCPProtocolInteropOverHTTP
test-features:
	pnpm test:features
check-features:
	node scripts/build-features.mjs
build-web: check-features
	pnpm --filter @unicore/web build
	go build -trimpath -tags '$(FEATURE_TAGS)' -ldflags '$(LDFLAGS)' -o build/bin/server$(EXE_SUFFIX) ./cmd/server
build-cli:
	pnpm design:generate
	go build -trimpath -ldflags '$(LDFLAGS)' -o build/bin/$(CLI_COMMAND)$(EXE_SUFFIX) ./cmd/cli
build-desktop: check-features
	pnpm design:generate
	cd cmd/desktop && wails build -tags 'desktop,$(FEATURE_TAGS)' -ldflags '$(LDFLAGS)'
	pnpm check:native --bundle
build-ops:
	go build -trimpath -ldflags '$(LDFLAGS)' -o build/bin/$(OPS_COMMAND)$(EXE_SUFFIX) ./cmd/ops
build-all: build-web build-cli build-ops build-desktop
doctor:
	node scripts/doctor.mjs $(ARGS)
dev-deps-up:
	docker compose -f deploy/docker/compose.dev.yaml up -d --wait $(SERVICES)
dev-deps-down:
	docker compose -f deploy/docker/compose.dev.yaml down
release:
	node scripts/release.mjs
package:
	node scripts/release.mjs
package-desktop:
	node scripts/release-assets.mjs desktop
version:
	node scripts/version.mjs --release '$(NEW_VERSION)'
	$(MAKE) docs
docker-build:
	node scripts/container.mjs build
compose-up:
	node scripts/container.mjs up
compose-down:
	node scripts/container.mjs down
test-upgrade:
	UPGRADE_FROM_REF='$(FROM_REF)' node scripts/test-upgrade.mjs
test-deploy:
	node scripts/test-deployment.mjs

# Native credentials are optional for previews; required mode fails closed.
sign-desktop:
	node scripts/platform-sign.mjs
