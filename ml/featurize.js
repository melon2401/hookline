#!/usr/bin/env node
"use strict";
// Reads {"u": url, "r": popularity tier} lines, writes the exact browser features for training.
// usage: node ml/featurize.js links.jsonl out-prefix
const fs = require("node:fs"), path = require("node:path"), readline = require("node:readline");
const F = require("../src/features.js");
F.load(JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/sites.json"), "utf8")));
const [, , input, prefix] = process.argv;
const w = (n) => fs.openSync(`${prefix}.${n}`, "w");
const files = { hi: w("host.idx"), hp: w("host.len"), pi: w("path.idx"), pp: w("path.len"), d: w("dense"), m: w("meta") };
const put = (fd, T, a) => fs.writeSync(fd, new Uint8Array(new T(a).buffer));
(async () => {
  let n = 0, buf = { hi: [], hp: [], pi: [], pp: [], d: [], m: [] };
  const flush = () => {
    put(files.hi, Int32Array, buf.hi); put(files.hp, Int32Array, buf.hp); put(files.pi, Int32Array, buf.pi);
    put(files.pp, Int32Array, buf.pp); put(files.d, Float32Array, buf.d); fs.writeSync(files.m, buf.m.join(""));
    for (const k in buf) buf[k] = [];
  };
  for await (const line of readline.createInterface({ input: fs.createReadStream(input) })) {
    const { u, r } = JSON.parse(line);
    let f = null;
    try { f = F.describe(u, r || 0); } catch { /* unparseable */ }
    if (!f) { buf.hp.push(0); buf.pp.push(0); for (const _ of F.DENSE) buf.d.push(0); buf.m.push("\t\t0\t\n"); }
    else {
      for (const i of f.host) buf.hi.push(i); buf.hp.push(f.host.size);
      for (const i of f.path) buf.pi.push(i); buf.pp.push(f.path.size);
      for (const v of f.dense) buf.d.push(v);
      buf.m.push(`${f.parts.site}\t${f.parts.owner}\t${f.parts.platform ? 1 : 0}\t${f.parts.suffix}\n`);
    }
    if (++n % 5000 === 0) flush();
  }
  flush();
  console.log(n, "links featurized");
})();
