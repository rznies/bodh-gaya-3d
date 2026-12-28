// Lints the GLSL shader blocks of the city's source with no browser, GPU or Wine:  node tools/check-shaders.mjs [--strict] [--list]
//   --strict   texture2D(/ns(/dFdx(/dFdy(/fwidth( inside an if/else/for/while count as errors instead of warnings
//   --list     also print every shader block found, to check the classifier
//
// Reads js/shade/*.js, js/lmshade.js and js/extras/bodhgaya/*.js as text and pulls the GLSL out of their template literals and
// quoted strings, so the browser import map ('three') is never needed. Runs in well under 2 s. Every finding prints as
// file:line: rule: snippet; the exit code is 1 when there is at least one error, 0 otherwise.
//
// Rules:
//   reserved-word              a word GLSL ES reserves for future use (or made a keyword in ES 3.00) declared as a variable,
//                              parameter, field or function name. Microsoft's D3D compiler refuses these through ANGLE, which is
//                              what broke `float active` in street-mode.js (WO-074).
//   typo-semicolon-in-parens   a `;` inside an expression's parentheses, as in `vec4(1.;)` — the seven-weeks.js:237 DEPTH_FS typo.
//   typo-double-semicolon      a doubled `;;` outside a for header.
//   unbalanced-braces          `{` and `}` that do not pair up within one shader block (comments ignored).
//   unbalanced-parens          `(` and `)` that do not pair up within one shader block (comments ignored).
//   branch-<call>              texture2D(/ns(/dFdx(/dFdy(/fwidth( inside an if/else/for/while: the Direct3D compiler lays out every
//                              branch at once and can take minutes over them (X3595). Warning by default, error with --strict.
//                              Pre-existing upstream (Bangkok) sites this ticket does not fix are skipped through ALLOWLIST below.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { strict: { type: 'boolean' }, list: { type: 'boolean' } } });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Pre-existing upstream (Bangkok) shader code that this ticket does not fix — those files are outside WO-078's scope — as
// `file:line` of the restricted call (source line, 1-based). Skipped in both modes and counted in the summary line; an entry
// that matches nothing prints a note, so when upstream fixes a site (or lines shift) the list gets updated instead of silently
// rotting. Everything else — including new branch calls in these same files — is still caught, as a warning or with --strict
// as an error.
const ALLOWLIST = new Set([
  'js/shade/road.js:102', // ns() inside `if (near > .01)`
  'js/shade/road.js:138', // dFdx/dFdy inside `if (c < 4.5)`
  'js/shade/road.js:202', // ns() inside an else block
  'js/shade/road.js:203', // fwidth() inside an else block
  'js/shade/tree.js:207', // dFdx/dFdy inside `if (vK.z < 1.)`
  'js/shade/tree.js:209', // texture2D() inside `if (vK.z < 1.)`
  'js/shade/tree.js:225', // ns() inside `if (vK.z < 1.)`
  'js/shade/tree.js:239', // ns() inside `if (bark > .5)`
  'js/shade/tree.js:241', // ns() inside `if (bark > .5)`
  'js/shade/tree.js:243', // fwidth() in a single-statement if
  'js/shade/tree.js:244', // fwidth() in a single-statement if
  'js/shade/tree.js:250', // dFdx/dFdy inside `if (bark > .5)`
  'js/shade/tree.js:263', // texture2D() in an if condition (NEAR_SH)
  'js/lmshade.js:130', // dFdx/dFdy inside `if (gl)`
]);

// ---- which files ----
const files = [
  ...fs.readdirSync(path.join(root, 'js/shade')).filter((f) => f.endsWith('.js')).map((f) => `js/shade/${f}`),
  'js/lmshade.js',
  ...fs.readdirSync(path.join(root, 'js/extras/bodhgaya')).filter((f) => f.endsWith('.js')).map((f) => `js/extras/bodhgaya/${f}`),
].filter((f) => fs.existsSync(path.join(root, f)));

// ---- 1. pull every string literal out of a JavaScript source, with its starting line (1-based) ----
// Template-literal `${...}` interpolations are blanked to spaces (newlines kept, so line numbers stay true) and scanned as code,
// which also finds the string literals nested inside them; each nested string saves and restores the enclosing template's text
// and line. Regex literals are skipped with the usual heuristic: a `/` starts a regex after an opening punctuator or a keyword
// like `return`, and divides after a value. String escapes are kept raw.
function extractStrings(src) {
  const found = [];
  let i = 0,
    line = 1,
    mode = 'code',
    braceDepth = 0,
    last = '',
    word = '',
    quoteLine = 0,
    buf = '',
    interpStart = 0,
    inClass = false;
  const stack = [], // {resume:'code', braceDepth, saveBuf, saveLine} or {resume:'tmpl'} for a ${ ... } interpolation
    n = src.length,
    isWord = (c) => /[A-Za-z0-9_$]/.test(c),
    regexAfter = (t) =>
      t === '' ||
      (t.length === 1 && '(,=:[!&|?{};+-*%^~<>'.includes(t)) ||
      /^(return|typeof|case|in|of|new|delete|void|do|else|instanceof|yield|await)$/.test(t),
    blank = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = src[i];
    if (c === '\n') line++;
    if (mode === 'code') {
      if (c === '/' && src[i + 1] === '/') { mode = 'line'; i += 2; continue; }
      if (c === '/' && src[i + 1] === '*') { mode = 'block'; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') {
        if (word) { last = word; word = ''; }
        stack.push(c === '`' ? { resume: 'code', braceDepth, saveBuf: buf, saveLine: quoteLine } : { resume: 'code', saveBuf: buf, saveLine: quoteLine });
        mode = c === '`' ? 'tmpl' : c === "'" ? 'single' : 'double';
        quoteLine = line; buf = ''; i++; continue;
      }
      if (c === '/' && regexAfter(last)) { if (word) { last = word; word = ''; } mode = 'regex'; inClass = false; i++; continue; }
      if (isWord(c)) { word += c; i++; continue; }
      if (word) { last = word; word = ''; }
      if (/\s/.test(c)) { i++; continue; }
      last = c;
      if (c === '{') braceDepth++;
      else if (c === '}') {
        if (braceDepth === 0 && stack.length && stack[stack.length - 1].resume === 'tmpl') {
          buf += blank(src.slice(interpStart, i));
          stack.pop();
          mode = 'tmpl';
          last = '';
        } else if (braceDepth > 0) braceDepth--;
      }
      i++; continue;
    }
    if (mode === 'tmpl') {
      if (c === '\\') { buf += c + (src[i + 1] ?? ''); i += 2; continue; }
      if (c === '`') {
        found.push({ text: buf, line: quoteLine });
        const back = stack.pop() ?? { saveBuf: '', saveLine: quoteLine, braceDepth: 0 };
        buf = back.saveBuf;
        quoteLine = back.saveLine;
        braceDepth = back.braceDepth ?? 0;
        mode = 'code'; last = '`'; word = ''; i++; continue;
      }
      if (c === '$' && src[i + 1] === '{') {
        stack.push({ resume: 'tmpl' });
        mode = 'code'; braceDepth = 0; interpStart = i + 2; last = '('; word = ''; i += 2; continue;
      }
      buf += c; i++; continue;
    }
    if (mode === 'single' || mode === 'double') {
      if (c === '\\') { buf += c + (src[i + 1] ?? ''); i += 2; continue; }
      if ((mode === 'single' && c === "'") || (mode === 'double' && c === '"')) {
        found.push({ text: buf, line: quoteLine });
        const back = stack.pop() ?? { saveBuf: '', saveLine: quoteLine };
        buf = back.saveBuf;
        quoteLine = back.saveLine;
        mode = 'code'; last = c; word = ''; i++; continue;
      }
      buf += c; i++; continue;
    }
    if (mode === 'regex') {
      if (c === '\\') { i += 2; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) { mode = 'code'; last = '/'; word = ''; i++; continue; }
      i++; continue;
    }
    if (mode === 'line') { if (c === '\n') mode = 'code'; i++; continue; }
    // block comment
    if (c === '*' && src[i + 1] === '/') { mode = 'code'; i += 2; continue; }
    i++;
  }
  return found;
}

// ---- 2. is a string a GLSL block? ----
// Strong signals always mean GLSL; otherwise two or more weak ones. UI text, HTML and CSS in the same files stay out.
const GLSL_STRONG = [
  /\bgl_(FragColor|FragDepth|Position|PointSize|VertexID|InstanceID|FragCoord|PointCoord)\b/,
  /\bvoid\s+main\s*\(/,
  // a function definition with a body: `vec3 helper(vec2 p) {` — helper chunks have no main() of their own
  /\b(void|float|int|bool|vec[234]|[ib]vec[234]|mat[234]\w*)\s+[A-Za-z_]\w*\s*\([^()]*\)\s*\{/,
  /^\s*#\s*(version|define|undef|ifdef|ifndef|elif|else|endif|extension|pragma|error|line)\b/m,
  /\b(uniform|varying|attribute)\s+(lowp\s+|mediump\s+|highp\s+)?[A-Za-z_]/,
  /\bprecision\s+(lowp|mediump|highp)\s+/,
];
const GLSL_WEAK = [
  /\bvec[234]\s*\(/,
  /\b[ib]vec[234]\s*\(/,
  /\bmat[234]\w*\s*\(/,
  /\b(vec[234]|[ib]vec[234]|mat[234]\w*|float|int|bool)\s+[A-Za-z_]\w*\s*[=;,)/{(]/,
  /\b(mix|clamp|normalize|dot|cross|texture2D|textureLod|texture|dFdx|dFdy|fwidth|smoothstep|step|fract|mod|atan|length|distance|reflect|refract|pow|exp|exp2|log|log2|sqrt|abs|sign|floor|ceil|min|max|sin|cos|tan|asin|acos|discard)\s*[(;]/,
  /\b(varying|attribute|uniform)\b/,
  /\bgl_\w+/,
];
const isGlsl = (text) => GLSL_STRONG.some((re) => re.test(text)) || GLSL_WEAK.filter((re) => re.test(text)).length >= 2;

// ---- 3. GLSL comment stripper and tokenizer (line numbers are 0-based within the block) ----
function stripComments(text) {
  let out = '',
    i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') out += ' ', i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) out += text[i] === '\n' ? '\n' : ' ', i++;
      out += '  ';
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

// Tokens are single characters or whole identifiers/numbers; `#` directive lines are flagged so the branch parser can ignore
// their keywords. A `\` at end of line (macro continuation) is dropped.
function tokenizeGlsl(text) {
  const tokens = [];
  let line = 0,
    i = 0,
    directive = false,
    lineStart = true;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '\n') { line++; i++; lineStart = true; directive = false; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\\') { i++; continue; }
    if (lineStart && c === '#') directive = true;
    lineStart = false;
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(text[j])) j++;
      tokens.push({ v: text.slice(i, j), line, directive });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_.]/.test(text[j])) j++;
      tokens.push({ v: text.slice(i, j), line, directive });
      i = j;
      continue;
    }
    tokens.push({ v: c, line, directive });
    i++;
  }
  return tokens;
}

// ---- 4. the rules ----
// Words GLSL ES 1.00 §3.4 reserves for future use, plus the ones ES 3.00 reserves or made keywords (common, partition, active,
// resource, patch, sample, and the interpolation qualifiers). ANGLE refuses all of them when it translates to HLSL for D3D.
const RESERVED = new Set(
  (
    'asm active class common union enum typedef template this resource goto inline noinline public static extern external ' +
    'interface long short double half fixed unsigned superp input output filter sizeof cast namespace using patch sample partition ' +
    'packed switch default volatile centroid flat smooth noperspective ' +
    'hvec2 hvec3 hvec4 dvec2 dvec3 dvec4 fvec2 fvec3 fvec4 sampler3DRect ' +
    'image1D image2D image3D imageCube iimage1D iimage2D iimage3D iimageCube'
  ).split(' '),
);
const TYPES = new Set(
  (
    'float int void bool vec2 vec3 vec4 ivec2 ivec3 ivec4 bvec2 bvec3 bvec4 ' +
    'mat2 mat3 mat4 mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4 ' +
    'sampler2D sampler3D samplerCube sampler2DShadow samplerCubeShadow sampler2DArray samplerCubeArray sampler2DMS struct'
  ).split(' '),
);
const BANNED = new Set(['texture2D', 'ns', 'dFdx', 'dFdy', 'fwidth']);

// [start, end] token-index spans of every if/else/for/while statement, header and body included. `else if` leaves the inner if
// to its own span. Single-statement bodies run to their `;`. Keywords on `#` directive lines are ignored.
function branchRegions(T) {
  const paren = new Map(),
    brace = new Map(),
    stack = [];
  for (let i = 0; i < T.length; i++) {
    const v = T[i].v;
    if (v === '(' || v === '{') stack.push(i);
    else if (v === ')' || v === '}') {
      const open = stack.pop();
      if (open === undefined) continue;
      if ((v === ')' && T[open].v === '(') || (v === '}' && T[open].v === '{')) (v === ')' ? paren : brace).set(open, i);
    }
  }
  const statementEnd = (from) => {
    let depth = 0;
    for (let j = from; j < T.length; j++) {
      const v = T[j].v;
      if (v === '(' || v === '{') depth++;
      else if (v === ')' || v === '}') { if (depth === 0) return j - 1; depth--; }
      else if (v === ';' && depth === 0) return j;
    }
    return T.length - 1;
  };
  const regions = [];
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.directive) continue;
    if (t.v === 'if' || t.v === 'for' || t.v === 'while') {
      if (T[i + 1]?.v !== '(') continue;
      const close = paren.get(i + 1);
      if (close === undefined) continue;
      const body = close + 1;
      const end = T[body]?.v === '{' ? (brace.get(body) ?? T.length - 1) : statementEnd(body);
      regions.push([i, Math.max(end, close)]);
    } else if (t.v === 'else') {
      const body = i + 1;
      if (T[body]?.v === 'if') continue;
      const end = T[body]?.v === '{' ? (brace.get(body) ?? T.length - 1) : statementEnd(body);
      regions.push([i, end]);
    }
  }
  return regions;
}

// ---- 5. run ----
const findings = []; // {file, line, rule, snippet, fatal}
const seen = new Set();
const allowlistHit = new Set();
let blocks = 0;

for (const file of files) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const srcLines = src.split('\n');
  const snippet = (line) => (srcLines[line - 1] ?? '').trim().slice(0, 160);
  const report = (line, rule, fatal) => {
    const key = `${file}:${line}:${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file, line, rule, snippet: snippet(line), fatal });
  };

  for (const str of extractStrings(src)) {
    if (!isGlsl(str.text)) continue;
    blocks++;
    if (o.list) console.log(`${file}:${str.line}: block: ${str.text.trim().slice(0, 80).replace(/\s+/g, ' ')}`);
    const T = tokenizeGlsl(stripComments(str.text));
    const at = (tok) => str.line + tok.line;

    // reserved words declared as names
    for (let i = 0; i + 2 < T.length; i++) {
      if (!TYPES.has(T[i].v) || !RESERVED.has(T[i + 1].v)) continue;
      const after = T[i + 2].v;
      if (after.length === 1 && '=;,()[{'.includes(after)) report(at(T[i + 1]), `reserved-word '${T[i + 1].v}'`, true);
    }

    // typos and balance, in one pass; braces and parens keep separate stacks so each rule blames its own token
    const braces = [];
    const parens = [];
    for (let i = 0; i < T.length; i++) {
      const v = T[i].v;
      if (v === '{') braces.push(T[i]);
      else if (v === '(') parens.push({ tok: T[i], forHeader: T[i - 1]?.v === 'for' });
      else if (v === '}') {
        if (braces.length) braces.pop();
        else report(at(T[i]), 'unbalanced-braces', true);
      } else if (v === ')') {
        if (parens.length) parens.pop();
        else report(at(T[i]), 'unbalanced-parens', true);
      } else if (v === ';') {
        const top = parens[parens.length - 1];
        if (top && !top.forHeader) report(at(T[i]), 'typo-semicolon-in-parens', true);
        if (T[i - 1]?.v === ';' && !(top && top.forHeader)) report(at(T[i]), 'typo-double-semicolon', true);
      }
    }
    for (const t of braces) report(at(t), 'unbalanced-braces', true);
    for (const p of parens) report(at(p.tok), 'unbalanced-parens', true);

    // restricted calls inside branches
    const regions = branchRegions(T);
    for (let i = 0; i + 1 < T.length; i++) {
      if (!BANNED.has(T[i].v) || T[i + 1].v !== '(') continue;
      if (!regions.some(([a, b]) => i >= a && i <= b)) continue;
      const line = at(T[i]);
      const key = `${file}:${line}`;
      if (ALLOWLIST.has(key)) { allowlistHit.add(key); continue; }
      report(line, `branch-${T[i].v}()`, o.strict);
    }
  }
}

for (const key of ALLOWLIST) if (!allowlistHit.has(key)) console.log(`note: allowlist entry matched nothing: ${key}`);

let errors = 0,
  warnings = 0;
for (const f of findings) {
  if (f.fatal) errors++;
  else warnings++;
  console.log(`${f.fatal ? 'error' : 'warning'}: ${f.file}:${f.line}: ${f.rule}: ${f.snippet}`);
}
console.log(
  `check-shaders: ${files.length} files, ${blocks} shader blocks, ${errors} errors, ${warnings} warnings` +
    `${allowlistHit.size ? `, ${allowlistHit.size} allowlisted upstream sites skipped` : ''}${o.strict ? ' (strict)' : ''}`,
);
process.exit(errors ? 1 : 0);
