#!/usr/bin/env node
"use strict";
// Compares Hookline's rules-only scorer with rules + trained domain model on the
// time-held-out test split written by ml/train.py. Scores URL strings only; never
// visits them. The reputation Bloom filter is NOT loaded: it was built from the
// same feed snapshot and would leak test answers.
const fs = require("node:fs");
const path = require("node:path");
const { scoreUrl } = require("../src/score.js");
const Model = require("../src/model.js");

const root = path.join(__dirname, "..");
const split = JSON.parse(fs.readFileSync(path.join(root, ".benchmark/test-split.json"), "utf8"));

function evaluate(label) {
  const c = { tp: 0, fn: 0, fp: 0, tn: 0, highTp: 0, highFp: 0 };
  for (const { domain, label: y } of split) {
    const level = scoreUrl(`https://${domain}/`).level;
    const flagged = level !== "low";
    if (y === 1) { flagged ? c.tp++ : c.fn++; if (level === "high") c.highTp++; }
    else { flagged ? c.fp++ : c.tn++; if (level === "high") c.highFp++; }
  }
  const pos = c.tp + c.fn, neg = c.fp + c.tn;
  const pct = (n, d) => `${(100 * n / d).toFixed(2)}%`;
  console.log(`${label.padEnd(26)} recall ${pct(c.tp, pos).padStart(7)}  FPR ${pct(c.fp, neg).padStart(6)}  | high-risk recall ${pct(c.highTp, pos).padStart(7)}  high-risk FPR ${pct(c.highFp, neg)}`);
  return c;
}

const pos = split.filter((s) => s.label === 1).length;
console.log(`Held-out test: ${pos} phishing domains first reported from Oct 2026, ${split.length - pos} benign domains\n`);
evaluate("Rules only (v0.2)");
Model.loadModel(JSON.parse(fs.readFileSync(path.join(root, "assets/domain-model.json"), "utf8")));
Model.loadSuffixes(JSON.parse(fs.readFileSync(path.join(root, "assets/public-suffixes.json"), "utf8")));
evaluate("Rules + trained model (v0.3)");
