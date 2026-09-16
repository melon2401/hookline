#!/usr/bin/env node
"use strict";
// Runs whole-extension verdicts over the held-out links (all first reported after the
// tested model stopped learning). The already-reported list is left off: it would know the answers.
// usage: node scripts/compare-model.js test-links.jsonl [model.json] [old-hookline-dir]
const fs = require("node:fs"), path = require("node:path");
const [, , file, modelFile = path.join(__dirname, "../assets/link-model.json"), old] = process.argv;
const F = require("../src/features.js"), M = require("../src/model.js"), L = require("../src/lists.js"), S = require("../src/score.js");
const asset = (n) => fs.readFileSync(path.join(__dirname, "../assets", n));
F.load(JSON.parse(asset("sites.json"))); L.loadPopular(asset("popular.bin")); M.load(JSON.parse(fs.readFileSync(modelFile)));
const rows = fs.readFileSync(file, "utf8").trim().split("\n").map(JSON.parse);
function run(name, verdict) {
  const g = {}, t0 = process.hrtime.bigint();
  for (const r of rows) {
    const l = verdict(r.u);
    for (const k of [r.y ? "phishing, all" : "ordinary, all", `${r.y ? "phishing" : "ordinary"}, ${r.platform ? "free hosting" : "own domain"}`, !r.y && r.held ? "ordinary, unseen sources" : ""]) {
      if (!k) continue; const c = (g[k] ||= { n: 0, flagged: 0, high: 0 }); c.n++; if (l !== "low") c.flagged++; if (l === "high") c.high++;
    }
  }
  const us = Number(process.hrtime.bigint() - t0) / 1e3 / rows.length;
  console.log(`\n${name}  (${us.toFixed(0)} µs per link)`);
  for (const k of Object.keys(g).sort().reverse()) console.log(`  ${k.padEnd(26)} n=${String(g[k].n).padStart(6)}  flagged ${(100 * g[k].flagged / g[k].n).toFixed(2).padStart(6)}%   stopped ${(100 * g[k].high / g[k].n).toFixed(2).padStart(6)}%`);
}
if (old) {
  const save = [globalThis.HooklineScorer, globalThis.HooklineModel];
  const OM = require(path.resolve(old, "src/model.js")), OS = require(path.resolve(old, "src/score.js"));
  const oa = (n) => JSON.parse(fs.readFileSync(path.resolve(old, "assets", n)));
  OM.loadModel(oa("domain-model.json")); OM.loadSuffixes(oa("public-suffixes.json")); globalThis.HooklineModel = OM;
  run("Before (v0.3)", (u) => OS.scoreUrl(u).level); [globalThis.HooklineScorer, globalThis.HooklineModel] = save;
}
run("Now (v1.0)", (u) => S.scoreUrl(u).level);
