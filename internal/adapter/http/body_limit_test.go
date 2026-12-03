// Author: yunnuo <ymz@ebox.vip>
// Description: Verify operation-specific JSON body budgets, streaming enforcement and safe validation errors.
package httpadapter

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yunnuo/unicore/internal/contracts"
	apispec "github.com/yunnuo/unicore/packages/contracts"
)

func TestDecodeOperationBodyLimit(t *testing.T) {
	for _, tc := range []struct {
		name    string
		limit   int
		size    int
		chunked bool
		status  int
	}{
		{"default boundary", 0, 64 * 1024, false, 200},
		{"default overflow", 0, 64*1024 + 1, false, 413},
		{"explicit minimum", 1024, 1024, false, 200},
		{"explicit minimum overflow", 1024, 1025, false, 413},
		{"above previous ceiling", 4 * 1024 * 1024, 1024*1024 + 1, false, 200},
		{"explicit boundary", 4 * 1024 * 1024, 4 * 1024 * 1024, false, 200},
		{"explicit overflow", 4 * 1024 * 1024, 4*1024*1024 + 1, false, 413},
		{"chunked boundary", 4 * 1024 * 1024, 4 * 1024 * 1024, true, 200},
		{"chunked overflow", 4 * 1024 * 1024, 4*1024*1024 + 1, true, 413},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const prefix = `{"value":"private-submission-`
			const suffix = `"}`
			body := prefix + strings.Repeat("a", tc.size-len(prefix)-len(suffix)) + suffix
			r := httptest.NewRequest(http.MethodPost, "http://localhost/api/v1/example", strings.NewReader(body))
			r.Header.Set("Content-Type", "application/json")
			if tc.chunked {
				r.ContentLength = -1
				r.TransferEncoding = []string{"chunked"}
			}
			w := httptest.NewRecorder()
			var input struct {
				Value string `json:"value"`
			}
			op := apispec.Operation{Policy: apispec.Policy{MaxBodyBytes: tc.limit}}
			ok := decodeOperation(w, r, &input, op)
			if ok != (tc.status == 200) || w.Code != tc.status {
				t.Fatalf("decoded=%v status=%d, want status %d: %s", ok, w.Code, tc.status, w.Body.String())
			}
			if ok {
				if len(input.Value) != tc.size-len(`{"value":"`)-len(suffix) {
					t.Fatal("decoded value was truncated")
				}
				return
			}
			var response contracts.ErrorResponse
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
				t.Fatal(err)
			}
			if response.Code != "BODY_TOO_LARGE" || strings.Contains(w.Body.String(), "private-submission") {
				t.Fatalf("unsafe or incorrect overflow response: %s", w.Body.String())
			}
		})
	}
}

func TestDecodeOperationRetainsValidation(t *testing.T) {
	operation, ok := apispec.Lookup("post", "/api/v1/core/execute")
	if !ok {
		t.Fatal("missing execute contract")
	}
	operation.Policy.MaxBodyBytes = 4 * 1024 * 1024
	for _, tc := range []struct {
		name, body, code string
	}{
		{"schema limit", `{"text":"` + strings.Repeat("a", 1024*1024+1) + `"}`, "INVALID_INPUT"},
		{"unknown field", `{"text":"hello","unknown":"private-submission"}`, "INVALID_JSON"},
		{"multiple objects", `{"text":"hello"}{"text":"private-submission"}`, "INVALID_JSON"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "http://localhost/api/v1/core/execute", strings.NewReader(tc.body))
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			var input contracts.ExecuteInput
			if decodeOperation(w, r, &input, operation) || w.Code != 400 {
				t.Fatalf("status=%d, want 400", w.Code)
			}
			var response contracts.ErrorResponse
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
				t.Fatal(err)
			}
			if response.Code != tc.code || strings.Contains(w.Body.String(), "private-submission") {
				t.Fatalf("unsafe or incorrect validation response: %s", w.Body.String())
			}
		})
	}
}
