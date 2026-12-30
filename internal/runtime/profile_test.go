// Author: yunnuo <ymz@ebox.vip>
// Description: Declared profile allowlists, Web defaults and defensive copies.
package runtime

import (
	"reflect"
	"testing"

	"github.com/yunnuo/unicore/internal/buildinfo"
	"github.com/yunnuo/unicore/internal/contracts"
)

func TestDeclaredProfiles(t *testing.T) {
	original := buildinfo.ApplicationProfiles
	t.Cleanup(func() { buildinfo.ApplicationProfiles = original })
	for _, profiles := range [][]string{{"web-platform"}, {"web-standalone"}, {"desktop"}, {"web-standalone", "web-platform", "cli"}} {
		t.Run(profiles[0], func(t *testing.T) {
			buildinfo.ApplicationProfiles = profiles
			got := EnabledProfiles()
			if len(got) != len(profiles) {
				t.Fatal(got)
			}
			got[0] = "invalid"
			if !ProfileEnabled(contracts.Profile(profiles[0])) {
				t.Fatal("caller changed allowlist")
			}
			web := EnabledWebProfiles()
			for _, p := range []contracts.Profile{WebPlatform, WebStandalone, Desktop, CLI, "invalid"} {
				_, err := ParseWebProfile(string(p))
				allowed := (p == WebPlatform || p == WebStandalone) && ProfileEnabled(p)
				if (err == nil) != allowed {
					t.Fatalf("%s allowed=%v error=%v", p, allowed, err)
				}
			}
			want := ""
			if len(web) > 0 {
				want = string(web[0])
			}
			if ProfileEnabled(WebPlatform) {
				want = string(WebPlatform)
			}
			if got := defaultWebProfile("web-platform"); got != want {
				t.Fatalf("default=%s want=%s", got, want)
			}
			if len(web) > 0 && !reflect.DeepEqual(web, EnabledWebProfiles()) {
				t.Fatal("unstable order")
			}
		})
	}
}
