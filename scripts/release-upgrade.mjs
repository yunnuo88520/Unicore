// Author: yunnuo <ymz@ebox.vip>
// Description: Resolve the published upgrade source and check all downloaded evidence before signing.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const read = path => readFileSync(path, 'utf8').trim();
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function compare(a, b) {
  const right = b.split('.').map(BigInt);
  for (const [index, part] of a.split('.').map(BigInt).entries()) {
    if (part !== right[index]) return part > right[index] ? 1 : -1;
  }
  return 0;
}

export function resolveBaseline({ releases, version, ref, derived }, resolveTag) {
  if (!Array.isArray(releases) || !versionPattern.test(version)) throw Error('Invalid release history or candidate version');
  let latest;
  for (const release of releases) {
    if (typeof release?.draft !== 'boolean' || typeof release.prerelease !== 'boolean') throw Error('Malformed release history');
    if (release.draft || release.prerelease) continue;
    const tag = release.tag_name;
    if (typeof tag !== 'string' || !tag.startsWith('v') || !versionPattern.test(tag.slice(1))) throw Error('Invalid stable release tag');
    // Only the framework designated 0.1.x experimental. Applications own their history.
    if (!derived && tag.startsWith('v0.1.')) continue;
    if (!latest || compare(tag.slice(1), latest) > 0) latest = tag.slice(1);
  }
  if (!latest) {
    if (ref !== 'none' || !derived) throw Error('Missing published baseline: only a new application may use none');
    return { revision: 'none', version: 'none' };
  }
  if (compare(version, latest) <= 0) throw Error('Candidate must be newer than the latest stable release');
  const tag = 'v' + latest;
  const { revision, recordedVersion } = resolveTag(tag);
  if (!/^[0-9a-f]{40}$/.test(revision) || recordedVersion !== latest) throw Error('Published tag and VERSION disagree');
  if (ref !== tag && ref !== revision) throw Error('Expected the latest stable tag or its full commit: ' + tag);
  return { revision, version: latest };
}

export function verifyEvidence(root, { revision, version, target, targetVersion }) {
  if (!/^[0-9a-f]{40}$/.test(target) || !versionPattern.test(targetVersion)) throw Error('Invalid candidate identity');
  const first = revision === 'none';
  if (first ? version !== 'none' : !/^[0-9a-f]{40}$/.test(revision) || !versionPattern.test(version) || compare(version, targetVersion) >= 0 || revision === target) {
    throw Error('Invalid baseline identity');
  }
  for (const driver of ['sqlite', 'postgres', 'mysql']) {
    const filename = first ? 'upgrade-baseline.json' : 'upgrade-' + driver + '.json';
    const evidence = JSON.parse(read(join(root, 'upgrade-evidence-' + driver, filename)));
    const expected = { driver, to_revision: target, to_version: targetVersion };
    if (first) Object.assign(expected, { baseline: true, from_ref: 'none' });
    else Object.assign(expected, {
      from_revision: revision, from_version: version, upgrade: true, restart: true, restore_old_binary: true,
    });
    for (const [field, value] of Object.entries(expected)) {
      if (evidence[field] !== value) throw Error(driver + ' upgrade evidence mismatch: ' + field);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const version = read('VERSION');
  if (process.argv[2] === 'resolve') {
    const pages = JSON.parse(read(process.argv[3]));
    if (!Array.isArray(pages) || !pages.length || !pages.every(Array.isArray)) throw Error('Missing release history');
    const baseline = resolveBaseline({
      releases: pages.flat(), version, ref: env.UPGRADE_FROM_REF, derived: existsSync('project.provenance.json'),
    }, tag => {
      const revision = git('rev-parse', '--verify', 'refs/tags/' + tag + '^{commit}');
      git('merge-base', '--is-ancestor', revision, 'HEAD');
      return { revision, recordedVersion: git('show', revision + ':VERSION') };
    });
    appendFileSync(env.GITHUB_OUTPUT, 'revision=' + baseline.revision + '\nversion=' + baseline.version + '\n');
  } else if (process.argv[2] === 'verify') {
    verifyEvidence(process.argv[3], {
      revision: env.BASELINE_REVISION, version: env.BASELINE_VERSION, target: env.GITHUB_SHA, targetVersion: version,
    });
  } else throw Error('Expected resolve or verify');
}
