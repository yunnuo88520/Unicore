// Author: yunnuo <ymz@ebox.vip>
// Description: Registration guards, manifest gating and stable aggregation of module metadata.
package module

import (
	"context"
	"errors"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/notify"
	"github.com/yunnuo/unicore/internal/notifycontent"
	"github.com/yunnuo/unicore/internal/settings"
)

func reset(t *testing.T) {
	t.Helper()
	original := map[string]Module{}
	for slug, item := range modules {
		original[slug] = item
	}
	t.Cleanup(func() {
		mu.Lock()
		modules = original
		mu.Unlock()
	})
	mu.Lock()
	modules = map[string]Module{}
	mu.Unlock()
}

func sample(slug string) Module {
	return Module{
		Slug: slug, Title: "标题", Icon: "NotebookPen", Enabled: true,
		Permissions: []contracts.PermissionDefinition{{ID: slug + ":access", Name: "访问", Group: "业务权限", Assignable: true}},
		Navigation:  []contracts.NavigationPage{{ID: slug, Surfaces: []string{"user"}, Permission: slug + ":access"}},
		Executors:   []Executor{{Key: slug + ".tick", Description: "演示", Fn: func(context.Context) error { return nil }}},
	}
}

func TestRegisterAndAggregate(t *testing.T) {
	reset(t)
	// Aggregate over injected modules; Register's manifest gate is covered below.
	mu.Lock()
	modules["zeta"] = sample("zeta")
	modules["alpha"] = Module{Slug: "alpha"}
	mu.Unlock()
	items := All()
	if len(items) != 2 || items[0].Slug != "alpha" || items[1].Slug != "zeta" {
		t.Fatalf("unstable order: %v", items)
	}
	permissions := Permissions()
	if len(permissions) != 1 || permissions[0].ID != "zeta:access" {
		t.Fatalf("permission aggregation: %v", permissions)
	}
	pages := NavigationPages()
	if len(pages) != 1 || pages[0].ID != "zeta" {
		t.Fatalf("navigation aggregation: %v", pages)
	}
	executor, ok := FindExecutor("zeta.tick")
	if !ok || executor.Key != "zeta.tick" {
		t.Fatalf("executor lookup: %v %v", executor, ok)
	}
	if _, ok = FindExecutor("missing.tick"); ok {
		t.Fatal("unknown executor resolved")
	}
}

func TestRegisterGuards(t *testing.T) {
	reset(t)
	item := sample("notes")
	item.Edition = "notes"
	Register(item)
	// Duplicate registration is idempotent, so fixture setups stay composable.
	Register(Module{Slug: "notes", Edition: "notes", Title: "我的笔记"})
	if items := All(); len(items) != 1 || items[0].Title != "标题" {
		t.Fatalf("duplicate registration changed state: %v", items)
	}
}

func TestRegisterRequiresManifest(t *testing.T) {
	reset(t)
	defer func() {
		if recovered := recover(); recovered == nil {
			t.Fatal("undeclared slug accepted")
		}
	}()
	Register(sample("license"))
}

func TestRegisterEditionMustMatchManifest(t *testing.T) {
	reset(t)
	defer func() {
		if recovered := recover(); recovered == nil {
			t.Fatal("edition mismatch accepted")
		}
	}()
	Register(Module{Slug: "notes", Edition: "wrong"})
}

func TestManifestDeclarations(t *testing.T) {
	if _, ok := manifest["notes"]; !ok {
		t.Fatal("reference module notes missing from manifest")
	}
	for slug, entry := range manifest {
		if slug != entry.Slug {
			t.Fatalf("manifest key mismatch: %q vs %q", slug, entry.Slug)
		}
	}
	if len(Manifest()) == 0 {
		t.Fatal("manifest order view is empty")
	}
	_ = errors.Is
}

func TestModuleSettingsAndNotificationContributions(t *testing.T) {
	reset(t)
	item := sample("notes")
	item.Edition = "notes"
	item.Settings = []settings.GroupDefinition{{ID: "module_test", Label: "模块设置", LabelEN: "Module settings", Fields: []settings.FieldDefinition{{Key: "module_test.enabled", Type: "boolean", Label: "启用", LabelEN: "Enabled", Default: "true"}}}}
	item.NotificationTypes = []notify.Definition{{Type: "report_ready", TitleZh: "报表完成", TitleEn: "Report ready"}}
	item.NotificationEvents = []notifycontent.Definition{{ID: "module_report_ready", Label: "模块报表完成", LabelEN: "Module report ready", Description: "模块报表已生成。", DescriptionEN: "A module report is ready.", Template: contracts.NotifyTemplate{Title: "Report ready", Body: "{{site_name}}"}}}
	item.NotificationEvents[0].Inbox = true
	Register(item)
	Register(item) // The composition root may be initialized twice in tests.
	if settings.Defaults("web-platform")["module_test.enabled"] != "true" {
		t.Fatal("module settings were not registered")
	}
	if types := NotificationTypes(); len(types) != 2 || types[0].Type != "report_ready" || types[1].Type != "module_report_ready" {
		t.Fatal("module types were not aggregated")
	}
	if _, ok := notifycontent.DefinitionFor("module_report_ready"); !ok {
		t.Fatal("module external event was not registered")
	}
	mu.Lock()
	delete(modules, "notes")
	mu.Unlock()
	disabled := sample("notes")
	disabled.Edition = "notes"
	disabled.Enabled = false
	disabled.Settings = []settings.GroupDefinition{{ID: "disabled_test", Label: "禁用设置", LabelEN: "Disabled settings", Fields: []settings.FieldDefinition{{Key: "disabled_test.enabled", Type: "boolean", Label: "启用", LabelEN: "Enabled", Default: "true"}}}}
	disabled.NotificationTypes = item.NotificationTypes
	Register(disabled)
	if len(NotificationTypes()) != 0 || settings.Defaults("web-platform")["disabled_test.enabled"] != "" {
		t.Fatal("disabled module contributed notification types")
	}
}

func TestModuleRoleDefinitions(t *testing.T) {
	reset(t)
	item := sample("notes")
	item.Edition = "notes"
	item.Roles = []RoleDefinition{{
		ID: "dept_admin", Name: "部门管理员", Description: "管理部门资源",
		Realm: "user", DataScope: "dept_and_below", Sort: 5,
		Permissions: []string{"notes:access"},
	}}
	Register(item)
	Register(item) // The composition root may be initialized twice in tests.
	definitions := RoleDefinitions()
	if len(definitions) != 1 || definitions[0].ID != "dept_admin" || definitions[0].DataScope != "dept_and_below" {
		t.Fatalf("role aggregation: %v", definitions)
	}
	// Two enabled modules claiming one stable id would make seeding
	// order-dependent: the registration re-scan refuses the collision.
	mu.Lock()
	modules["other"] = Module{Slug: "other", Enabled: true, Roles: []RoleDefinition{{ID: "dept_admin", Name: "重复"}}}
	mu.Unlock()
	defer func() {
		if recovered := recover(); recovered == nil {
			t.Fatal("cross-module role id collision accepted")
		}
	}()
	Register(Module{Slug: "notes", Edition: "notes", Title: "我的笔记"})
}

func TestModuleRoleDefinitionGuards(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*RoleDefinition)
	}{
		{"uppercase id", func(d *RoleDefinition) { d.ID = "DeptAdmin" }},
		{"reserved id", func(d *RoleDefinition) { d.ID = "user" }},
		{"empty name", func(d *RoleDefinition) { d.Name = " " }},
		{"invalid code", func(d *RoleDefinition) { d.Code = "bad code" }},
		{"unknown realm", func(d *RoleDefinition) { d.Realm = "guest" }},
		{"custom scope", func(d *RoleDefinition) { d.DataScope = "custom" }},
		{"negative sort", func(d *RoleDefinition) { d.Sort = -1 }},
		{"empty permission", func(d *RoleDefinition) { d.Permissions = []string{" "} }},
		{"duplicate permission", func(d *RoleDefinition) { d.Permissions = []string{"notes:access", "notes:access"} }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reset(t)
			item := sample("notes")
			item.Edition = "notes"
			definition := RoleDefinition{ID: "dept_admin", Name: "部门管理员", Permissions: []string{"notes:access"}}
			tc.mutate(&definition)
			item.Roles = []RoleDefinition{definition}
			defer func() {
				if recovered := recover(); recovered == nil {
					t.Fatal("invalid role definition accepted")
				}
			}()
			Register(item)
		})
	}
}
