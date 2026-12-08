// Author: yunnuo <ymz@ebox.vip>
// Description: Registered page facts and the frontend-isomorphic default navigation tree.
package platform

import (
	"sort"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/module"
)

// NavigationPages mirrors the shared page registry: every page the frontend
// registers (routes.ts minus not-found) with its presentation group and
// surface availability. Backend authorization stays authoritative. The
// personal center keeps no navigation presence: its four surfaces moved into
// the account menus' settings modal, so no personal-group page is seeded.
var baseNavigationPages = []contracts.NavigationPage{
	{ID: "access-tokens", Surfaces: []string{"administrator"}, Permission: "tokens:read", Group: "administration"},
	{ID: "overview", Surfaces: []string{"user", "administrator"}},
	{ID: "announcements", Surfaces: []string{"administrator"}, Permission: "announcements:read"},
	{ID: "site", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "files", Surfaces: []string{"administrator"}, Permission: "storage:read", Group: "system"},
	{ID: "storage", Surfaces: []string{"administrator"}, Permission: "storage:read", Group: "system"},
	{ID: "account-policy", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "mail", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "mail-templates", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "notification-channels", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "notification-templates", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "system-notifications", Surfaces: []string{"administrator"}, Permission: "settings:read", Group: "system"},
	{ID: "logs", Surfaces: []string{"administrator"}, Permission: "logs:read", Group: "system"},
	{ID: "edition", Surfaces: []string{"administrator"}, Permission: "updates:read", Group: "system"},
	{ID: "monitor", Surfaces: []string{"administrator"}, Permission: "monitor:read", Group: "monitor"},
	{ID: "monitor-services", Surfaces: []string{"administrator"}, Permission: "monitor:read", Group: "monitor"},
	{ID: "monitor-resources", Surfaces: []string{"administrator"}, Permission: "monitor:read", Group: "monitor"},
	{ID: "monitor-events", Surfaces: []string{"administrator"}, Permission: "monitor:read", Group: "monitor"},
	{ID: "ai-access", Surfaces: []string{"administrator"}, Permission: "mcp:read", Group: "ai"},
	{ID: "ai-tools", Surfaces: []string{"administrator"}, Permission: "mcp:read", Group: "ai"},
	{ID: "ai-calls", Surfaces: []string{"administrator"}, Permission: "mcp:logs:read", Group: "ai"},
	{ID: "ai-oauth", Surfaces: []string{"administrator"}, Permission: "mcp:clients:read", Group: "ai"},
	{ID: "users", Surfaces: []string{"administrator"}, Permission: "users:read", Group: "administration"},
	{ID: "roles", Surfaces: []string{"administrator"}, Permission: "roles:read", Group: "administration"},
	{ID: "departments", Surfaces: []string{"administrator"}, Permission: "departments:read", Group: "administration"},
	{ID: "posts", Surfaces: []string{"administrator"}, Permission: "posts:read", Group: "administration"},
	{ID: "menus", Surfaces: []string{"administrator"}, Permission: "menus:write", Group: "administration"},
	{ID: "dictionaries", Surfaces: []string{"administrator"}, Permission: "dictionaries:read", Group: "administration"},
	{ID: "tasks", Surfaces: []string{"administrator"}, Permission: "tasks:read", Group: "administration"},
}

// NavigationPages aggregates built-in pages with registered module contributions.
func NavigationPages() []contracts.NavigationPage {
	return append(append([]contracts.NavigationPage{}, baseNavigationPages...), module.NavigationPages()...)
}

// defaultPageOrder mirrors packages/web-ui/src/navigation.ts defaultPageOrder:
// the shared stable display order both seeds and editors rely on.
var defaultPageOrder = []string{
	"overview", "users", "roles", "departments", "posts", "menus", "dictionaries",
	"announcements", "tasks", "site", "storage", "files", "account-policy", "mail", "mail-templates",
	"notification-channels", "notification-templates", "system-notifications", "logs", "edition", "access-tokens",
	"monitor", "monitor-services", "monitor-resources", "monitor-events",
	"ai-access", "ai-tools", "ai-calls", "ai-oauth",
}

// navigationRank is the shared defaultRank: builtins keep the stable table
// order, module pages sort after them by their declared Order, unregistered
// pages sort last.
func navigationRank(id string) int {
	for index, candidate := range defaultPageOrder {
		if candidate == id {
			return index
		}
	}
	rank := len(defaultPageOrder)
	for _, item := range module.All() {
		for _, page := range item.Navigation {
			if page.ID == id {
				return rank + item.Order
			}
		}
	}
	return rank + 1000
}

// navigationIcon resolves built-in icons first, then module-declared icons.
func navigationIcon(id string) string {
	if icon, ok := navigationIcons[id]; ok {
		return icon
	}
	for _, item := range module.All() {
		for _, page := range item.Navigation {
			if page.ID == id {
				return item.Icon
			}
		}
	}
	return ""
}

// navigationIcons mirrors the frontend defaultIcons table so a seeded tree and
// a client-computed default render identically.
var navigationIcons = map[string]string{
	"overview": "LayoutDashboard", "site": "Settings2", "storage": "Cloud", "files": "Files",
	"users": "UserRound", "administrators": "UserCog", "announcements": "Megaphone", "account-policy": "ShieldCheck", "mail": "Mail", "mail-templates": "Mail",
	"notification-channels": "Webhook", "notification-templates": "FileText", "system-notifications": "Bell", "logs": "ScrollText", "edition": "PackageCheck",
	"roles": "ShieldCheck", "departments": "Network", "tasks": "ListChecks", "menus": "LayoutDashboard", "dictionaries": "FileText", "posts": "UserCog",
	"access-tokens": "ShieldCheck",
	"monitor":       "Activity", "monitor-services": "Radar", "monitor-resources": "Cpu", "monitor-events": "ScrollText",
	"ai-access": "Bot", "ai-tools": "Wrench", "ai-calls": "ScrollText", "ai-oauth": "Webhook",
	// Seeded directories carry the same icons as the frontend defaultNavigation.
	"administration": "Users", "monitor-center": "Activity", "ai-management": "Bot",
}

func NavigationPage(id, surface string) (contracts.NavigationPage, bool) {
	for _, p := range NavigationPages() {
		if p.ID == id {
			for _, s := range p.Surfaces {
				if s == surface {
					return p, true
				}
			}
		}
	}
	return contracts.NavigationPage{}, false
}

// DefaultNavigation seeds exactly the frontend defaultNavigation model
// (packages/web-ui/src/navigation.ts): one shared tree — sections and nodes
// declare which workspaces they render in, node ids are global, and the
// three grant namespaces (menus, actions, operations) stay independent.
// Page labels stay empty strings on purpose — display names fall back to the
// frontend route registry, and only operator overrides are ever persisted.
func DefaultNavigation() contracts.Navigation {
	result := contracts.Navigation{
		Version: 0,
		Sections: []contracts.NavigationSection{
			{ID: "business", Surfaces: []string{"user", "administrator"}, Sort: 10, Visible: true, ShowTitle: true},
			{ID: "system", Surfaces: []string{"administrator"}, Sort: 30, Visible: true, ShowTitle: true},
		},
		Nodes: []contracts.NavigationNode{},
	}
	// The three directories mirror the console layout: the system region keeps
	// 系统设置 with the console pages, 超级管理员 hosting the administration
	// pages, and 运行监控 (super-only) last in the region. The personal center
	// stays out of the tree: it opens from the account menus' settings modal.
	directory := func(id, section string, sort int, surfaces []string) {
		result.Nodes = append(result.Nodes, contracts.NavigationNode{ID: id, SectionID: section, Surfaces: surfaces, Type: "directory", Icon: navigationIcon(id),
			Sort: sort, Visible: true, OpenMode: "same_tab", OperationIds: []string{}})
	}
	directory("administration", "system", 20, []string{"administrator"})
	directory("settings", "system", 10, []string{"administrator"})
	directory("monitor-center", "system", 25, []string{"administrator"})
	directory("ai-management", "system", 30, []string{"administrator"})
	for _, page := range NavigationPages() {
		section := "business"
		var parent string
		switch page.Group {
		case "system":
			section = "system"
			parent = "settings"
		case "administration":
			section = "system"
			parent = "administration"
		case "monitor":
			section = "system"
			parent = "monitor-center"
		case "ai":
			section = "system"
			parent = "ai-management"
		}
		sort := navigationRank(page.ID) * 10
		if page.ID == "files" {
			section, parent, sort = "system", "", 27
		}
		node := contracts.NavigationNode{
			ID: page.ID, SectionID: section, Surfaces: append([]string{}, page.Surfaces...), Type: "page", RouteID: &page.ID,
			Sort: sort, Visible: true, OpenMode: "same_tab", OperationIds: []string{},
		}
		if icon, ok := navigationIcons[page.ID]; ok {
			node.Icon = icon
		} else {
			node.Icon = "Circle"
		}
		if parent != "" {
			node.ParentID = &parent
		}
		result.Nodes = append(result.Nodes, node)
	}
	result.Nodes = append(result.Nodes, DefaultActions(result)...)
	return result
}

// WorkspaceHome resolves the signed-in landing path for one projected
// workspace: the first page in rendered navigation order (sections, then tree
// depth with siblings ordered by sort and id) that survives the NavigationFor
// projection and the same page-level upper bounds the shared frontend route
// guard applies — super-only pages, capability-bound pages and page permission
// points. An empty result means the account can open no registered page at
// all; the workspace shell must then present its no-access terminal state
// with a logout exit instead of a dead-end denial. The frontend re-checks
// page access before redirecting, so residual registry drift degrades to the
// terminal state rather than a redirect loop.
func WorkspaceHome(projected contracts.Navigation, user contracts.User, surface string, capabilities contracts.Capabilities) string {
	super := IsSuper(user)
	sectionSort := map[string]int{}
	for _, section := range projected.Sections {
		sectionSort[section.ID] = section.Sort
	}
	byID := map[string]contracts.NavigationNode{}
	for _, node := range projected.Nodes {
		byID[node.ID] = node
	}
	// Mirror the shared tree renderer: siblings sort by (sort, id) and a page
	// inherits its ancestors' position, so the first hit matches what the
	// sidebar would show first.
	children := map[string][]contracts.NavigationNode{}
	roots := map[string]bool{}
	for _, node := range projected.Nodes {
		parent := ""
		if node.ParentID != nil {
			parent = *node.ParentID
		}
		if parent == "" || byID[parent].ID != parent || byID[parent].SectionID != node.SectionID {
			roots[node.ID] = true
			continue
		}
		children[parent] = append(children[parent], node)
	}
	order := func(nodes []contracts.NavigationNode) {
		sort.Slice(nodes, func(i, j int) bool {
			if nodes[i].Sort != nodes[j].Sort {
				return nodes[i].Sort < nodes[j].Sort
			}
			return nodes[i].ID < nodes[j].ID
		})
	}
	for _, kids := range children {
		order(kids)
	}
	sectionIDs := make([]string, 0, len(projected.Sections))
	for _, section := range projected.Sections {
		sectionIDs = append(sectionIDs, section.ID)
	}
	sort.Slice(sectionIDs, func(i, j int) bool {
		if sectionSort[sectionIDs[i]] != sectionSort[sectionIDs[j]] {
			return sectionSort[sectionIDs[i]] < sectionSort[sectionIDs[j]]
		}
		return sectionIDs[i] < sectionIDs[j]
	})
	openable := func(node contracts.NavigationNode) (string, bool) {
		if node.Type != "page" || node.RouteID == nil || *node.RouteID == "" || !node.Visible || node.Disabled {
			return "", false
		}
		id := *node.RouteID
		page, registered := NavigationPage(id, surface)
		if !registered {
			return "", false
		}
		switch id {
		case "files", "access-tokens":
			if !super {
				return "", false
			}
		case "edition":
			if !super || (!capabilities.Updater && !capabilities.License) {
				return "", false
			}
		case "site":
			if !capabilities.Settings {
				return "", false
			}
		case "notes", "note-management":
			if !capabilities.Features["notes"] {
				return "", false
			}
		}
		if page.Permission != "" && !super && !Has(user, page.Permission) {
			return "", false
		}
		return id, true
	}
	var visit func(node contracts.NavigationNode) string
	visit = func(node contracts.NavigationNode) string {
		// Actions retain structural ancestors in the projection. Their presence
		// does not grant a page or directory: every rendered level still needs
		// its own menu grant before it or its descendants can be a landing.
		if !node.Visible || node.Disabled || !contains(node.Surfaces, surface) || node.Type == "action" ||
			(!super && (user.MenuIds == nil || !contains(*user.MenuIds, node.ID))) {
			return ""
		}
		if id, ok := openable(node); ok {
			if id == "overview" {
				return "/"
			}
			return "/" + id
		}
		for _, kid := range children[node.ID] {
			if hit := visit(kid); hit != "" {
				return hit
			}
		}
		return ""
	}
	for _, sectionID := range sectionIDs {
		sectionRoots := []contracts.NavigationNode{}
		for _, node := range projected.Nodes {
			if roots[node.ID] && node.SectionID == sectionID && text(node.ParentID) == "" {
				sectionRoots = append(sectionRoots, node)
			}
		}
		order(sectionRoots)
		for _, node := range sectionRoots {
			if hit := visit(node); hit != "" {
				return hit
			}
		}
	}
	return ""
}

func contains(ids []string, id string) bool {
	for _, v := range ids {
		if v == id {
			return true
		}
	}
	return false
}

func text(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// NavigationFor projects one workspace from the shared tree for one user:
// sections and nodes must declare the requested surface, hidden or disabled
// ancestors suppress their descendants, and a super administrator always keeps
// a recovery entry to the menu editor so a broken tree stays repairable.
func NavigationFor(n contracts.Navigation, user contracts.User, surface string) contracts.Navigation {
	result := contracts.Navigation{Version: n.Version, Sections: []contracts.NavigationSection{}, Nodes: []contracts.NavigationNode{}}
	sections := map[string]bool{}
	for _, s := range n.Sections {
		if s.Visible && contains(s.Surfaces, surface) {
			sections[s.ID] = true
			result.Sections = append(result.Sections, s)
		}
	}
	// Resolve parents strictly inside the projected workspace.
	nodes := map[string]contracts.NavigationNode{}
	eligible := func(node contracts.NavigationNode) bool {
		if !sections[node.SectionID] || !contains(node.Surfaces, surface) {
			return false
		}
		if node.Type == "page" {
			_, registered := NavigationPage(text(node.RouteID), surface)
			return registered
		}
		return true
	}
	for _, node := range n.Nodes {
		if eligible(node) {
			nodes[node.ID] = node
		}
	}
	allowed := func(node contracts.NavigationNode) bool {
		if !node.Visible || node.Disabled {
			return false
		}
		if IsSuper(user) {
			return true
		}
		if node.Type == "page" && text(node.RouteID) == "files" {
			return false
		}
		if node.Type == "action" {
			if !Has(user, text(node.Permission)) {
				return false
			}
			for _, id := range node.OperationIds {
				if !OperationAllowed(user, id) {
					return false
				}
			}
			return user.ActionIds != nil && contains(*user.ActionIds, node.ID)
		}
		return user.MenuIds != nil && contains(*user.MenuIds, node.ID)
	}
	projected := map[string]bool{}
	for _, node := range n.Nodes {
		if !eligible(node) || !allowed(node) {
			continue
		}
		valid := true
		current := node
		ancestors := []contracts.NavigationNode{}
		seen := map[string]bool{node.ID: true}
		for current.ParentID != nil && *current.ParentID != "" {
			parent, ok := nodes[*current.ParentID]
			if !ok || seen[parent.ID] || parent.SectionID != node.SectionID || !parent.Visible || parent.Disabled || (node.Type != "action" && !allowed(parent)) {
				valid = false
				break
			}
			seen[parent.ID] = true
			ancestors = append(ancestors, parent)
			current = parent
		}
		if valid {
			if !projected[node.ID] {
				result.Nodes = append(result.Nodes, node)
				projected[node.ID] = true
			}
			// Structural ancestors do not implicitly grant their menus.
			if node.Type == "action" {
				for _, parent := range ancestors {
					if !projected[parent.ID] {
						result.Nodes = append(result.Nodes, parent)
						projected[parent.ID] = true
					}
				}
			}
		}
	}
	if surface == "administrator" && IsSuper(user) {
		found := false
		for _, node := range result.Nodes {
			if node.RouteID != nil && *node.RouteID == "menus" {
				found = true
			}
		}
		if !found {
			result.Sections = append(result.Sections, contracts.NavigationSection{ID: "recovery", Surfaces: []string{"administrator"}, Sort: 40, Visible: true, ShowTitle: true})
			route := "menus"
			result.Nodes = append(result.Nodes, contracts.NavigationNode{ID: "menus", SectionID: "recovery", Surfaces: []string{"administrator"}, Type: "page", RouteID: &route, Visible: true, OpenMode: "same_tab", OperationIds: []string{}})
		}
	}
	return result
}
