// Author: yunnuo <ymz@ebox.vip>
// Description: Verify actual platform@2 to @3 with retained personal-security and inbox data on owned fixtures using runner-generated ledgers.
package main

import (
	"encoding/json"
	"errors"
	"reflect"

	"github.com/yunnuo/unicore/internal/adapter/storage/inboxsql"
	"github.com/yunnuo/unicore/internal/adapter/storage/sqlstore"
	"github.com/yunnuo/unicore/migrations/catalogdata"
	"github.com/yunnuo/unicore/migrations/runner"
)

func actualPlatformAppend(s *sqlstore.Store, profile string) map[string]any {
	check(len(tables(s)) == 0, "actual append target must be completely empty")
	raw, e := json.Marshal(catalogdata.Catalog)
	must(e)
	var previous catalogdata.Descriptor
	must(json.Unmarshal(raw, &previous))
	for i := range previous.Namespaces {
		n := &previous.Namespaces[i]
		if n.Id == "platform" {
			check(n.Migrations[len(n.Migrations)-1].Version == 3, "expected current platform@3")
			n.Migrations = n.Migrations[:len(n.Migrations)-1]
			check(n.Migrations[len(n.Migrations)-1].Version == 2, "expected previous platform@2")
		}
	}
	opts := runner.Options{Dialect: s.Dialect, Profile: profile}
	must(runner.ApplyDescriptor(ctx, s.DB, previous, opts))
	must(runner.VerifyDescriptor(ctx, s.DB, previous, opts))
	exec(s, "INSERT INTO unicore_roles(id,name,realm,data_scope) VALUES('old-role','old-preserved-role','user','self')")
	exec(s, "INSERT INTO unicore_example_notes(scope_key,id,title,body,status,attachment_ids,version,created_at,updated_at) VALUES('local','old-note','preserved title','preserved body','open','[]',7,11,22)")
	exec(s, "INSERT INTO unicore_system_settings(setting_key,setting_value) VALUES('verify.synthetic.keep','old-setting')")
	exec(s, "INSERT INTO unicore_users(id,username,email,password_hash,status,created_at,updated_at,last_login_at) VALUES('old-user','old-user','old-user@example.test','','active',11,22,0)")
	exec(s, "INSERT INTO unicore_personal_accounts(user_id,display_name,totp_secret,recovery_digests,last_step,setup_secret,setup_session,setup_expires,setup_attempts) VALUES('old-user','保留昵称 / Preserved name','','',-1,'','',0,0)")
	exec(s, "INSERT INTO unicore_sessions(token_hash,user_id,expires_at) VALUES('old-session','old-user',2000000000)")
	exec(s, "INSERT INTO unicore_session_details(token_hash,user_id,ip_address,user_agent,created_at,last_seen_at,mfa_verified,mfa_attempts) VALUES('old-session','old-user','192.0.2.1','Preserved device',11,22,1,0)")
	exec(s, "INSERT INTO unicore_email_changes(id,user_id,session_hash,parent_id,original_email,target_email,code_digest,verified,attempts,created_at,expires_at) VALUES('old-proof','old-user','old-session','','old-user@example.test','replacement@example.test','synthetic-proof',0,1,11,2000000000)")
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('old-inbox','old-user','system','old-source','old title','old body','',11)")
	// The empty-source probe carries the id that matches the non-empty
	// ("a","t","s") record seeded beside it: the retired @3 draft kept empty
	// sources inside the unique key and the rebuild died with 1062; the
	// shipped key is NULL there, so both records survive the upgrade.
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('01:a|01:t|01:s','old-user','system','','empty-source probe','old body','',13)")
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('amb-nonempty','a','t','s','encoded title','encoded body','',13)")
	// The accent probe is the source that utf8mb4_0900_ai_ci treats as equal to
	// its plain form with different CHAR_LENGTH: the retired length-prefixed
	// draft split it into a second row, while the composite per-field key must
	// keep the platform@1/@2 refresh semantics.
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at,read_at) VALUES('amb-accent','a','t','e','accent title','accent body','',14,42)")
	securityRows := func() map[string]any {
		rows := map[string]any{}
		for _, table := range []string{"unicore_users", "unicore_personal_accounts", "unicore_sessions", "unicore_session_details", "unicore_email_changes"} {
			rows[table] = query(s, "SELECT * FROM "+table+" ORDER BY 1")
		}
		return rows
	}
	oldSecurity := securityRows()
	before := summary(s)["row_counts"].(map[string]int64)
	oldLedger := query(s, "SELECT namespace,version,checksum,applied_at FROM schema_migrations ORDER BY namespace,version")
	must(runner.Apply(ctx, s.DB, opts))
	must(runner.Verify(ctx, s.DB, opts))
	check(count(s, "SELECT COUNT(*) FROM unicore_roles WHERE id='old-role' AND name='old-preserved-role' AND realm='user' AND data_scope='self' AND version=1") == 1, "platform@3 lost old role or default version")
	check(count(s, "SELECT COUNT(*) FROM unicore_example_notes WHERE id='old-note' AND body='preserved body' AND version=7 AND created_at=11 AND updated_at=22") == 1, "platform@3 lost old note")
	check(count(s, "SELECT COUNT(*) FROM unicore_system_settings WHERE setting_key='verify.synthetic.keep' AND setting_value='old-setting'") == 1, "platform@3 lost setting")
	check(reflect.DeepEqual(oldSecurity, securityRows()), "platform@3 changed existing personal-security values")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='old-inbox' AND title='old title' AND body='old body' AND created_at=11") == 1, "platform@3 changed the preserved inbox copy")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='01:a|01:t|01:s' AND title='empty-source probe' AND body='old body' AND created_at=13") == 1, "platform@3 lost the empty-source probe")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='amb-nonempty' AND title='encoded title' AND body='encoded body' AND created_at=13") == 1, "platform@3 lost the encoded-triple record")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='amb-accent' AND title='accent title' AND body='accent body' AND read_at=42 AND created_at=14") == 1, "platform@3 lost the accent probe")
	if s.Dialect == "mysql" {
		for table, columns := range map[string][]string{
			"unicore_personal_accounts": {"user_id"},
			"unicore_session_details":   {"token_hash", "user_id"},
			"unicore_email_changes":     {"id", "user_id", "session_hash", "parent_id"},
		} {
			for _, column := range columns {
				check(count(s, "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=? AND collation_name='utf8mb4_0900_ai_ci'", table, column) == 1, "personal association key collation: %s.%s", table, column)
			}
		}
	}
	after := summary(s)["row_counts"].(map[string]int64)
	check(after["schema_migrations"] == before["schema_migrations"]+1, "expected exactly one ledger append")
	delete(before, "schema_migrations")
	delete(after, "schema_migrations")
	check(reflect.DeepEqual(before, after), "platform@3 changed existing table counts")
	prefix := query(s, "SELECT namespace,version,checksum,applied_at FROM schema_migrations WHERE NOT (namespace='platform' AND version=3) ORDER BY namespace,version")
	check(reflect.DeepEqual(oldLedger, prefix), "platform@3 rewrote old ledger")
	check(errors.Is(runner.VerifyDescriptor(ctx, s.DB, previous, opts), runner.ErrUnknownApplied), "old catalog accepted the upgraded database")
	stable := query(s, "SELECT namespace,version,checksum,applied_at FROM schema_migrations ORDER BY namespace,version")
	must(runner.Apply(ctx, s.DB, opts))
	must(runner.Verify(ctx, s.DB, opts))
	check(reflect.DeepEqual(stable, query(s, "SELECT namespace,version,checksum,applied_at FROM schema_migrations ORDER BY namespace,version")), "restart rewrote ledger")
	check(reflect.DeepEqual(oldSecurity, securityRows()), "restart changed existing personal-security values")
	// Both delivery keys below share the retired pipe-concatenation encoding
	// ("a|b|t|s"); the per-field platform@3 key must admit both rows and keep
	// them independent. They are written after the append's row-count
	// comparison so the new rows cannot mask a data change.
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('amb-left','a|b','t','s','left title','left body','',12)")
	exec(s, "INSERT INTO unicore_inbox_messages(id,recipient_id,type,source_id,title,body,actions,created_at) VALUES('amb-right','a','b|t','s','right title','right body','',12)")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id IN ('amb-left','amb-right')") == 2, "platform@3 dedup key still collides distinct triples")
	// A same-source refresh through the delivery port must update only the
	// ("a","t","s") record; the empty-source probe with the overlapping id and
	// its NULL key stay untouched.
	inbox := inboxsql.Repository{Store: s}
	must(inbox.DeliverInbox(ctx, s.DB, []string{"a"}, "t", "s", "refreshed title", "refreshed body", ""))
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE recipient_id='a' AND type='t' AND source_id='s' AND title='refreshed title' AND body='refreshed body'") == 1, "platform@3 refresh missed the encoded-triple record")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='01:a|01:t|01:s' AND title='empty-source probe'") == 1, "platform@3 refresh touched the empty-source record")
	check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id IN ('old-inbox','amb-nonempty','01:a|01:t|01:s','amb-left','amb-right')") == 5, "platform@3 delivery changed unrelated records")
	// An accent-equivalent source under MySQL's per-field ai_ci key must
	// refresh the original row keeping its id, read_at and created_at; the
	// exact-comparison dialects store it as a second independent row.
	must(inbox.DeliverInbox(ctx, s.DB, []string{"a"}, "t", "e\u0301", "accent-2", "accent body 2", ""))
	if s.Dialect == "mysql" {
		check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE recipient_id='a' AND type='t'") == 2, "platform@3 accent equivalence split the row")
		check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='amb-accent' AND title='accent-2' AND body='accent body 2' AND read_at=42 AND created_at=14") == 1, "platform@3 accent refresh did not update the original row")
	} else {
		check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE id='amb-accent' AND title='accent title' AND read_at=42 AND created_at=14") == 1, "platform@3 changed the accent probe on exact dialects")
		check(count(s, "SELECT COUNT(*) FROM unicore_inbox_messages WHERE recipient_id='a' AND type='t' AND source_id=?", "e\u0301") == 1, "exact dialects lost the accent-variant row")
	}
	exec(s, "INSERT INTO unicore_roles(id,name,realm,data_scope) VALUES('new-role','new-default-role','user','self')")
	check(count(s, "SELECT COUNT(*) FROM unicore_roles WHERE id='new-role' AND version=1") == 1, "new role default version")
	return map[string]any{"passed": true, "dialect": s.Dialect, "profile": profile, "source_platform_version": 2, "target_platform_version": 3, "ledger_generated_only_by_runner": true, "old_ledger_preserved": true, "old_role_preserved_version_default_1": true, "new_role_default_version_1": true, "old_note_version_and_content_preserved": true, "old_setting_preserved": true, "personal_security_data_preserved": true, "inbox_copy_preserved_and_dedup_key_exact": true, "empty_source_outside_unique_key": true, "overlapping_id_probe_preserved": true, "same_source_refresh_targeted": true, "accent_equivalent_source_refreshes_original": s.Dialect == "mysql", "association_key_collations_verified": s.Dialect == "mysql", "old_catalog_refuses_future": true, "restart_idempotent": true, "ledger": stable}
}
