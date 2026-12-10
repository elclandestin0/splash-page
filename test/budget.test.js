import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { bundle, modules, topNames, squeeze, ROOT } from "../bin/build.js";

const LOAD_BUDGET = 50 * 1024;

test("the shipped page is one file of at most 50 KB, uncompressed", () => {
  const html = bundle();
  const bytes = Buffer.byteLength(html);
  assert.ok(bytes <= LOAD_BUDGET, `${bytes} bytes > ${LOAD_BUDGET}`);
  assert.doesNotMatch(html, /<script[^>]+src=/, "no second request for a script");
  assert.doesNotMatch(html, /<link\b/, "no stylesheets or fonts to fetch");
});

test("the bundled script compiles and keeps every module's top-level names", () => {
  const html = bundle();
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new vm.Script(js));
  for (const name of topNames(modules())) assert.match(js, new RegExp(`\\b(function|const|let|class) ${name.replace("$", "\\$")}\\b`), name);
});

test("the bundler refuses two modules declaring the same top-level name", () => {
  assert.throws(() => topNames([{ file: "a.js", src: "function frame() {}" }, { file: "b.js", src: "export function frame() {}" }]), /frame/);
});

test("squeeze drops spaces only where tokens cannot merge", () => {
  assert.equal(squeeze("const a = b + c ? d : e;"), "const a=b + c?d:e;");
  assert.equal(squeeze("x = a - -b;"), "x=a - -b;");
  assert.equal(squeeze('f("a = b", `x ${y} = z`) ;'), 'f("a = b",`x ${y} = z`);');
  assert.equal(squeeze("return -1"), "return -1");
});

test("the source has no regex literals, which squeeze could corrupt", () => {
  for (const { file, src } of modules()) {
    const code = src.replace(/`[^`]*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /(^|[=(,:!&|?{};]\s*)\/[^/*\s]/m, path.relative(ROOT, file));
  }
});

test("nothing comes from the network", () => {
  const files = ["index.html", ...modules().map((m) => path.relative(ROOT, m.file))];
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.doesNotMatch(s, /https?:\/\//, `${f} has a URL`);
    assert.doesNotMatch(s, /\bfetch\(|XMLHttpRequest|WebSocket|@import|url\(/, `${f} fetches something`);
  }
});

test("src/core stays pure: no DOM, no timers, no randomness", () => {
  for (const f of fs.readdirSync(path.join(ROOT, "src/core"))) {
    const s = fs.readFileSync(path.join(ROOT, "src/core", f), "utf8");
    assert.doesNotMatch(s, /\b(document|window|requestAnimationFrame|performance|Date\.now|Math\.random|localStorage)\b/, f);
    assert.doesNotMatch(s, /from\s+"\.\.\/(view|main|audio)/, `${f} imports the browser layer`);
  }
});

test("no environment variables anywhere", () => {
  for (const dir of ["src", "src/core", "src/view", "bin", "tools"]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith(".js"))) {
      assert.doesNotMatch(fs.readFileSync(path.join(ROOT, dir, f), "utf8"), /process\.env|import\.meta\.env/, `${dir}/${f}`);
    }
  }
});
