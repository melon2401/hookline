#!/usr/bin/env node
"use strict";
// Builds assets/popular.bin and assets/reported.bin. Reads lists only; never opens a link.
// usage: node scripts/build-lists.js --top top-1m.csv --reported links.txt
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
console.log(keys.size, "reported keys;", fs.statSync(asset("popular.bin")).size, fs.statSync(asset("reported.bin")).size, "bytes");
