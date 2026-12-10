#!/usr/bin/env node
// Static file server for the game, on localhost only. "/" is the shipped
// single-file build, bundled fresh on every request, so the page you play is
// the page that ships. "/index.html" is the unbundled ES-module version, for
// debugging with readable stack traces.
//
//   node bin/serve.js [--port 5190] [--host 127.0.0.1]

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { bundle } from "./build.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
};

const { values } = parseArgs({
  options: { port: { type: "string", default: "5190" }, host: { type: "string", default: "127.0.0.1" } },
});

export function resolveRequest(root, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, "http://localhost").pathname);
  } catch {
    return null;
  }
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = path.resolve(root, `.${pathname}`);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return file;
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  if (new URL(req.url, "http://localhost").pathname === "/") {
    let html;
    try { html = bundle(ROOT); } catch (err) { res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end(String(err)); return; }
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Content-Length": Buffer.byteLength(html), "Cache-Control": "no-store" });
    res.end(req.method === "HEAD" ? undefined : html);
    return;
  }
  const file = resolveRequest(ROOT, req.url);
  if (!file) {
    res.writeHead(400).end("bad request");
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": "no-store",
    });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(file).pipe(res);
  });
});

server.listen(Number(values.port), values.host, () => {
  process.stdout.write(`Splash Page: http://${values.host}:${values.port}/\n`);
});
