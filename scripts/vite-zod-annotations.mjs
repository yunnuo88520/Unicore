// Author: yunnuo <ymz@ebox.vip>
// Description: Build-only compatibility for Zod 4.6.7 documentation comments that mention the pure annotation in prose and trip Rollup's INVALID_ANNOTATION check.

// Only the two Zod core files shipping backtick-quoted pure-annotation prose are rewritten;
// genuine /*@__PURE__*/ annotations are never backtick-quoted, so they pass through untouched.
// Remove this plugin once a corrected Zod release or template baseline no longer ships the prose.
const zodCoreFile = /\/zod\/v4\/core\/(?:regexes|util)\.js$/;
const annotationProse = /`@__PURE__`/g;

export function zodAnnotationCompat() {
  return {
    name: 'unicore-zod-annotation-compat',
    enforce: 'pre',
    transform(code, id) {
      const path = id.split('?')[0].replaceAll('\\', '/');
      if (!zodCoreFile.test(path)) return null;
      const reworded = code.replace(annotationProse, 'pure-annotated');
      return reworded === code ? null : { code: reworded, map: null };
    },
  };
}
