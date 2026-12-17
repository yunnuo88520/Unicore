// Author: yunnuo <ymz@ebox.vip>
// Description: Fail a derived project whose product-visible surfaces still carry the framework identity; skip non-derived checkouts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));

// Explicit whitelist: framework authorship, internal package naming, mechanism names and upstream attribution stay.
const ALLOWED = [
  /Author: yunnuo/, /ymz@ebox\.vip/, /yunnuo88520/,
  /@[uU]nicore\//, /x-unicore/i, /__UNICORE_[A-Z_]+__/,
  /\bUNICORE_[A-Z_]+\b/,
  /unicore(_administrator)?_session/, /cid:unicore-brand/, /unicore\.db/,
  /unicore\.preferences\.v1/, /unicore\.theme/, /unicore:preferences/, /unicore\.session\.changed/,
  /基于 Unicore/, /built with Unicore/i,
];

// Application-owned extension point: `product.residue-allow.json` declares case-
// insensitive patterns for product content that intentionally references the
// framework name (integration guides, generator narratives, asset names). The
// file belongs to the derived application, so upstream scanner updates never
// conflict with it, and it is not itself a scanned surface. Bounds and the
// empty-match rejection keep the extension point from becoming a blanket pass.
const RESIDUE_ALLOW_FILE = 'product.residue-allow.json';
const RESIDUE_ALLOW_LIMITS = { count: 32, sourceLength: 200 };

export function residueAllowPatterns(base = root) {
  const dir = base.endsWith('/') ? base : `${base}/`;
  if (!existsSync(`${dir}${RESIDUE_ALLOW_FILE}`)) return [];
  let parsed;
  try { parsed = JSON.parse(readFileSync(`${dir}${RESIDUE_ALLOW_FILE}`, 'utf8')); }
  catch (error) { throw new Error(`${RESIDUE_ALLOW_FILE} is not valid JSON: ${error.message}`); }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error(`${RESIDUE_ALLOW_FILE} must hold an object with an "allow" array`);
  for (const key of Object.keys(parsed)) if (key !== 'allow') throw new Error(`${RESIDUE_ALLOW_FILE}: "${key}" is not part of the residue allow schema`);
  if (!('allow' in parsed)) throw new Error(`${RESIDUE_ALLOW_FILE} must declare an "allow" array (empty when nothing needs allowing)`);
  const sources = parsed.allow;
  if (!Array.isArray(sources)) throw new Error(`${RESIDUE_ALLOW_FILE}: "allow" must be an array of regular expression sources`);
  if (sources.length > RESIDUE_ALLOW_LIMITS.count) throw new Error(`${RESIDUE_ALLOW_FILE}: "allow" holds ${sources.length} patterns; at most ${RESIDUE_ALLOW_LIMITS.count} are accepted`);
  return sources.map((source, index) => {
    if (typeof source !== 'string' || !source.trim()) throw new Error(`${RESIDUE_ALLOW_FILE}: "allow"[${index}] must be a non-empty regular expression source`);
    if (source.length > RESIDUE_ALLOW_LIMITS.sourceLength) throw new Error(`${RESIDUE_ALLOW_FILE}: "allow"[${index}] exceeds ${RESIDUE_ALLOW_LIMITS.sourceLength} characters`);
    let compiled;
    try { compiled = new RegExp(source, 'i'); }
    catch (error) { throw new Error(`${RESIDUE_ALLOW_FILE}: "allow"[${index}] is not a valid regular expression: ${error.message}`); }
    if (compiled.test('')) throw new Error(`${RESIDUE_ALLOW_FILE}: "allow"[${index}] matches empty input and would whitelist every line`);
    return compiled;
  });
}

function violationsFor(path, text, framework, module, publicReferences = new Set(), allowed = ALLOWED) {
  const violations = [];
  text.split('\n').forEach((line, index) => {
    // Product documentation must explain the stable SQL namespace. Remove only
    // those technical tokens, so an unrelated visible brand on the same line is
    // still reported. UI strings do not receive this documentation exemption.
    const technical = module ? line.replaceAll(module, '') : line;
    let visible = path.startsWith('docs/')
      ? technical.replace(/\bunicore_(?:[a-z][a-z0-9_]*)?\b/g, '').replace(/\bunicore-1\b/g, '')
      : technical;
    // Framework reference links are attribution, not the application's brand.
    // Only exact public-site routes from the distribution manifest qualify;
    // other framework text on the same line must still be reported.
    if (path.startsWith('docs/')) visible = visible.replace(/https:\/\/unicore\.ebox\.vip[^\s)"<>]*/g, url => publicReferences.has(url.split(/[?#]/)[0]) ? '' : url);
    // The framework's own image reference is not the application's: a derived
    // app publishing images does so from its own release repository, and product
    // docs that point at the framework image misroute its users. Only the exact
    // upstream image reference violates — the same ghcr.io account hosting an
    // unrelated derived product (a different repository name) is legitimate.
    // This rule outranks the general yunnuo88520 attribution whitelist.
    if (/ghcr\.io\/yunnuo88520\/unicore\b/i.test(visible)) violations.push(`${path}:${index + 1}: ${line.trim().slice(0, 160)}`);
    if (!new RegExp(framework, 'i').test(visible)) return;
    if (allowed.some(pattern => pattern.test(line))) return;
    violations.push(`${path}:${index + 1}: ${line.trim().slice(0, 160)}`);
  });
  return violations;
}

// Returns the list of residue violations; empty means the product surfaces are clean.
export function scanResiduals(base = root) {
  const dir = base.endsWith('/') ? base : `${base}/`;
  const read = path => readFileSync(`${dir}${path}`, 'utf8');
  const provenance = JSON.parse(read('project.provenance.json'));
  const framework = provenance.framework;
  if (!framework || !/^[a-zA-Z][a-zA-Z0-9 ._-]{1,39}$/.test(framework)) throw new Error('project.provenance.json must name the upstream framework');
  const identity = JSON.parse(read('product.identity.json'));
  const manifest = JSON.parse(read('distribution/manifest.json'));
  const allowed = [...ALLOWED, ...residueAllowPatterns(base)];
  const publicReferences = new Set(manifest.documents.filter(doc => doc.audiences.includes('public-site')).map(doc =>
    'https://unicore.ebox.vip/' + doc.target.replace(/^docs\//, '').replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')));
  const violations = [];
  const required = [
    'README.md', 'README.en.md', 'package.json', 'Makefile', 'product.identity.json', 'go.mod',
    'internal/buildinfo/identity.gen.go', 'packages/web-ui/src/product.gen.ts',
    'assets/theme/resolved.gen.json', 'assets/brand/wordmark.svg',
    'apps/web/index.html', 'apps/web/admin.html', 'apps/desktop/index.html',
    'apps/web/public/site.webmanifest', 'apps/desktop/public/site.webmanifest',
    'cmd/desktop/wails.json', 'packages/contracts/openapi.json',
    `deploy/tar/${identity.deployment.serviceName}.service`,
    'deploy/tar/nginx.conf.example', 'deploy/docker/compose.yaml', 'deploy/docker/compose.dev.yaml', 'deploy/docker/Dockerfile',
  ];
  for (const path of required) {
    if (!existsSync(`${dir}${path}`)) { violations.push(`${path}: missing product-visible file`); continue; }
    violations.push(...violationsFor(path, read(path), framework, identity.go?.module, new Set(), allowed));
  }
  for (const document of manifest.documents.filter(entry => entry.audiences.includes('project-template'))) {
    if (!existsSync(`${dir}${document.target}`)) { violations.push(`${document.target}: missing template document`); continue; }
    violations.push(...violationsFor(document.target, read(document.target), framework, identity.go?.module, publicReferences, allowed));
  }
  // UI rewrites can introduce visible literals without changing generated HTML or identity files.
  for (const entry of manifest.template_files ?? []) {
    const path = typeof entry === 'string' ? entry : entry.target;
    if (path !== 'cmd/server/commands.go' && (!/^(?:packages\/(?:web-ui|ui|form|theme)\/src\/)/.test(path) || !/\.(?:tsx?|mjs|json)$/.test(path) || /(?:\.test\.|\.gen\.)/.test(path))) continue;
    if (!existsSync(`${dir}${path}`)) { violations.push(`${path}: missing product UI source`); continue; }
    violations.push(...violationsFor(path, read(path), framework, identity.go?.module, new Set(), allowed));
  }
  for (const entry of readdirSync(`${dir}deploy/tar`)) if (new RegExp(framework, 'i').test(entry)) violations.push(`deploy/tar/${entry}: deployment file name still carries the framework identity`);
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (!existsSync(`${root}project.provenance.json`)) { console.log('SKIP product residue scan (framework checkout, not a derived project)'); process.exitCode = 0; }
    else {
      const violations = scanResiduals(root);
      if (violations.length) { console.error(`Product identity residue found:\n${violations.join('\n')}`); process.exitCode = 1; }
      else console.log('PASS product-visible surfaces carry no framework identity');
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
