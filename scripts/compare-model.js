#!/usr/bin/env node
"use strict";
// Replays the held-out links in date order through the whole checker. For a link first reported
// on day D, Hookline only knows names reported in the 30 days before D. The exact already-reported
// list stays off: it would know the answers.
// usage: node scripts/compare-model.js test-links.jsonl openphish.json listed-by-day.json [model.json]
const fs = require("node:fs"), path = require("node:path");
const [, , file, feedFile, listedFile, modelFile = path.join(__dirname, "../assets/link-model.json")] = process.argv;
const F = require("../src/features.js"), M = require("../src/model.js"), L = require("../src/lists.js"), S = require("../src/score.js");
const asset = (n) => fs.readFileSync(path.join(__dirname, "../assets", n));
F.load(JSON.parse(asset("sites.json"))); L.loadPopular(asset("popular.bin")); L.loadCommon(asset("common.bin")); M.load(JSON.parse(fs.readFileSync(modelFile)));
const listed = JSON.parse(fs.readFileSync(listedFile, "utf8")); // sites that were on the public list before that day
const rows = fs.readFileSync(file, "utf8").trim().split("\n").map(JSON.parse), byDay = {}, first = {};
for (const [u, d] of Object.entries(JSON.parse(fs.readFileSync(feedFile, "utf8")))) { let n; try { n = L.nameOf(u); } catch { continue; } if (n && (!first[n] || d < first[n])) first[n] = d; }
for (const [n, d] of Object.entries(first)) (byDay[d.slice(0, 10)] ||= []).push(n.split("|")[0]);
const days = [...new Set(rows.filter((r) => r.y).map((r) => r.d))].sort(), queue = {};
let seed = 2401; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (const r of rows) (queue[r.y ? r.d : days[Math.floor(rnd() * days.length)]] ||= []).push(r);
const back = (d, n) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);
const plain = {}, live = {}, full = {};
const tally = (g, r, l) => { for (const k of [`${r.y ? "phishing" : "ordinary"}, all`, `${r.y ? "phishing" : "ordinary"}, ${r.platform ? "free hosting" : "own domain"}`, ...(!r.y && r.held ? ["ordinary, unseen sources"] : [])]) { const c = (g[k] ||= [0, 0, 0]); c[0]++; if (l !== "low") c[1]++; if (l === "high") c[2]++; } };
for (const d of days) {
  const names = []; for (let i = 1; i <= 30; i += 1) names.push(...(byDay[back(d, i)] || []));
  L.setRecent([]); for (const r of queue[d]) tally(plain, r, S.scoreUrl(r.u).level);
  L.setRecent(names); for (const r of queue[d]) tally(live, r, S.scoreUrl(r.u).level);
  L.setListed(listed[d] || []); for (const r of queue[d]) tally(full, r, S.scoreUrl(r.u).level); L.setListed([]);
}
for (const [name, g] of [["Address alone", plain], ["Address + this month's name patterns", live], ["Address + name patterns + public list", full]]) {
  console.log(`\n${name}`);
  for (const k of Object.keys(g).sort().reverse()) console.log(`  ${k.padEnd(26)} n=${String(g[k][0]).padStart(6)}  flagged ${(100 * g[k][1] / g[k][0]).toFixed(2).padStart(6)}%   stopped ${(100 * g[k][2] / g[k][0]).toFixed(2).padStart(6)}%`);
}
