// Author: yunnuo <ymz@ebox.vip>
// Description: Copy versioned brand assets and boot splash theme/preset tokens into Web, Wails and native packaging inputs.
import { cpSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const theme=JSON.parse(readFileSync(`${root}assets/theme/resolved.gen.json`,'utf8'));
const tokens=JSON.parse(readFileSync(`${root}assets/theme/tokens.json`,'utf8'));
const identity=JSON.parse(readFileSync(`${root}assets/brand/identity.json`,'utf8'));
if(!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*){2,}$/.test(identity.bundleId))throw new Error('identity.bundleId must be a reverse-domain application identifier');
const lightBoot=`--boot-bg:${theme.light.bg};--boot-surface:${theme.light.surface};--boot-track:${theme.light['surface-alt']};--boot-border:${theme.light.border};--boot-text:${theme.light.text};--boot-muted:${theme.light.muted};--boot-accent:${theme.brand.accent}`;
const darkBoot=`--boot-bg:${theme.dark.bg};--boot-surface:${theme.dark.surface};--boot-track:${theme.dark['surface-alt']};--boot-border:${theme.dark.border};--boot-text:${theme.dark.text};--boot-muted:${theme.dark.muted};--boot-accent:${theme.brand.accent}`;
const presetRules=Object.entries(tokens.presets??{}).map(([name,color])=>`#boot[data-boot-preset=${name}]{--boot-accent:${color}}`).join('');
const bootTokensBlock=`/*boot-tokens*/#boot{${lightBoot}}@media (prefers-color-scheme:dark){#boot:not([data-boot-theme=light]){${darkBoot}}}#boot[data-boot-theme=dark]{${darkBoot}}${presetRules}/*/boot-tokens*/`;
function syncHtml(htmlPath){
  const html=readFileSync(htmlPath,'utf8')
    .replace(/(<meta name="theme-color" content=")[^"]+/,`$1${theme.brand.accent}`)
    .replace(/\/\*boot-tokens\*\/[\s\S]*?\/\*\/boot-tokens\*\//,bootTokensBlock);
  writeFileSync(htmlPath,html);
}
for(const app of ['web','desktop']){
 const target=`${root}apps/${app}/public`;mkdirSync(target,{recursive:true});
 writeFileSync(`${target}/site.webmanifest`,JSON.stringify({name:theme.brand.name,short_name:theme.brand.name,start_url:'/',display:'standalone',background_color:theme.light.bg,theme_color:theme.brand.accent,icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]}));
 syncHtml(`${root}apps/${app}/index.html`);
 if(app==='web')syncHtml(`${root}apps/web/admin.html`);
 for(const [source,name] of [['mark.svg','favicon.svg'],['favicon.ico','favicon.ico'],['icon-180.png','apple-touch-icon.png'],['icon-192.png','icon-192.png'],['icon-512.png','icon-512.png']])cpSync(`${root}assets/brand/${source}`,`${target}/${name}`);
}
mkdirSync(`${root}build/desktop`,{recursive:true});cpSync(`${root}assets/brand/icon-1024.png`,`${root}build/desktop/appicon.png`);

mkdirSync(`${root}build/desktop/windows`,{recursive:true});cpSync(`${root}assets/brand/favicon.ico`,`${root}build/desktop/windows/icon.ico`);

mkdirSync(`${root}build/desktop/darwin`,{recursive:true});
const plist=readFileSync(`${root}assets/native/Info.plist`,'utf8');
for(const dev of [false,true]){
 const content=plist.replaceAll('__UNICORE_BUNDLE_ID__',identity.bundleId+(dev?'.dev':'')).replace('__UNICORE_DEV_NETWORKING__',dev?'<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>':'');
 writeFileSync(`${root}build/desktop/darwin/Info${dev?'.dev':''}.plist`,content);
}

const configPath=`${root}cmd/desktop/wails.json`;const config=JSON.parse(readFileSync(configPath,'utf8'));config.name=theme.brand.name;config.info.productName=theme.brand.name;config.info.comments=`${theme.brand.name} · Go + React`;writeFileSync(configPath,JSON.stringify(config,null,2)+'\n');
