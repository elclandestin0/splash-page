#!/usr/bin/env node
// Bundles index.html and its ES modules into one self-contained page,
// dist/splash-page.html, that loads in a single request and also opens
// straight from disk (file://). No minifier: it drops comment lines,
// indentation and spaces beside punctuation outside strings. That is safe
// only while src/ has no regex literals; the tests compile the bundle.
//
//   node bin/build.js [--out dist/splash-page.html]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TAG = '<script type="module" src="src/main.js"></script>';

// Module files in dependency order (imports before importers).
export function modules(root = ROOT) {
  const out = [], seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/^import[^;]*from\s+"(\.[^"]+)";/gm)) visit(path.resolve(path.dirname(file), m[1]));
    out.push({ file, src });
  };
  visit(path.join(root, "src/main.js"));
  return out;
}

const PUNCT = new Set("{}()[];,:?=<>!&|*/%");

// Removes a space when a neighbour is punctuation that cannot merge with it.
// Strings and template literals are copied untouched.
export function squeeze(line) {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
      out += line.slice(i, j + 1);
      i = j;
    } else if (ch === " " && (PUNCT.has(out[out.length - 1]) || PUNCT.has(line[i + 1]))) continue;
    else out += ch;
  }
  return out;
}

const strip = (s) => s.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//")).map(squeeze).join("\n");

// All modules share one scope in the bundle, where a repeated function name
// silently replaces the earlier one. Refuse to build instead.
export function topNames(mods) {
  const seen = new Map();
  for (const { file, src } of mods) {
    for (const m of src.matchAll(/^(?:export\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (seen.has(m[1])) throw new Error(`top-level name "${m[1]}" is in both ${path.basename(seen.get(m[1]))} and ${path.basename(file)}`);
      seen.set(m[1], file);
    }
  }
  return [...seen.keys()];
}

export function bundle(root = ROOT) {
  const mods = modules(root);
  topNames(mods);
  const js = mods
    .map(({ src }) => strip(src.replace(/^import[^;]*;\n?/gm, "").replace(/^export\s+(?=(function|const|let|class)\b)/gm, "")))
    .join("\n");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  if (!html.includes(TAG)) throw new Error("index.html no longer loads src/main.js");
  return html.replace(TAG, () => `<script>(()=>{"use strict";\n${js}\n})();</script>`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: "string", default: path.join(ROOT, "dist/splash-page.html") } } });
  const html = bundle();
  fs.mkdirSync(path.dirname(values.out), { recursive: true });
  fs.writeFileSync(values.out, html);
  process.stdout.write(`${path.relative(process.cwd(), values.out)}: ${Buffer.byteLength(html)} bytes (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)\n`);
}
