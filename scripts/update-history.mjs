// Author: yunnuo <ymz@ebox.vip>
// Description: Generate offline release history from the single Changelog/version sources.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function renderHistory(source) {
  const matches=[...source.matchAll(/^## (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?) — (\d{4}-\d{2}-\d{2})\s*$/gm)];
  // A stable release carries no prerelease suffix; offline clients treat this flag as the update trust boundary.
  const releases=matches.map((m,i)=>({version:m[1],published_at:m[2]+'T00:00:00Z',notes:source.slice(m.index+m[0].length,matches[i+1]?.index??source.length).trim(),prerelease:m[1].includes('-'),url:'',assets:[]}));
  return JSON.stringify({author:'yunnuo <ymz@ebox.vip>',releases},null,2)+'\n';
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const data=renderHistory(readFileSync('CHANGELOG.md','utf8'));
  const path='assets/updates/history.gen.json';
  if(process.argv.includes('--check')){if(readFileSync(path,'utf8')!==data)throw Error('Offline update history drift; run make docs');}
  else writeFileSync(path,data);
}
