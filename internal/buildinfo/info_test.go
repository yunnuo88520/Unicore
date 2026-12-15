// Author: yunnuo <ymz@ebox.vip>
// Description: Unit tests for product-derived HTTP cookie naming helpers.
package buildinfo

import "testing"

func TestCookiePrefixFor(t *testing.T) {
	cases := []struct {
		slug string
		want string
	}{
		{slug: "unicore", want: "unicore"},
		{slug: "sist", want: "sist"},
		{slug: "licenhub", want: "licenhub"},
		{slug: "my-product", want: "my_product"},
		{slug: "  ", want: "unicore"},
	}
	for _, tc := range cases {
		if got := CookiePrefixFor(tc.slug); got != tc.want {
			t.Fatalf("CookiePrefixFor(%q) = %q, want %q", tc.slug, got, tc.want)
		}
	}
	if got := CookieName("session"); got != CookiePrefix()+"_session" {
		t.Fatalf("CookieName(session) = %q, want %q", got, CookiePrefix()+"_session")
	}
}
