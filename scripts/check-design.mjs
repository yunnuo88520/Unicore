// Author: yunnuo <ymz@ebox.vip>
// Description: Recursively enforce shared tokens and synchronized shell icons.
import ts from 'typescript';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sourceDirs = ['packages/theme/src', 'packages/web-ui/src', 'packages/ui/src', 'packages/form/src'];
const defaultRoot = fileURLToPath(new URL('../', import.meta.url));

/** Walk nested components without following symlinks outside the source boundary. */
export function designSources(root) {
  const walk = directory => readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    if (entry.isSymbolicLink() || entry.name === 'node_modules' || entry.name.startsWith('.')) return [];
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : entry.isFile() && /\.(?:css|tsx?|jsx)$/.test(entry.name) ? [path] : [];
  });
  return sourceDirs.flatMap(dir => existsSync(join(root, dir)) ? walk(join(root, dir)) : []);
}

/** Reject definite feedback mistakes without guessing whether a query has cached data. */
export function checkFeedbackSource(text, name) {
  const kind = name.endsWith('.tsx') || name.endsWith('.jsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  const mutations = new Set();
  const leaf = node => ts.isPropertyAccessExpression(node) ? node.name.text : ts.isIdentifier(node) ? node.text : '';
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
      ts.isCallExpression(node.initializer) && leaf(node.initializer.expression) === 'useMutation') mutations.add(node.name.text);
    ts.forEachChild(node, collect);
  }
  collect(file);
  function has(node, predicate) {
    if (predicate(node)) return true;
    return !!ts.forEachChild(node, child => has(child, predicate));
  }
  function mutationError(node) {
    return has(node, child => ts.isPropertyAccessExpression(child) && ts.isIdentifier(child.expression) &&
      mutations.has(child.expression.text) && ['error', 'isError'].includes(child.name.text));
  }
  function inlineAlert(node) {
    return has(node, child => {
      if (!ts.isJsxOpeningElement(child) && !ts.isJsxSelfClosingElement(child)) return false;
      if (leaf(child.tagName) === 'Alert') return true;
      return child.attributes.properties.some(prop => ts.isJsxAttribute(prop) && prop.name.text === 'role' &&
        prop.initializer && ts.isStringLiteral(prop.initializer) && prop.initializer.text === 'alert');
    });
  }
  function fail(node, reason) {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    throw new Error(`${name}:${line}: ${reason}`);
  }
  function visit(node) {
    if ((ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      mutationError(node.left) && inlineAlert(node.right)) ||
      (ts.isConditionalExpression(node) && mutationError(node.condition) && inlineAlert(node.whenTrue))) {
      fail(node, 'operation failures use a floating message, not an inserted alert');
    }
    if (ts.isBlock(node)) {
      // Only reject sequential handlers in this block. Different if/else or
      // catch branches can intentionally handle different kinds of failures.
      function direct(statement, predicate) {
        if (ts.isFunctionLike(statement) || ts.isIfStatement(statement) || ts.isTryStatement(statement) ||
          ts.isSwitchStatement(statement) || ts.isConditionalExpression(statement) || ts.isBlock(statement)) return false;
        if (predicate(statement)) return true;
        return !!ts.forEachChild(statement, child => direct(child, predicate));
      }
      if (node.statements.some(statement => direct(statement, child => ts.isCallExpression(child) && leaf(child.expression) === 'applyServerError')) &&
        node.statements.some(statement => direct(statement, child => ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression) &&
          child.expression.name.text === 'error' && /^(message|messages)$/.test(child.expression.expression.getText(file))))) {
        fail(node, 'applyServerError already owns feedback; do not also call message.error');
      }
    }
    const hasValidationSlot = target => has(target, child =>
      (ts.isJsxSelfClosingElement(child) || ts.isJsxOpeningElement(child)) &&
      ['FieldFeedback', 'ValidationLine'].includes(leaf(child.tagName)));
    if ((ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && hasValidationSlot(node.right)) ||
      (ts.isConditionalExpression(node) && hasValidationSlot(node.whenTrue))) {
      // Structural visibility (wizard steps) may be conditional. Only reject a
      // slot conditional on the very error which it is meant to reserve room for.
      const condition = (ts.isBinaryExpression(node) ? node.left : node.condition).getText(file);
      if (/\b(?:error|errors|invalid|\w+Error)\b/.test(condition)) fail(node, 'mount the validation slot before an error exists');
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}

export function checkDesignSources(root = defaultRoot) {
  const entries = designSources(root);
  const contents = new Map(entries.map(file => [file, readFileSync(file, 'utf8')]));
  // Definitions may themselves live in nested stylesheet directories.
  const definedTokens = new Set(entries.filter(file => file.endsWith('.css')).flatMap(file => [...contents.get(file).matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1])));
  for (const [file, text] of contents) {
    // Findings surface in CI logs on every OS: report forward slashes regardless
    // of the platform separator so messages stay stable and assertable.
    const name = relative(root, file).replaceAll(sep, '/');
    // Fixtures may deliberately contain undefined variables, raw colors and emoji.
    if (/(?:\.test\.|\.spec\.|__tests__\/)/.test(name)) continue;
    if (name.startsWith('packages/web-ui/src/') && /\.tsx?$/.test(name)) checkFeedbackSource(text, name);
    for (const match of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
      // Template-built presets resolve at runtime; Radix owns its positioning variables.
      if (match[1].endsWith('-') || match[1].startsWith('--radix-')) continue;
      if (!definedTokens.has(match[1])) throw new Error(`${name}: undefined design token ${match[1]}`);
    }
    // Page styles must leave the shared form controls in charge of their fill.
    if (name.startsWith('packages/web-ui/src/') && name.endsWith('.css')) {
      const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, selector, declarations] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/\b(?:input|textarea|select)\b|\[contenteditable|select-trigger/.test(selector)
          && /\bbackground(?:-color)?\s*:|@apply[^;{}]*\bbg-/.test(declarations)) {
          throw new Error(`${name}: form control backgrounds belong to shared UI components (${selector.trim()})`);
        }
      }
    }
    if (!name.includes('.gen.') && (/#[0-9a-f]{3,8}\b/i.test(text) || /\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\s*\(/i.test(text))) {
      throw new Error(`${name}: move raw palette colors into assets/theme/tokens.json`);
    }
    if (/[\u{1F000}-\u{1FAFF}\uFE0F\u20E3]/u.test(text)) throw new Error(`${name}: use Lucide/SVG icons instead of emoji`);
  }
  return entries.length;
}

export function checkDesign(root = defaultRoot) {
  checkDesignSources(root);
  const digest = file => createHash('sha256').update(readFileSync(join(root, file))).digest('hex');
  for (const app of ['web', 'desktop']) for (const [source, target] of [['mark.svg', 'favicon.svg'], ['favicon.ico', 'favicon.ico'], ['icon-180.png', 'apple-touch-icon.png'], ['icon-192.png', 'icon-192.png'], ['icon-512.png', 'icon-512.png']]) {
    if (digest(`assets/brand/${source}`) !== digest(`apps/${app}/public/${target}`)) throw new Error(`${app}/${target} is stale; run pnpm design:generate`);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  checkDesign();
  console.log('PASS recursive shared design tokens and synchronized Web/Desktop brand assets');
}
