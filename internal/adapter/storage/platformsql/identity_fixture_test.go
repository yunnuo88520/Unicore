// Author: yunnuo <ymz@ebox.vip>
// Description: Read revisions for existing fixture mutations; concurrency tests retain explicit snapshots instead.
package platformsql

import (
	"context"
	"testing"
)

func identityFixtureVersion(t *testing.T, repo *Repository, ctx context.Context, kind, id string) int {
	t.Helper()
	var version int
	// Only the fixed, test-owned table selector is interpolated.
	switch kind {
	case "users", "departments", "posts":
	default:
		t.Fatal("unsupported fixture table")
	}
	if err := repo.Store.Row(ctx, repo.Store.DB, "SELECT version FROM unicore_"+kind+" WHERE id=?", id).Scan(&version); err != nil {
		t.Fatal(err)
	}
	return version
}
