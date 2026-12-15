// Author: yunnuo <ymz@ebox.vip>
// Description: Framework extension registry for module boot-time configuration under modules.<namespace>.
package config

import (
	"bytes"
	"fmt"
	"io"
	"regexp"
	"sort"
	"sync"

	"go.yaml.in/yaml/v3"
)

// SectionSpec declares a module-owned boot-time configuration section under modules.<Namespace>.
type SectionSpec struct {
	Namespace   string
	Description string
	Validate    func(raw []byte) error
}

var (
	sectionPattern = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,63}$`)
	sectionMu      sync.RWMutex
	sectionSpecs   = map[string]SectionSpec{}
)

// RegisterSection registers a module-owned startup configuration namespace.
// Unregistered namespaces under modules: are rejected fail-closed.
func RegisterSection(spec SectionSpec) error {
	if !sectionPattern.MatchString(spec.Namespace) {
		return fmt.Errorf("invalid config section namespace %q", spec.Namespace)
	}
	sectionMu.Lock()
	defer sectionMu.Unlock()
	if _, exists := sectionSpecs[spec.Namespace]; exists {
		return fmt.Errorf("duplicate config section namespace %q", spec.Namespace)
	}
	sectionSpecs[spec.Namespace] = spec
	return nil
}

// RegisteredSections returns registered module config specs sorted by namespace.
func RegisteredSections() []SectionSpec {
	sectionMu.RLock()
	defer sectionMu.RUnlock()
	list := make([]SectionSpec, 0, len(sectionSpecs))
	for _, spec := range sectionSpecs {
		list = append(list, spec)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Namespace < list[j].Namespace })
	return list
}

func lookupSection(namespace string) (SectionSpec, bool) {
	sectionMu.RLock()
	defer sectionMu.RUnlock()
	spec, ok := sectionSpecs[namespace]
	return spec, ok
}

func resetSectionsForTest() {
	sectionMu.Lock()
	defer sectionMu.Unlock()
	sectionSpecs = map[string]SectionSpec{}
}

// DecodeModule decodes a registered module's raw configuration YAML into dst using strict KnownFields decoding.
// Returns (false, nil) when the module section was not present in the loaded configuration.
func DecodeModule[T any](modules map[string][]byte, namespace string, dst *T) (bool, error) {
	raw, ok := modules[namespace]
	if !ok || len(bytes.TrimSpace(raw)) == 0 {
		return false, nil
	}
	decoder := yaml.NewDecoder(bytes.NewReader(raw))
	decoder.KnownFields(true)
	if err := decoder.Decode(dst); err != nil {
		return false, fmt.Errorf("decode module config %q: %w", namespace, err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return false, fmt.Errorf("unexpected trailing data in module config %q", namespace)
	}
	return true, nil
}
