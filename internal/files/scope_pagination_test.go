// Author: yunnuo <ymz@ebox.vip>
// Description: Large creator scopes remain disjoint across every storage page and identity realm.
package files_test

import (
	"fmt"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
	"github.com/yunnuo/unicore/internal/files"
)

func TestFileScopePaginationOverOneHundredCreators(t *testing.T) {
	m, actor, _ := setup(t)
	repo := m.Files().Repo
	actor.Admin = false
	scope := files.ScopeFilter{}
	create := func(id, creator, realm string, created int) {
		t.Helper()
		err := repo.Create(t.Context(), files.Record{FileEntry: contracts.FileEntry{
			FileID: id, CreatorID: creator, CreatorRealm: realm, OriginalName: "scope.txt", MimeType: "text/plain",
			Size: 1, State: "ready", LocationID: "local", StorageType: "local", CreatedAt: created,
		}, Purpose: "user", Key: id}, nil)
		if err != nil {
			t.Fatal(err)
		}
	}
	create("self", actor.ID, actor.Realm, 1000)
	for i := range 105 {
		creator := fmt.Sprintf("creator-%03d", i)
		scope.CreatorIDs = append(scope.CreatorIDs, creator)
		create(fmt.Sprintf("file-%03d", i), creator, actor.Realm, i)
	}
	scope.CreatorIDs = append(scope.CreatorIDs, actor.ID, actor.ID, "creator-001", "creator-104")
	create("foreign-realm", actor.ID, "other", 2000)
	create("out-of-scope", "outsider", actor.Realm, 2000)
	seen := map[string]bool{}
	for page := 1; page <= 7; page++ {
		list, err := repo.List(t.Context(), actor, "", page, scope)
		if err != nil || list.Total != 106 {
			t.Fatalf("page %d: total %d, %v", page, list.Total, err)
		}
		for _, item := range list.Items {
			if seen[item.FileID] {
				t.Fatal("duplicate across pages", item.FileID)
			}
			if item.CreatorRealm != actor.Realm || item.FileID == "out-of-scope" {
				t.Fatal("scope leaked", item)
			}
			seen[item.FileID] = true
		}
	}
	if len(seen) != 106 || !seen["self"] {
		t.Fatalf("missing scoped rows: %d", len(seen))
	}
}
