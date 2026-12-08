// Author: yunnuo <ymz@ebox.vip>
// Description: WorkspaceHome landing resolution: grant-driven ordering, page upper bounds and the empty-result terminal contract.
package platform

import (
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
)

func pageNode(id, section string, sort int, surfaces ...string) contracts.NavigationNode {
	route := id
	return contracts.NavigationNode{ID: id, SectionID: section, Surfaces: surfaces, Type: "page", RouteID: &route, Sort: sort, Visible: true, OpenMode: "same_tab", OperationIds: []string{}}
}

func directoryNode(id, section string, sort int, surfaces ...string) contracts.NavigationNode {
	return contracts.NavigationNode{ID: id, SectionID: section, Surfaces: surfaces, Type: "directory", Sort: sort, Visible: true, OpenMode: "same_tab", OperationIds: []string{}}
}

func parentOf(id string) *string { return &id }

func homePerm(value string) *string { return &value }

func homeNavigation() contracts.Navigation {
	overview := pageNode("overview", "business", 10, "user", "administrator")
	notes := pageNode("notes", "business", 20, "user")
	notes.Permission = nil
	administration := directoryNode("administration", "system", 20, "administrator")
	users := pageNode("users", "system", 10, "administrator")
	users.Permission = &users.ID
	users.ParentID = parentOf("administration")
	users.Permission = homePerm("users:read")
	edition := pageNode("edition", "system", 20, "administrator")
	edition.Permission = homePerm("updates:read")
	edition.ParentID = parentOf("administration")
	files := pageNode("files", "system", 27, "administrator")
	files.Permission = homePerm("storage:read")
	return contracts.Navigation{
		Version: 1,
		Sections: []contracts.NavigationSection{
			{ID: "business", Surfaces: []string{"user", "administrator"}, Sort: 10, Visible: true, ShowTitle: true},
			{ID: "system", Surfaces: []string{"administrator"}, Sort: 30, Visible: true, ShowTitle: true},
		},
		Nodes: []contracts.NavigationNode{overview, notes, administration, users, edition, files},
	}
}

func TestWorkspaceHomeLandsOnFirstGrantedPage(t *testing.T) {
	seed := homeNavigation()
	// A member granted overview keeps the workspace root.
	member := contracts.User{Roles: []string{"user"}, Permissions: []string{}, MenuIds: &[]string{"overview"}}
	if home := WorkspaceHome(NavigationFor(seed, member, "user"), member, "user", contracts.Capabilities{}); home != "/" {
		t.Fatal("overview grant must land on the workspace root", home)
	}
	// Unregistered module contributions never become a landing: the notes page
	// is absent from the platform-only registration in this test binary.
	moduleMember := contracts.User{Roles: []string{"user"}, Permissions: []string{}, MenuIds: &[]string{"notes"}}
	if home := WorkspaceHome(NavigationFor(seed, moduleMember, "user"), moduleMember, "user", contracts.Capabilities{Features: map[string]bool{"notes": true}}); home != "" {
		t.Fatal("unregistered pages must not resolve a landing", home)
	}
}

func TestWorkspaceHomeDoesNotGrantStructuralActionAncestors(t *testing.T) {
	for _, ancestor := range []string{"overview", "users"} {
		t.Run(ancestor, func(t *testing.T) {
			seed := homeNavigation()
			surface := "administrator"
			action := contracts.NavigationNode{ID: "action-only", SectionID: "system", Surfaces: []string{surface}, Type: "action", ParentID: parentOf(ancestor), Visible: true, Permission: homePerm("users:read"), OperationIds: []string{}}
			if ancestor == "overview" {
				action.SectionID = "business"
			}
			seed.Nodes = append(seed.Nodes, action)
			user := contracts.User{Roles: []string{"ops"}, Permissions: []string{"users:read", "announcements:read"}, MenuIds: &[]string{"users"}, ActionIds: &[]string{action.ID}}
			projected := NavigationFor(seed, user, surface)
			wantNodes := 3
			if ancestor == "overview" {
				wantNodes = 2
			}
			if len(projected.Nodes) != wantNodes {
				t.Fatal("fixture must retain the granted action and its structural ancestor", projected.Nodes)
			}
			if home := WorkspaceHome(projected, user, surface, contracts.Capabilities{}); home != "" {
				t.Fatal("an action must not authorize its page or directory ancestor", home)
			}
			// A stale structural candidate must not mask a later granted page.
			seed.Nodes = append(seed.Nodes, pageNode("announcements", "system", 100, surface))
			*user.MenuIds = append(*user.MenuIds, "announcements")
			if home := WorkspaceHome(NavigationFor(seed, user, surface), user, surface, contracts.Capabilities{}); home != "/announcements" {
				t.Fatal("landing must continue to the next granted page", home)
			}
		})
	}
}

func TestWorkspaceHomePreservesSuperOnlyRoutes(t *testing.T) {
	super := contracts.User{Roles: []string{"super_admin"}}
	for _, id := range []string{"files", "access-tokens"} {
		t.Run(id, func(t *testing.T) {
			nav := homeNavigation()
			nav.Nodes = []contracts.NavigationNode{pageNode(id, "system", 10, "administrator")}
			if home := WorkspaceHome(NavigationFor(nav, super, "administrator"), super, "administrator", contracts.Capabilities{}); home != "/"+id {
				t.Fatal("super-only pages must retain their registered route", home)
			}
		})
	}
}

func TestWorkspaceHomeEmptyMeansTerminalState(t *testing.T) {
	seed := homeNavigation()
	// Zero menu grants resolve to no landing at all: the shell shows the
	// no-access terminal state with a logout exit.
	stranger := contracts.User{Roles: []string{"user"}, Permissions: []string{}, MenuIds: &[]string{}}
	if home := WorkspaceHome(NavigationFor(seed, stranger, "user"), stranger, "user", contracts.Capabilities{}); home != "" {
		t.Fatal("zero grants must not resolve a landing", home)
	}
	// Granting the announcements menu without its page permission stays
	// terminal: the permission upper bound survives menu drift.
	drifted := contracts.User{Roles: []string{"ops"}, Permissions: []string{}, MenuIds: &[]string{"announcements"}}
	if home := WorkspaceHome(NavigationFor(seed, drifted, "administrator"), drifted, "administrator", contracts.Capabilities{}); home != "" {
		t.Fatal("menu grant without the page permission must not resolve a landing", home)
	}
}

func TestWorkspaceHomeHonorsPageUpperBounds(t *testing.T) {
	seed := homeNavigation()
	// A restricted administrator with users:read lands on the granted
	// administration page without holding the overview menu.
	restricted := contracts.User{Roles: []string{"ops"}, Permissions: []string{"users:read"}, MenuIds: &[]string{"administration", "users"}}
	if home := WorkspaceHome(NavigationFor(seed, restricted, "administrator"), restricted, "administrator", contracts.Capabilities{}); home != "/users" {
		t.Fatal("restricted administrator must land on its first granted page", home)
	}
	// edition stays super-only even with its permission point and menu granted.
	parked := contracts.User{Roles: []string{"ops"}, Permissions: []string{"updates:read"}, MenuIds: &[]string{"administration", "edition"}}
	if home := WorkspaceHome(NavigationFor(seed, parked, "administrator"), parked, "administrator", contracts.Capabilities{Updater: true}); home != "" {
		t.Fatal("edition must not become a restricted administrator landing", home)
	}
	// files stays super-only too.
	fileRole := contracts.User{Roles: []string{"ops"}, Permissions: []string{"storage:read"}, MenuIds: &[]string{"files"}}
	if home := WorkspaceHome(NavigationFor(seed, fileRole, "administrator"), fileRole, "administrator", contracts.Capabilities{}); home != "" {
		t.Fatal("files must not become a restricted administrator landing", home)
	}
}

func TestWorkspaceHomeSuperLandsOnRootAndRecoversMenus(t *testing.T) {
	seed := homeNavigation()
	super := contracts.User{Roles: []string{"super_admin"}, MenuIds: &[]string{}}
	if home := WorkspaceHome(NavigationFor(seed, super, "administrator"), super, "administrator", contracts.Capabilities{Settings: true}); home != "/" {
		t.Fatal("super administrator keeps the workspace root", home)
	}
	// A broken tree keeps the recovery entry: the menus page is the landing.
	empty := contracts.Navigation{Version: 1, Sections: []contracts.NavigationSection{{ID: "system", Surfaces: []string{"administrator"}, Sort: 30, Visible: true, ShowTitle: true}}, Nodes: []contracts.NavigationNode{}}
	if home := WorkspaceHome(NavigationFor(empty, super, "administrator"), super, "administrator", contracts.Capabilities{}); home != "/menus" {
		t.Fatal("super administrator must recover through the menus entry", home)
	}
}

func TestWorkspaceHomeFollowsRenderedTreeOrder(t *testing.T) {
	// A directory sorted after a sibling page must not hide the sibling: the
	// landing follows rendered order, not raw node order.
	first := pageNode("announcements", "system", 10, "administrator")
	first.Permission = homePerm("announcements:read")
	dir := directoryNode("settings", "system", 20, "administrator")
	mail := pageNode("mail", "system", 10, "administrator")
	mail.Permission = homePerm("settings:read")
	mail.ParentID = parentOf("settings")
	nav := contracts.Navigation{
		Version:  1,
		Sections: []contracts.NavigationSection{{ID: "system", Surfaces: []string{"administrator"}, Sort: 10, Visible: true, ShowTitle: true}},
		Nodes:    []contracts.NavigationNode{dir, mail, first},
	}
	user := contracts.User{Roles: []string{"ops"}, Permissions: []string{"announcements:read", "settings:read"}, MenuIds: &[]string{"announcements", "settings", "mail"}}
	if home := WorkspaceHome(NavigationFor(nav, user, "administrator"), user, "administrator", contracts.Capabilities{}); home != "/announcements" {
		t.Fatal("landing must follow rendered navigation order", home)
	}
	// Without the top-level page the first page inside the earlier directory wins.
	userNoAnnouncements := contracts.User{Roles: []string{"ops"}, Permissions: []string{"settings:read"}, MenuIds: &[]string{"settings", "mail"}}
	if home := WorkspaceHome(NavigationFor(nav, userNoAnnouncements, "administrator"), userNoAnnouncements, "administrator", contracts.Capabilities{}); home != "/mail" {
		t.Fatal("directory descendants participate in landing order", home)
	}
}
