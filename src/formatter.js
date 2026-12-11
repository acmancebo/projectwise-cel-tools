"use strict";

const MULTI = ["&&", "||", "==", "!=", "<=", ">="];
const OPERATORS = new Set([...MULTI, "+", "-", "*", "/", "%", "!", "<", ">", "=", "?", ":"]);

function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (text.startsWith("//", i)) {
      let j = text.indexOf("\n", i); if (j < 0) j = text.length;
      out.push({type:"comment", value:text.slice(i,j)}); i=j; continue;
    }
    if (text.startsWith("/*", i)) {
      let j = text.indexOf("*/", i+2); j = j < 0 ? text.length : j+2;
      out.push({type:"comment", value:text.slice(i,j)}); i=j; continue;
    }
    if (c === '"' || c === "'") {
      const q=c; let j=i+1;
      while (j<text.length) { if (text[j]==="\\") { j+=2; continue; } if (text[j]===q) { j++; break; } j++; }
      out.push({type:"string", value:text.slice(i,j)}); i=j; continue;
    }
    const two=text.slice(i,i+2);
    if (MULTI.includes(two)) { out.push({type:"op",value:two}); i+=2; continue; }
    if ("()[]{},.".includes(c)) { out.push({type:"punct",value:c}); i++; continue; }
    if (OPERATORS.has(c)) { out.push({type:"op",value:c}); i++; continue; }
    let j=i+1;
    while (j<text.length && !/\s/.test(text[j]) && !"()[]{},.+-*/%!?=:<>&|\"'".includes(text[j])) j++;
    out.push({type:"word",value:text.slice(i,j)}); i=j;
  }
  return out;
}

function minify(text) {
  const t=tokenize(text); let s="";
  for (let i=0;i<t.length;i++) {
    const x=t[i], p=t[i-1];
    const need=p && ((p.type==="word"||p.type==="string") && (x.type==="word"||x.type==="string"));
    s += (need?" ":"") + x.value;
  }
  return s;
}

// Finds the matching open/close index for every bracket token ("(" "[" "{" ")" "]" "}").
function matchBrackets(toks) {
  const match = new Array(toks.length).fill(-1);
  const opens = new Set(["(", "[", "{"]);
  const closesFor = { ")": "(", "]": "[", "}": "{" };
  const stack = [];
  for (let i = 0; i < toks.length; i++) {
    const v = toks[i].value;
    if (opens.has(v)) { stack.push(i); continue; }
    if (closesFor[v]) {
      const open = stack.pop();
      if (open !== undefined) { match[open] = i; match[i] = open; }
    }
  }
  return match;
}

// Renders tokens[start..end] on a single line with idiomatic spacing (no wrapping).
function renderFlat(toks, start, end) {
  let s = "";
  for (let i = start; i <= end; i++) {
    const cur = toks[i], prev = i > start ? toks[i - 1] : null;
    s += (prev ? spaceBetween(prev, cur) : "") + cur.value;
  }
  return s;
}

function spaceBetween(prev, cur) {
  const p = prev.value, c = cur.value;
  if (c === "," || c === ")" || c === "]" || c === "}" || c === ".") return "";
  if (p === "." || p === "(" || p === "[" || p === "!") return "";
  if (c === "(" || c === "[") return (prev.type === "word" || p === ")" || p === "]") ? "" : " ";
  return " ";
}

// Finds indices of tokens matching pred that sit at the top level of [start,end] (i.e. not inside a nested bracket pair).
function topLevelIndices(toks, matches, start, end, pred) {
  const res = [];
  let i = start;
  while (i <= end) {
    if (matches[i] > i) { i = matches[i] + 1; continue; }
    if (pred(toks[i].value)) res.push(i);
    i++;
  }
  return res;
}

// Splits [start,end] into alternating code/comment segments at top-level comment tokens.
function splitByTopLevelComments(toks, matches, start, end) {
  const segments = [];
  let segStart = start, i = start;
  while (i <= end) {
    if (matches[i] > i) { i = matches[i] + 1; continue; }
    if (toks[i].type === "comment") {
      if (segStart <= i - 1) segments.push({ start: segStart, end: i - 1, isComment: false });
      segments.push({ start: i, end: i, isComment: true });
      segStart = i + 1;
    }
    i++;
  }
  if (segStart <= end) segments.push({ start: segStart, end, isComment: false });
  if (segments.length === 0) segments.push({ start, end, isComment: false });
  return segments;
}

function render(toks, matches, start, end, level, opts) {
  if (start > end) return [];
  const ind = " ".repeat(level * opts.indentSize);

  const segments = splitByTopLevelComments(toks, matches, start, end);
  if (segments.length > 1) {
    const out = [];
    for (const seg of segments) {
      out.push(...(seg.isComment ? [ind + toks[seg.start].value] : render(toks, matches, seg.start, seg.end, level, opts)));
    }
    return out;
  }
  if (segments[0].isComment) return [ind + toks[segments[0].start].value];

  const flat = renderFlat(toks, start, end);
  if (ind.length + flat.length <= opts.maxLineLength) return [ind + flat];

  const commas = topLevelIndices(toks, matches, start, end, v => v === ",");
  if (commas.length) {
    const out = [];
    let s = start;
    for (const ci of commas) {
      const seg = render(toks, matches, s, ci - 1, level, opts);
      if (seg.length) seg[seg.length - 1] += ",";
      out.push(...seg);
      s = ci + 1;
    }
    out.push(...render(toks, matches, s, end, level, opts));
    return out;
  }

  if (opts.breakBeforeLogicalOperators) {
    const logicals = topLevelIndices(toks, matches, start, end, v => v === "&&" || v === "||");
    if (logicals.length) {
      const out = [];
      let s = start;
      for (const li of logicals) {
        out.push(...render(toks, matches, s, li - 1, level, opts));
        s = li;
      }
      out.push(...render(toks, matches, s, end, level, opts));
      return out;
    }
  }

  const qs = topLevelIndices(toks, matches, start, end, v => v === "?");
  const cs = topLevelIndices(toks, matches, start, end, v => v === ":");
  if (qs.length && cs.length && qs[0] < cs[0]) {
    const q = qs[0], c = cs[0];
    return [
      ...render(toks, matches, start, q - 1, level, opts),
      ...render(toks, matches, q, c - 1, level, opts),
      ...render(toks, matches, c, end, level, opts),
    ];
  }

  for (let i = start; i <= end; i++) {
    const v = toks[i].value;
    if ((v === "(" || v === "[" || v === "{") && matches[i] > i) {
      const close = matches[i];
      if (close === i + 1) { i = close; continue; } // empty group, nothing to break onto its own line
      const prefix = renderFlat(toks, start, i);
      const inner = render(toks, matches, i + 1, close - 1, level + 1, opts);
      const suffix = render(toks, matches, close, end, level, opts);
      return [ind + prefix, ...inner, ...suffix];
    }
  }

  return [ind + flat];
}

function formatCel(text, options={}) {
  const opts = {
    indentSize: options.indentSize || 4,
    maxLineLength: options.maxLineLength || 100,
    breakBeforeLogicalOperators: options.breakBeforeLogicalOperators !== false,
  };
  const toks = tokenize(text);
  if (!toks.length) return "";
  const matches = matchBrackets(toks);
  return render(toks, matches, 0, toks.length - 1, 0, opts).join("\n");
}

// A .cel file is really PowerShell that embeds a CEL expression inside an @"..."@ / @'...'@ here-string.
// Locates those here-string blocks so the rest of the tooling only touches the CEL content.
function findCelBlocks(text) {
  const blocks = [];
  const re = /@"([\s\S]*?)"@|@'([\s\S]*?)'@/g;
  let m;
  while ((m = re.exec(text))) {
    const content = m[1] !== undefined ? m[1] : m[2];
    const contentStart = m.index + 2;
    blocks.push({ start: m.index, end: m.index + m[0].length, contentStart, contentEnd: contentStart + content.length });
  }
  return blocks;
}

// Formats a whole .cel document: only the CEL content inside @"..."@/@'...'@ blocks is reformatted,
// the surrounding PowerShell is left untouched. Falls back to treating the whole text as raw CEL
// when no here-string block is present.
function formatDocument(text, options={}) {
  const blocks = findCelBlocks(text);
  if (!blocks.length) return formatCel(text, options);
  const baseIndent = " ".repeat(options.indentSize || 4);
  let out = "", cursor = 0;
  for (const b of blocks) {
    out += text.slice(cursor, b.contentStart);
    const inner = text.slice(b.contentStart, b.contentEnd).trim();
    const formatted = inner ? formatCel(inner, options).split("\n").map(l => baseIndent + l).join("\n") : "";
    out += "\n" + formatted + "\n";
    cursor = b.contentEnd;
  }
  out += text.slice(cursor);
  return out;
}

module.exports={tokenize,minify,formatCel,findCelBlocks,formatDocument};
