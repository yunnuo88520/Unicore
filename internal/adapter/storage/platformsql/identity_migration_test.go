// Author: yunnuo <ymz@ebox.vip>
// Description: Upgrade matching platform@5 catalogs with existing data to account/organization revisions in all UI profiles.
package platformsql

import (
	"path/filepath"
	"testing"

	"github.com/yunnuo/unicore/internal/adapter/storage/webdb"
	"github.com/yunnuo/unicore/migrations/catalogdata"
	"github.com/yunnuo/unicore/migrations/runner"
)

func TestIdentityRevisionsPreserveExistingData(t *testing.T) {
	for _, profile := range []string{"web-platform", "web-standalone", "desktop"} {
		t.Run(profile, func(t *testing.T) {
			ctx := t.Context()
			store, err := webdb.Open(ctx, "sqlite", "", filepath.Join(t.TempDir(), "upgrade.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer store.Close()
			legacy := catalogdata.Catalog
			legacy.Namespaces = append([]catalogdata.Namespace(nil), legacy.Namespaces...)
			for i, n := range legacy.Namespaces {
				if n.Id == "platform" {
					n.Migrations = append([]catalogdata.Migration(nil), n.Migrations[:5]...)
					legacy.Namespaces[i] = n
				}
			}
			options := runner.Options{Dialect: store.Dialect, Profile: profile}
			if err = runner.ApplyDescriptor(ctx, store.DB, legacy, options); err != nil {
				t.Fatal(err)
			}
			for _, query := range []string{
				"INSERT INTO unicore_users(id,username,email,password_hash,status,created_at,updated_at,last_login_at,department_id) VALUES('revision-user','revision-user','revision@example.test','synthetic-hash','active',1,1,0,'revision-department')",
				"INSERT INTO unicore_departments(id,name,sort,created_at,updated_at,code,enabled) VALUES('revision-department','Preserved department',0,1,1,'REVISION',0)",
				"INSERT INTO unicore_posts(id,code,name,created_at,updated_at) VALUES('revision-post','revision','Preserved post',1,1)",
				"INSERT INTO unicore_user_posts(user_id,post_id) VALUES('revision-user','revision-post')",
			} {
				if _, err = store.DB.ExecContext(ctx, query); err != nil {
					t.Fatal(err)
				}
			}
			if err = runner.Apply(ctx, store.DB, options); err != nil {
				t.Fatal("upgrade", err)
			}
			if err = runner.Apply(ctx, store.DB, options); err != nil {
				t.Fatal("replay", err)
			}
			for _, table := range []string{"users", "departments", "posts"} {
				var version int
				if err = store.DB.QueryRowContext(ctx, "SELECT version FROM unicore_"+table+" WHERE id=?", "revision-"+map[string]string{"users": "user", "departments": "department", "posts": "post"}[table]).Scan(&version); err != nil || version != 1 {
					t.Fatal(table, version, err)
				}
			}
			var status, department, password string
			var enabled, members int
			if err = store.DB.QueryRowContext(ctx, "SELECT status,department_id,password_hash FROM unicore_users WHERE id='revision-user'").Scan(&status, &department, &password); err != nil || status != "active" || department != "revision-department" || password != "synthetic-hash" {
				t.Fatal("account data lost", err)
			}
			if err = store.DB.QueryRowContext(ctx, "SELECT enabled FROM unicore_departments WHERE id='revision-department'").Scan(&enabled); err != nil || enabled != 0 {
				t.Fatal("department status lost", err)
			}
			if err = store.DB.QueryRowContext(ctx, "SELECT COUNT(*) FROM unicore_user_posts WHERE user_id='revision-user' AND post_id='revision-post'").Scan(&members); err != nil || members != 1 {
				t.Fatal("membership lost", err)
			}
		})
	}
}
