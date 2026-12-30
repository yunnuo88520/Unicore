// Author: yunnuo <ymz@ebox.vip>
// Description: Reject untranslated interface literals and incomplete bilingual catalogs before builds and in CI.
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,relative,dirname,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const chinese=/[\u3400-\u9fff]/;
const parameters=text=>[...text.matchAll(/\{\{(\w+)\}\}/g)].map(match=>match[1]).sort().join(',');
/** Statically validate module-owned catalogs without executing application code. */
export function registeredCatalogs(filename, text, readJSON = path => JSON.parse(readFileSync(resolve(dirname(filename), path), 'utf8'))) {
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, filename.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return analyzeRegisteredCatalogs(source, readJSON);
}
function analyzeRegisteredCatalogs(source, readJSON) {
  const filename = source.fileName;
  const bindings = new Map(), dictionaries = [], errors = [], catalogNodes = new Set();
  for (const node of source.statements) {
    if (ts.isVariableStatement(node)) for (const declaration of node.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) bindings.set(declaration.name.text, declaration.initializer);
    }
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.importClause?.name && node.moduleSpecifier.text.startsWith('.') && node.moduleSpecifier.text.endsWith('.json')) bindings.set(node.importClause.name.text, node.moduleSpecifier.text);
  }
  function dictionary(node, seen = new Set()) {
    if (!node) throw Error('missing dictionary');
    if (typeof node === 'string') return readJSON(node);
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return dictionary(node.expression, seen);
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'defineMessages') return dictionary(node.arguments[0], seen);
    if (ts.isIdentifier(node) && bindings.has(node.text) && !seen.has(node.text)) return dictionary(bindings.get(node.text), new Set([...seen, node.text]));
    if (!ts.isObjectLiteralExpression(node)) throw Error('use a static object, local constant or relative JSON import');
    catalogNodes.add(node);
    const result = {};
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) { Object.assign(result, dictionary(property.expression, seen)); continue; }
      if (!ts.isPropertyAssignment(property) || !(ts.isStringLiteral(property.name) || ts.isIdentifier(property.name)) || !(ts.isStringLiteral(property.initializer) || ts.isNoSubstitutionTemplateLiteral(property.initializer))) throw Error('message keys and translations must be literal strings');
      Object.defineProperty(result, property.name.text, { value: property.initializer.text, enumerable: true, configurable: true, writable: true });
    }
    return result;
  }
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'registerMessages') {
      try {
        const locale = node.arguments[0];
        if (!locale || !ts.isStringLiteral(locale) || !['en', 'zh-CN'].includes(locale.text)) throw Error('use a literal en or zh-CN locale');
        const messages = dictionary(node.arguments[1]);
        if (!messages || typeof messages !== 'object' || Array.isArray(messages)) throw Error('messages must be a dictionary');
        errors.push(...inspectCatalog(messages).map(error => `${filename}: ${error}`));
        dictionaries.push({ locale: locale.text, messages });
      } catch (error) { errors.push(`${filename}: Invalid registerMessages catalog: ${error.message}`); }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { dictionaries, errors, catalogNodes };
}
export function inspectSource(filename,text,catalog,readJSON){
  const source=ts.createSourceFile(filename,text,ts.ScriptTarget.Latest,true,filename.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const registered=analyzeRegisteredCatalogs(source,readJSON ?? (path=>JSON.parse(readFileSync(resolve(dirname(filename),path),'utf8'))));
  const errors=[...registered.errors];
  catalog=Object.assign({},catalog,...registered.dictionaries.filter(item=>item.locale==='en').map(item=>item.messages));
  const report=(node,message)=>{const {line,character}=source.getLineAndCharacterOfPosition(node.getStart(source));errors.push(`${filename}:${line+1}:${character+1} ${message}`);};
  function approved(node){
    let child=node;
    for(let parent=node.parent;parent;child=parent,parent=parent.parent){
      if(ts.isCallExpression(parent)&&parent.arguments[0]===child&&['t','defineMessages'].includes(parent.expression.getText(source)))return true;
      if(ts.isJsxElement(parent)||ts.isJsxSelfClosingElement(parent)||ts.isBlock(parent))return false;
    }
    return false;
  }
  function visit(node){
    // Registration dictionaries are validated as catalogs, not rendered interface literals.
    if(registered.catalogNodes.has(node))return;
    if(ts.isCallExpression(node)&&node.expression.getText(source)==='registerMessages')return;
    if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)||ts.isJsxText(node)||ts.isTemplateHead(node)||ts.isTemplateMiddle(node)||ts.isTemplateTail(node)){
      const value=node.text;
      if(chinese.test(value)){
        if(!approved(node))report(node,'Interface Chinese must use t() or a defineMessages() dictionary; business samples belong in fixtures/data.');
        else if(!catalog[value]?.trim())report(node,`Missing English catalog entry: ${value}`);
      }
    }
    if(ts.isCallExpression(node)&&node.expression.getText(source)==='t'&&node.arguments[0]&&ts.isTemplateExpression(node.arguments[0]))report(node,'Use named interpolation instead of a dynamic translation key.');
    ts.forEachChild(node,visit);
  }
  visit(source);return errors;
}
export function inspectCatalog(catalog){
  return Object.entries(catalog).flatMap(([key,value])=>typeof value!=='string'||!value.trim()?[`Empty translation: ${key}`]:parameters(key)!==parameters(value)?[`Translation parameters differ: ${key}`]:[]);
}
export function inspectMetadata(filename,text,catalog){
  // The settings registry uses ordered literal fields; permissions use named UI fields.
  const patterns=filename.replaceAll('\\','/').includes('/settings/')
    ? [/\{\s*"[\w.]+"\s*,\s*"\w+"\s*,\s*"\w+"\s*,\s*("(?:\\.|[^"\\])*")/g,/\bLabel:\s*("(?:\\.|[^"\\])*")/g]
    : [/\b(?:Name|Description|Group):\s*("(?:\\.|[^"\\])*")/g];
  const errors=[];
  for(const pattern of patterns)for(const match of text.matchAll(pattern)){
    const label=JSON.parse(match[1]);
    if(chinese.test(label)&&!catalog[label]?.trim())errors.push(`${filename}: metadata missing English: ${label}`);
  }
  return errors;
}
function files(directory){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(resolve(directory,entry.name)):[resolve(directory,entry.name)]);}
export function checkI18n(root){
  const catalogs=['en','license.en','updates.en'].map(name=>JSON.parse(readFileSync(resolve(root,`packages/web-ui/src/locales/${name}.json`),'utf8')));
  const catalog=Object.assign({},...catalogs),errors=inspectCatalog(catalog);
  const seen=new Set();for(const values of catalogs)for(const key of Object.keys(values)){if(seen.has(key))errors.push(`Duplicate catalog key across features: ${key}`);seen.add(key);}
  const sources=[];
  for(const directory of ['packages/web-ui/src','packages/ui/src','packages/form/src','packages/theme/src','apps/web/src','apps/desktop/src']){
    const base=resolve(root,directory);if(!existsSync(base))continue;
    for(const file of files(base))if(/\.tsx?$/.test(file)&&!/\.(test|spec|gen)\.|\.d\.ts$/.test(file))sources.push({file,text:readFileSync(file,'utf8')});
  }
  const readJSON=file=>path=>{
    const full=resolve(dirname(file),path);
    const rel=relative(root,full);
    if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('module catalogs must stay inside the project');
    return JSON.parse(readFileSync(full,'utf8'));
  };
  for(const {file,text} of sources){
    const registered=registeredCatalogs(relative(root,file),text,readJSON(file));
    for(const {locale,messages} of registered.dictionaries)if(locale==='en')Object.assign(catalog,messages);
  }
  for(const {file,text} of sources)errors.push(...inspectSource(relative(root,file),text,catalog,readJSON(file)));
  const settings=resolve(root,'internal/settings');
  if(existsSync(settings))for(const file of files(settings).filter(file=>file.endsWith('.go')&&!file.endsWith('_test.go'))){
    errors.push(...inspectMetadata(relative(root,file),readFileSync(file,'utf8'),catalog));
  }
  const permissions=resolve(root,'internal/platform/roles.go');
  if(existsSync(permissions))errors.push(...inspectMetadata('internal/platform/roles.go',readFileSync(permissions,'utf8'),catalog));
  const spec=JSON.parse(readFileSync(resolve(root,'packages/contracts/openapi.json'),'utf8'));
  for(const {message} of Object.values(spec['x-error-codes']))if(!catalog[message])errors.push(`Contract error missing English: ${message}`);
  return errors;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const errors=checkI18n(resolve(fileURLToPath(new URL('..',import.meta.url))));
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('PASS bilingual UI literals, catalogs, interpolation and contract errors');
}
