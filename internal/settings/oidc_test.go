// Author: yunnuo <ymz@ebox.vip>
// Description: OIDC configuration rejects unsafe literal destinations and malformed endpoint URLs.
package settings

import "testing"

func TestOIDCEndpointDestinationPolicy(t *testing.T) {
	for _, endpoint := range []string{
		"https://10.0.0.1", "https://172.16.0.1", "https://192.168.1.1",
		"https://169.254.169.254", "https://100.100.100.200", "https://0.0.0.0",
		"https://[fe80::1]", "https://[fc00::1]", "https://[::]",
		"https://[::ffff:192.168.1.1]", "https://224.0.0.1",
		"https://issuer.example/#", "https://user:pass@issuer.example",
		"https://issuer.example:0", "https://issuer.example:65536", "https://issuer.example:",
		"https://issuer.example/\x7f", "http://issuer.example", "http://localhost:1234",
	} {
		if ValidOIDCEndpoint(endpoint) {
			t.Errorf("accepted unsafe endpoint %q", endpoint)
		}
	}
	for _, endpoint := range []string{
		"https://issuer.example", "https://issuer.example/token?tenant=test",
		"https://8.8.8.8", "https://[2606:4700:4700::1111]",
		"http://127.0.0.1:1234", "http://[::1]:1234", "https://127.0.0.1",
	} {
		if !ValidOIDCEndpoint(endpoint) {
			t.Errorf("rejected valid endpoint %q", endpoint)
		}
	}
}
