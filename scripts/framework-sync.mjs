// Author: yunnuo <ymz@ebox.vip>
// Description: Three-way upstream template sync: normalize to the framework naming, merge, re-apply the product identity; never force or silently drop product work.
import { execFileSync } from 'node:child_process';

import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalizeRepository, applyIdentity, applyIdentityContent, applyTokens, loadIdentity, reverseRenames, reverseTokenMaps, validateIdentity, applyRepositoryLinks, replaceModuleReferences } from './product-identity.mjs';
import { scanResiduals } from './check-product-residuals.mjs';
import { regularFile, safePath } from './distribution.mjs';

// Every child command gets a total deadline: git and helper calls would otherwise
// hang for hours on a stalled TLS connection inside a degraded runner network window.
const COMMAND_TIMEOUT=30*60*1000;

// In the framework checkout these commands are inactive: without project.provenance.json there is no derived project to sync.
function requireDerived(dir) {
  if (!existsSync(`${dir}/project.provenance.json`)) throw Error('This command runs inside a derived project; project.provenance.json is missing.');
  return JSON.parse(readFileSync(`${dir}/project.provenance.json`, 'utf8'));
}

function git(dir, ...args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT }).trim();
}

function fetchTemplate(dir) {
  let remote;
  try { remote = git(dir, 'remote', 'get-url', 'framework'); } catch { throw Error('Add the read-only framework remote first: git remote add framework <upstream-url>'); }
  try { git(dir, 'fetch', 'framework', 'framework-template'); } catch (error) {
    throw Error(`Fetching framework-template from ${remote} failed; check network and the remote. ${error.stderr ?? error.message}`);
  }
  return git(dir, 'rev-parse', 'FETCH_HEAD');
}

function moduleFiles(dir) {
  regularFile(dir, 'distribution/manifest.json');
  const manifest = JSON.parse(readFileSync(`${dir}/distribution/manifest.json`, 'utf8'));
  const paths = [...manifest.template_files.map(entry => typeof entry === 'string' ? entry : entry.target),
    ...manifest.documents.filter(doc => doc.audiences.includes('project-template')).map(doc => doc.target)];
  return [...new Set(paths.map(safePath))]
    .filter(path => /\.(go|mjs|mts|ts|tsx|json|md|ya?ml|html)$/.test(path) || ['Makefile', 'go.mod', 'Dockerfile'].includes(path.split('/').at(-1)))
    .filter(path => existsSync(`${dir}/${path}`)).map(path => { regularFile(dir, path); return path; });
}

function validateProjectionFiles(dir, state) {
  moduleFiles(dir);
  for (const path of ['product.identity.json', 'project.provenance.json', 'assets/brand/wordmark.svg',
    'deploy/tar/unicore.service', `deploy/tar/${state.identity.deployment.serviceName}.service`,
    'packages/web-ui/src/shell-tools.tsx', '.github/ISSUE_TEMPLATE/config.yml', 'SUPPORT.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md']) {
    if (existsSync(join(dir, path))) regularFile(dir, path);
  }
}

export function applicationRepository(dir, provenance) {
  if (provenance.repository) return normalizeRepository(provenance.repository);
  // Older exports did not record the application's repository. Read the public
  // origin identity without fetching it or persisting any embedded credentials.
  let origin;
  try { origin = git(dir, 'remote', 'get-url', 'origin'); } catch { return null; }
  origin = origin.replace(/^git@([^:]+):/, 'https://$1/');
  try { return normalizeRepository(origin); } catch { return null; }
}

function mergeBase(dir, upstream) {
  try { return git(dir, 'merge-base', 'HEAD', upstream); } catch {
    throw Error('No common ancestor with framework-template; this project was exported before the template branch existed. Re-create the project from a template export that carries template ancestry.');
  }
}

function templateFlavor(dir, commit) {
  try { return JSON.parse(git(dir, 'show', `${commit}:template.flavor.json`)).flavor; } catch { return 'full'; }
}

function applicationFlavor(provenance) {
  return provenance.template_flavor ?? 'full';
}

// Version projections are the only JSON paths a sync may auto-resolve inside
// files that also carry application content. Dependencies, scripts, OpenAPI
// paths and desktop metadata are application work — including same-named
// version fields in business objects, which never match these exact paths.
const versionProjectionPaths = {
  'package.json': [['version']],
  'apps/web/package.json': [['version']],
  'apps/desktop/package.json': [['version']],
  'packages/contracts/package.json': [['version']],
  'packages/sdk/package.json': [['version']],
  'packages/theme/package.json': [['version']],
  'packages/web-ui/package.json': [['version']],
  'packages/contracts/openapi.json': [['info', 'version']],
  'cmd/desktop/wails.json': [['info', 'productVersion']],
  // Wholly generated by scripts/version.mjs: the file is the projection.
  'internal/buildinfo/version.gen.go': null,
};

// Collect the JSON paths where two documents differ (array elements compared
// positionally, so a differing path is exactly where the content diverges).
function differingJsonPaths(a, b, prefix = []) {
  if (a === b) return [];
  const aObject = a !== null && typeof a === 'object';
  const bObject = b !== null && typeof b === 'object';
  if (!aObject || !bObject || Array.isArray(a) !== Array.isArray(b)) return [prefix];
  const out = [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) out.push(...differingJsonPaths(a[key], b[key], [...prefix, key]));
  return out;
}

// Resolve a conflicted version-projection file: rebuild each merge side from
// the conflict hunks (cleanly merged application content is in both), and only
// when every differing path is exactly a projection path does the tool resolve
// — upstream structure plus the application's own version values. Any business
// overlap keeps the whole file conflicted for manual resolution, and the
// application branch never advances while it is unresolved.
function resolveVersionProjectionConflicts(stage, path, projections) {
  const lines = readFileSync(join(stage, path), 'utf8').split('\n');
  const side = keep => {
    const out = [];
    let inHunk = false, oursRegion = false, sawHunk = false;
    for (const line of lines) {
      if (line.startsWith('<<<<<<<')) { inHunk = true; oursRegion = true; sawHunk = true; continue; }
      if (inHunk && line.startsWith('>>>>>>>')) { inHunk = false; continue; }
      if (inHunk && line.startsWith('=======')) { oursRegion = false; continue; }
      if (inHunk && (keep === 'ours') !== oursRegion) continue;
      out.push(line);
    }
    return sawHunk ? JSON.parse(out.join('\n')) : null;
  };
  let ours, theirs;
  try { ours = side('ours'); theirs = side('theirs'); } catch { return false; } // unparsable JSON resolves by hand
  if (!ours || !theirs) return false;
  const allowed = new Set(projections.map(keys => keys.join('.')));
  const differing = differingJsonPaths(ours, theirs);
  if (!differing.length || !differing.every(keys => allowed.has(keys.join('.')))) return false;
  // The application's own projection values win; scripts/version.mjs
  // re-derives the same values from VERSION after the merge.
  for (const keys of projections) {
    let value = ours;
    for (const key of keys) { if (value === null || typeof value !== 'object') { value = undefined; break; } value = value[key]; }
    if (value === undefined) continue;
    let target = theirs;
    for (const key of keys.slice(0, -1)) { target = target?.[key]; if (target === null || typeof target !== 'object') { target = null; break; } }
    if (target && typeof target === 'object') target[keys.at(-1)] = value;
  }
  writeFileSync(join(stage, path), `${JSON.stringify(theirs, null, 2)}\n`);
  return true;
}

function previewConflicts(dir, upstream) {
  try { git(dir, 'merge-tree', '--write-tree', '--name-only', '-z', 'HEAD', upstream); return []; } catch (error) {
    if (error.status !== 1) return null; // Older git without merge-tree; conflicts surface during sync.
    const fields = String(error.stdout ?? '').split('\0').slice(1);
    return fields.slice(0, fields.indexOf('') < 0 ? fields.length : fields.indexOf(''));
  }
}

export function checkTemplate(dir = process.cwd()) {
  const provenance = requireDerived(dir);
  const upstream = fetchTemplate(dir);
  const base = mergeBase(dir, upstream);
  const changed = git(dir, 'diff', '--name-only', `${base}..${upstream}`).split('\n').filter(Boolean);
  return {
    framework_version: provenance.framework_version,
    template_flavor: applicationFlavor(provenance),
    upstream_template_flavor: templateFlavor(dir, upstream),
    flavor_mismatch: applicationFlavor(provenance) !== templateFlavor(dir, upstream),
    local_template_version: git(dir, 'show', `${base}:VERSION`).trim(),
    upstream_template_version: git(dir, 'show', `${upstream}:VERSION`).trim(),
    upstream_commits: Number(git(dir, 'rev-list', '--count', `${base}..${upstream}`)),
    changed_files: changed,
    worktree_clean: git(dir, 'status', '--porcelain') === '',
    up_to_date: base === upstream,
    conflict_files: previewConflicts(dir, upstream),
  };
}

const stateFile = dir => join(dir, 'build/framework-sync-state.json');
const mergePending = dir => existsSync(resolve(dir, git(dir, 'rev-parse', '--git-path', 'MERGE_HEAD')));

function saveState(dir, state) {
  mkdirSync(join(dir, 'build'), { recursive: true });
  writeFileSync(stateFile(dir), JSON.stringify(state, null, 2) + '\n');
}
function pendingState(dir) {
  if (!existsSync(stateFile(dir))) throw Error('No pending framework sync.');
  const state = JSON.parse(readFileSync(stateFile(dir), 'utf8'));
  if (state.project !== realpathSync(dir) || !basename(state.tempRoot ?? '').startsWith('unicore-sync-') || state.worktree !== join(state.tempRoot, 'tree')) throw Error('Invalid framework sync state.');
  // Repository identity comes from git's own absolute path (forced via
  // --path-format): comparing Node-realis paths fails on Windows, where git
  // prints forward slashes and may keep 8.3 short-name components.
  const common = root => git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir').replaceAll('\\', '/').toLowerCase();
  if (common(dir) !== common(state.worktree)) throw Error('Sync worktree belongs to another repository.');
  return state;
}
function cleanup(dir, state) {
  const warnings = [];
  try { git(dir, 'worktree', 'remove', '--force', state.worktree); }
  catch { return ['Could not remove the sync worktree; use framework:sync --abort to clean it up.']; }
  try { rmSync(state.tempRoot, { recursive: true, force: true }); rmSync(stateFile(dir), { force: true }); }
  catch (error) { warnings.push(`Sync temporary files could not be removed: ${error.message}`); }
  return warnings;
}
function unchanged(dir, state) {
  if (git(dir, 'rev-parse', 'HEAD') !== state.originalHead || git(dir, 'symbolic-ref', '--short', 'HEAD') !== state.originalBranch || git(dir, 'status', '--porcelain')) {
    throw Error('The application branch or working tree changed during sync; restore it before continuing, or abort. Nothing was applied.');
  }
}
function finishSync(dir, state) {
  const stage = state.worktree;
  validateProjectionFiles(stage, state);
  const unresolved = git(stage, 'diff', '--name-only', '--diff-filter=U');
  if (unresolved) throw Error(`Resolve and git add these files in ${stage} before continuing:\n${unresolved}`);
  if (!mergePending(stage)) {
    try { git(stage, 'merge-base', '--is-ancestor', state.upstream, 'HEAD'); }
    catch { throw Error('The staged upstream merge is missing; abort this sync and start again.'); }
  }
  if (state.identity.go.module !== state.frameworkIdentity.go.module) for (const path of moduleFiles(stage)) {
    writeFileSync(join(stage, path), replaceModuleReferences(readFileSync(join(stage, path), 'utf8'), state.frameworkIdentity.go.module, state.identity.go.module));
  }
  // Identity and provenance belong to the application, including new upstream defaults.
  // The provenance records both the creation origin and the framework integration this
  // sync is about to land; the block only reaches the application branch through the
  // merge commit, so a failed or aborted sync never claims an integration that did not
  // happen. VERSION keeps the application's own product version.
  const integration = {
    framework_version: state.upstreamVersion,
    source_commit: git(dir, 'log', '-1', '--format=%B', state.upstream).match(/^Source: ([0-9a-f]{40})$/m)?.[1] ?? null,
    template_commit: state.upstream,
  };
  const provenance = JSON.parse(state.provenanceContent);
  provenance.framework_integration = integration;
  provenance.template_flavor = state.upstreamFlavor;
  // Product-owned profiles travel with the original identity, never the upstream allowlist.
  writeFileSync(join(stage, 'product.identity.json'), state.identityContent);
  writeFileSync(join(stage, 'project.provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
  writeFileSync(join(stage, 'template.flavor.json'), `${JSON.stringify({ flavor: state.upstreamFlavor }, null, 2)}\n`);
  // The application's product version is untouchable: whatever VERSION the upstream
  // template carried, the merge keeps the application's own and the version
  // projections regenerate from it below, so upstream structure changes are received
  // at the application's version.
  writeFileSync(join(stage, 'VERSION'), state.applicationVersion);
  applyRepositoryLinks(stage, state.applicationRepository, state.identity.product.slug, provenance.image ?? undefined);
  applyIdentity(stage, state.identity, false);
  applyIdentity(stage, state.identity, true);
  // Real applications ship the version synchronizer; minimal fixtures without it
  // carry no version projections either, so there is nothing to regenerate.
  if (existsSync(join(stage, 'scripts', 'version.mjs'))) {
    execFileSync(process.execPath, [join(stage, 'scripts', 'version.mjs')], { cwd: stage, stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT });
  }
  const residuals = scanResiduals(stage);
  if (residuals.length) throw Error(`Residue scan after sync failed; application branch unchanged:\n${residuals.join('\n')}`);
  git(stage, 'add', '-A');
  if (mergePending(stage) || git(stage, 'status', '--porcelain')) git(stage, 'commit', '-qm', `Sync framework template ${state.upstreamVersion}`);
  const merged = git(stage, 'rev-parse', 'HEAD');
  const changed = git(stage, 'diff', '--name-only', `${state.originalHead}..${merged}`).split('\n').filter(Boolean);
  unchanged(dir, state);
  git(dir, 'merge', '--ff-only', '--no-overwrite-ignore', merged);
  // All fallible validation precedes the fast-forward. Cleanup/report failures
  // are warnings, never a false claim that an already applied merge failed.
  const warnings = cleanup(dir, state);
  const report = { backup_branch: state.backup, upstream_version: state.upstreamVersion, merged_commit: merged,
    files_changed: changed, warnings };
  try {
    writeFileSync(join(dir, 'build', `sync-report-${state.stamp}.md`), `<!-- Author: yunnuo <ymz@ebox.vip> -->\n# Framework template sync ${state.upstreamVersion}\n\n- backup: ${state.backup}\n- merged: ${merged}\n- residuals: PASS\n\nRun make docs, make test and affected builds before pushing. The backup branch preserves the pre-sync source; database rollback requires its own backup.\n`);
  } catch (error) { warnings.push(`Could not write sync report: ${error.message}`); }
  return { ...report, next_steps: ['make docs', 'make test', 'affected builds', 'push after review'] };
}

export function abortTemplateSync(dir = process.cwd()) {
  const state = pendingState(dir);
  const warnings = cleanup(dir, state);
  if (warnings.length) throw Error(warnings.join('\n'));
  return { aborted: true };
}

export function continueTemplateSync(dir = process.cwd()) {
  const state = pendingState(dir);
  unchanged(dir, state);
  return finishSync(dir, state);
}
export function syncTemplate(dir = process.cwd(), { acceptTemplateFlavor = false } = {}) {
  const provenance = requireDerived(dir);
  if (existsSync(stateFile(dir))) throw Error('A sync is pending. Resolve it with framework:sync --continue or discard its isolated worktree with framework:sync --abort.');
  if (git(dir, 'status', '--porcelain')) throw Error(`Commit or stash local changes before syncing:\n${git(dir, 'status', '--porcelain')}`);
  const originalBranch = git(dir, 'symbolic-ref', '--short', 'HEAD');
  const upstream = fetchTemplate(dir);
  const base = mergeBase(dir, upstream);
  if (base === upstream) return { up_to_date: true, upstream_version: git(dir, 'show', `${upstream}:VERSION`).trim() };
  const currentFlavor = applicationFlavor(provenance);
  const upstreamFlavor = templateFlavor(dir, upstream);
  if (currentFlavor !== upstreamFlavor && !acceptTemplateFlavor) {
    throw Error(`Template flavor changed: application ${currentFlavor} -> upstream ${upstreamFlavor}. Review the projected removal and rerun with framework:sync --accept-template-flavor; the application remains unchanged until then.`);
  }
  const applicationRepo = applicationRepository(dir, provenance);

  const tempRoot = mkdtempSync(join(tmpdir(), 'unicore-sync-'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + basename(tempRoot).slice(-6);
  const state = { project: realpathSync(dir), tempRoot, worktree: join(tempRoot, 'tree'), stamp,
    applicationRepository: applicationRepo, backup: `backup/pre-sync-${stamp}`, originalHead: git(dir, 'rev-parse', 'HEAD'), originalBranch, upstream, currentFlavor, upstreamFlavor, acceptTemplateFlavor,
    identity: loadIdentity(dir), frameworkIdentity: validateIdentity(JSON.parse(git(dir, 'show', `${upstream}:product.identity.json`))),
    identityContent: readFileSync(join(dir, 'product.identity.json'), 'utf8'), provenanceContent: readFileSync(join(dir, 'project.provenance.json'), 'utf8'),
    applicationVersion: readFileSync(join(dir, 'VERSION'), 'utf8'),
    upstreamVersion: git(dir, 'show', `${upstream}:VERSION`).trim() };
  let keep = false;
  try {
    git(dir, 'branch', state.backup, state.originalHead);
    git(dir, 'worktree', 'add', '--detach', state.worktree, state.originalHead);
    saveState(dir, state);
    const stage = state.worktree;
    validateProjectionFiles(stage, state);
    for (const {from, to, tokens} of reverseRenames(state.frameworkIdentity, state.identity)) {
      if (!existsSync(join(stage, from))) continue;
      mkdirSync(join(stage, dirname(to)), { recursive: true });
      writeFileSync(join(stage, to), applyTokens(readFileSync(join(stage, from), 'utf8'), tokens));
      git(stage, 'rm', '-q', '--', from);
    }
    for (const [path, tokens] of reverseTokenMaps(state.frameworkIdentity, state.identity, stage)) {
      if (existsSync(join(stage, path))) writeFileSync(join(stage, path), applyTokens(readFileSync(join(stage, path), 'utf8'), tokens));
    }
    applyIdentityContent(stage, state.frameworkIdentity, false);
    if (state.identity.go.module !== state.frameworkIdentity.go.module) for (const path of moduleFiles(stage)) {
      writeFileSync(join(stage, path), replaceModuleReferences(readFileSync(join(stage, path), 'utf8'), state.identity.go.module, state.frameworkIdentity.go.module));
    }
    git(stage, 'add', '-A');
    if (git(stage, 'status', '--porcelain')) git(stage, 'commit', '-qm', 'Normalize product identity to the framework template naming');
    try { git(stage, 'merge', '--no-ff', '--no-commit', upstream); }
    catch (error) {
      const conflicts = git(stage, 'diff', '--name-only', '--diff-filter=U');
      if (!conflicts) throw error;
      // Product-owned surfaces keep the application's side: its product version,
      // release history, rewritten READMEs and its own OTA/trust configuration are
      // never overwritten by the framework template. Version-projection files keep
      // their cleanly merged content and resolve only the exact projection paths;
      // application dependencies, scripts, business API paths — and same-named
      // version fields in business objects — leave the whole file conflicted for
      // manual resolution. Every other conflict stays manual too.
      const ours = new Set(['VERSION', 'CHANGELOG.md', 'README.md', 'README.en.md', 'product.identity.json', 'assets/updates/config.json', 'assets/theme/tokens.json', 'template.flavor.json']);
      const conflicted = conflicts.split('\n').filter(Boolean);
      const resolved = [];
      for (const path of conflicted) {
        if (ours.has(path)) { git(stage, 'checkout', '--ours', '--', path); resolved.push(path); continue; }
        const projections = versionProjectionPaths[path];
        if (projections === null) { git(stage, 'checkout', '--theirs', '--', path); resolved.push(path); continue; } // wholly generated: finishSync rebuilds it from VERSION
        if (projections && resolveVersionProjectionConflicts(stage, path, projections)) resolved.push(path);
      }
      if (resolved.length) {
        writeFileSync(join(stage, 'VERSION'), state.applicationVersion);
        for (const path of resolved) git(stage, 'add', '--', path);
      }
      const remaining = git(stage, 'diff', '--name-only', '--diff-filter=U');
      if (remaining) {
        keep = true;
        throw Error(`Upstream merge conflicts; application branch unchanged. Resolve and git add files in ${stage}, then run framework:sync --continue; or framework:sync --abort.\n${remaining}`);
      }
    }
    return finishSync(dir, state);
  } catch (error) {
    if (!keep) cleanup(dir, state);
    throw error;
  }
}

const root = fileURLToPath(new URL('../', import.meta.url));
// Only act as a CLI when executed directly: verification scripts import these
// functions and carry their own argv (an unguarded argv check once flipped the
// importer's exit code and printed usage noise).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const command = process.argv[2];
if (command === 'check' || command === 'sync') {
  try {
    if (!existsSync(`${root}project.provenance.json`)) {
      console.log(`SKIP framework ${command} (framework checkout, not a derived project)`);
    } else if (command === 'check') {
      const report = checkTemplate(root);
      console.log(report.up_to_date
        ? `PASS framework-template is up to date (${report.local_template_version}); worktree ${report.worktree_clean ? 'clean' : 'dirty'}`
        : `TODO framework-template ${report.local_template_version} -> ${report.upstream_template_version}: ${report.upstream_commits} commits, ${report.changed_files.length} files; worktree ${report.worktree_clean ? 'clean' : 'dirty'}`);
      if (report.flavor_mismatch) console.log(`TODO template flavor ${report.template_flavor} -> ${report.upstream_template_flavor}; use framework:sync --accept-template-flavor after review`);
      if (report.conflict_files?.length) console.log(`Preview conflicts in:\n${report.conflict_files.map(file => `  ${file}`).join('\n')}`);
    } else {
      const option = process.argv[3];
      if (option && !['--continue', '--abort', '--accept-template-flavor'].includes(option)) throw Error('Use framework:sync [--continue|--abort|--accept-template-flavor]');
      const report = option === '--continue' ? continueTemplateSync(root) : option === '--abort' ? abortTemplateSync(root) : syncTemplate(root, { acceptTemplateFlavor: option === '--accept-template-flavor' });
      if (report.aborted) { console.log('Aborted isolated framework sync; application branch unchanged.'); process.exit(0); }
      console.log(report.up_to_date
        ? `PASS framework-template already at ${report.upstream_version}`
        : `Synchronized framework template ${report.upstream_version}; backup ${report.backup_branch}; report ${report.files_changed.length} upstream files`);
      console.log(`Next: ${(report.next_steps ?? ['make docs', 'make test']).join('; ')}`);
      for (const warning of report.warnings ?? []) console.warn(warning);
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
} else if (command) {
  console.error('Use: framework-sync.mjs check|sync');
  process.exitCode = 1;
}
}
