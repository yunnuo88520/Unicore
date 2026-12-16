// Author: yunnuo <ymz@ebox.vip>
// Description: Shared release metadata, injected with Go linker flags.
package buildinfo

import "strings"

var (
	Version   = sourceVersion
	Commit    = "dev"
	BuildTime = "unknown"
)

// CookiePrefix returns the HTTP cookie prefix derived from ProductSlug so
// derived products do not collide on shared hosts (such as localhost).
func CookiePrefix() string {
	return CookiePrefixFor(ProductSlug)
}

// CookiePrefixFor normalizes a product slug into a cookie name prefix,
// replacing hyphens with underscores and falling back to "unicore" if empty.
func CookiePrefixFor(slug string) string {
	prefix := strings.ReplaceAll(strings.TrimSpace(slug), "-", "_")
	if prefix == "" {
		return "unicore"
	}
	return prefix
}

// CookieName returns "<CookiePrefix>_<suffix>", e.g. "unicore_session" or "sist_session".
func CookieName(suffix string) string {
	return CookiePrefix() + "_" + suffix
}
