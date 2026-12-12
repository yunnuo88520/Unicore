// Author: yunnuo <ymz@ebox.vip>
// Description: Real dictionary HTTP permissions, item-state projection, stable identity and stale replacement boundaries.
package httpadapter

import (
	"net/http"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
)

func TestDictionaryManagementAndItemRevision(t *testing.T) {
	f := newTokenHTTP(t)
	path := "/admin/dictionaries"
	input := contracts.DictionaryCreateInput{Code: "order_status", Name: "Order status", Description: "Order choices"}
	for _, tc := range []struct {
		cookie string
		csrf   bool
		code   int
	}{
		{"", false, http.StatusUnauthorized}, {f.userRaw, true, http.StatusForbidden}, {f.adminRaw, false, http.StatusForbidden},
	} {
		tokenData[contracts.DictionarySummary](t, f.request("POST", path, input, "", tc.cookie, tc.csrf), tc.code)
	}
	created := tokenData[contracts.DictionarySummary](t, f.request("POST", path, input, "", f.adminRaw, true), 200)
	path += "/" + created.ID
	detail := tokenData[contracts.DictionaryDetail](t, f.request("GET", path, nil, "", f.adminRaw, false), 200)
	if detail.ID != created.ID || len(detail.Revision) != 64 || len(detail.Items) != 0 {
		t.Fatalf("detail identity: %+v", detail)
	}
	items := []contracts.DictionaryItemEntry{
		{Value: "pending", Label: "Pending", Sort: 1, Status: "active"},
		{Value: "done", Label: "Done", Sort: 2, Status: "disabled", Remark: "Hidden from form choices"},
	}
	write := func(value contracts.DictionaryItemsInput, status int) contracts.DictionaryDetail {
		t.Helper()
		return tokenData[contracts.DictionaryDetail](t, f.request("PUT", path+"/items", value, "", f.adminRaw, true), status)
	}
	saved := write(contracts.DictionaryItemsInput{Items: items, ExpectedRevision: &detail.Revision}, 200)
	if saved.ID != created.ID || len(saved.Items) != 2 || saved.Revision == detail.Revision {
		t.Fatalf("saved detail: %+v", saved)
	}
	choices := tokenData[contracts.DictionaryDetail](t, f.request("GET", "/dictionaries/order_status", nil, "", f.userRaw, false), 200)
	if len(choices.Items) != 1 || choices.Items[0].Value != "pending" {
		t.Fatalf("disabled entry leaked: %+v", choices)
	}
	tokenData[contracts.DictionaryDetail](t, f.request("PUT", path+"/items", contracts.DictionaryItemsInput{Items: items}, "", f.userRaw, true), 403)
	write(contracts.DictionaryItemsInput{Items: []contracts.DictionaryItemEntry{}, ExpectedRevision: &detail.Revision}, 409)
	after := tokenData[contracts.DictionaryDetail](t, f.request("GET", path, nil, "", f.adminRaw, false), 200)
	if after.Revision != saved.Revision || len(after.Items) != 2 {
		t.Fatal("stale replacement changed persisted items")
	}
	items = append([]contracts.DictionaryItemEntry{}, saved.Items...)
	items[1].Status = "active"
	enabled := write(contracts.DictionaryItemsInput{Items: items, ExpectedRevision: &saved.Revision}, 200)
	for i := range items {
		if enabled.Items[i].ID != items[i].ID {
			t.Fatal("editing regenerated an existing item identity")
		}
	}
	choices = tokenData[contracts.DictionaryDetail](t, f.request("GET", "/dictionaries/order_status", nil, "", f.userRaw, false), 200)
	if len(choices.Items) != 2 {
		t.Fatal("enabling did not restore form choice")
	}
	for _, mutate := range []func([]contracts.DictionaryItemEntry){
		func(rows []contracts.DictionaryItemEntry) { rows[1].Value = rows[0].Value },
		func(rows []contracts.DictionaryItemEntry) { rows[1].Status = "unknown" },
		func(rows []contracts.DictionaryItemEntry) { rows[1].Sort = -1 },
		func(rows []contracts.DictionaryItemEntry) { rows[1].Label = "   " },
		func(rows []contracts.DictionaryItemEntry) { rows[1].ID = "unowned" },
	} {
		rows := append([]contracts.DictionaryItemEntry{}, enabled.Items...)
		mutate(rows)
		response := f.request("PUT", path+"/items", contracts.DictionaryItemsInput{Items: rows, ExpectedRevision: &enabled.Revision}, "", f.adminRaw, true)
		if response.Code != 400 && response.Code != 409 {
			t.Fatalf("invalid change status=%d %s", response.Code, response.Body.String())
		}
		current := tokenData[contracts.DictionaryDetail](t, f.request("GET", path, nil, "", f.adminRaw, false), 200)
		if current.Revision != enabled.Revision {
			t.Fatal("invalid change was partially persisted")
		}
	}
	// A large, contract-valid replacement must fit its explicitly declared body budget.
	large := make([]contracts.DictionaryItemEntry, 300)
	for i := range large {
		large[i] = contracts.DictionaryItemEntry{Value: strings.Repeat("x", 100) + string(rune(0x4e00+i)), Label: strings.Repeat("字", 80), Remark: strings.Repeat("注", 200), Sort: i, Status: "active"}
	}
	write(contracts.DictionaryItemsInput{Items: large, ExpectedRevision: &enabled.Revision}, 200)
	// Legacy callers may omit the optional precondition.
	empty := write(contracts.DictionaryItemsInput{Items: []contracts.DictionaryItemEntry{}}, 200)
	if len(empty.Items) != 0 {
		t.Fatal("clearing items failed")
	}
	updated := tokenData[contracts.DictionaryDetail](t, f.request("PUT", path, contracts.DictionaryUpdateInput{Name: "Updated", Description: "New description"}, "", f.adminRaw, true), 200)
	if updated.ID != created.ID || updated.Name != "Updated" {
		t.Fatal("dictionary metadata editing failed")
	}
	tokenData[contracts.DictionaryDetail](t, f.request("DELETE", path, nil, "", f.adminRaw, true), 200)
	catalog := tokenData[contracts.DictionaryList](t, f.request("GET", "/admin/dictionaries", nil, "", f.adminRaw, false), 200)
	for _, item := range catalog.Items {
		if item.ID == created.ID {
			t.Fatal("deleted dictionary remains in catalog")
		}
	}
}

func TestDictionaryRevisionSerializesCompetingWriters(t *testing.T) {
	f := newTokenHTTP(t)
	created := tokenData[contracts.DictionarySummary](t, f.request("POST", "/admin/dictionaries", contracts.DictionaryCreateInput{Code: "race_choices", Name: "Choices"}, "", f.adminRaw, true), 200)
	path := "/admin/dictionaries/" + created.ID
	before := tokenData[contracts.DictionaryDetail](t, f.request("GET", path, nil, "", f.adminRaw, false), 200)
	start := make(chan struct{})
	codes := make(chan int, 2)
	for _, value := range []string{"first", "second"} {
		go func() {
			<-start
			items := []contracts.DictionaryItemEntry{{Value: value, Label: value, Status: "active"}}
			response := f.request("PUT", path+"/items", contracts.DictionaryItemsInput{Items: items, ExpectedRevision: &before.Revision}, "", f.adminRaw, true)
			codes <- response.Code
		}()
	}
	close(start)
	first, second := <-codes, <-codes
	if !((first == 200 && second == 409) || (first == 409 && second == 200)) {
		t.Fatalf("competing changes: %d %d", first, second)
	}
	after := tokenData[contracts.DictionaryDetail](t, f.request("GET", path, nil, "", f.adminRaw, false), 200)
	if len(after.Items) != 1 {
		t.Fatal("competing replacement did not remain atomic")
	}
}
