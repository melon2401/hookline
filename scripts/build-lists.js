#!/usr/bin/env node
"use strict";
// Builds the lists in assets/. Reads lists only; never opens a link.
// usage: node scripts/build-lists.js --top top-1m.csv --reported links.txt --common pieces.txt --listed scam-sites.txt --feed openphish.json
const fs = require("node:fs"), path = require("node:path");
const F = require("../src/features.js"), L = require("../src/lists.js");
const arg = (n) => process.argv[process.argv.indexOf(`--${n}`) + 1];
const asset = (n) => path.join(__dirname, "../assets", n);
F.load(JSON.parse(fs.readFileSync(asset("sites.json"), "utf8")));
const top = fs.readFileSync(arg("top"), "utf8").trim().split("\n").map((l) => l.trim().split(",")[1]);
fs.writeFileSync(asset("popular.bin"), L.pack([L.build(top.slice(0, 1e4), 20, 13), L.build(top.slice(0, 1e5), 14, 9), L.build(top, 9, 6)]));
L.loadPopular(fs.readFileSync(asset("popular.bin")));
const keys = new Set();
for (const u of fs.readFileSync(arg("reported"), "utf8").split("\n")) { try { L.keysFor(u).forEach((k) => keys.add(k)); } catch { /* skip */ } }
fs.writeFileSync(asset("reported.bin"), L.pack([L.build([...keys], 24, 16)]));
if (process.argv.includes("--common")) {
  const pieces = fs.readFileSync(arg("common"), "utf8").split("\n").filter(Boolean);
  fs.writeFileSync(asset("common.bin"), L.pack([L.build(pieces, 16, 11)]));
}
if (process.argv.includes("--listed")) { // well-known sites are left out: the list is only used where few people go
  const names = fs.readFileSync(arg("listed"), "utf8").split("\n").filter((n) => { const p = n.includes(".") ? F.parseHost(n) : null; return p && !p.ip && (p.platform || L.tier(n) === 0); });
  fs.writeFileSync(asset("listed.bin"), L.pack([L.build(names, 19, 13)])); console.log(names.length, "listed sites");
}
if (process.argv.includes("--feed")) { // names reported in the last 30 days, so campaign matching works from the first minute
  const feed = Object.entries(JSON.parse(fs.readFileSync(arg("feed"), "utf8"))), last = feed.reduce((m, [, d]) => (d > m ? d : m), "").slice(0, 10);
  const from = new Date(Date.parse(last) - 30 * 864e5).toISOString().slice(0, 10), days = {};
  const taken = new Set();
  for (const [u, d] of feed) { if (d < from) continue; let n = ""; try { n = L.nameOf(u).split("|")[0]; } catch { /* skip */ } if (n && !taken.has(n)) { taken.add(n); (days[d.slice(0, 10)] ||= []).push(n); } }
  fs.writeFileSync(asset("recent.json"), JSON.stringify(days));
}
console.log(keys.size, "reported keys;", fs.statSync(asset("popular.bin")).size, fs.statSync(asset("reported.bin")).size, "bytes");
