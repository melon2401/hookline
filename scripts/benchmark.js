#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const readline = require("node:readline");
const { scoreUrl, loadReputation } = require("../src/score.js");

function parseArgs(argv) {
  const args = { limit: 5000 };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--phishing") args.phishing = argv[++i];
    else if (argv[i] === "--benign") args.benign = argv[++i];
    else if (argv[i] === "--limit") args.limit = Number(argv[++i]);
    else if (argv[i] === "--reputation") args.reputation = argv[++i];
  }
  if (!args.phishing || !args.benign) {
    throw new Error("Usage: node scripts/benchmark.js --phishing FILE --benign FILE [--limit 5000]");
  }
  return args;
}

function parseCsv(line) {
  const fields = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { fields.push(value); value = ""; }
    else value += char;
  }
  fields.push(value);
  return fields;
}

async function readPhishing(path, limit) {
  const urls = [];
  const input = readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
  let urlIndex = 1;
  let first = true;
  for await (const line of input) {
    if (!line.trim()) continue;
    const fields = parseCsv(line);
    if (first) {
      first = false;
      const headerIndex = fields.indexOf("url");
      if (headerIndex >= 0) { urlIndex = headerIndex; continue; }
    }
    if (fields[urlIndex]) urls.push(fields[urlIndex]);
    if (urls.length >= limit) break;
  }
  return urls;
}

async function readBenign(path, limit) {
  const urls = [];
  const input = readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
  for await (const line of input) {
    if (!line.trim()) continue;
    const fields = parseCsv(line);
    const domain = fields.length > 1 ? fields[1] : fields[0];
    if (domain && domain !== "domain") urls.push(`https://${domain}/`);
    if (urls.length >= limit) break;
  }
  return urls;
}

function tally(urls) {
  const counts = { low: 0, medium: 0, high: 0 };
  const examples = { low: [], medium: [], high: [] };
  for (const url of urls) {
    const level = scoreUrl(url).level;
    counts[level] += 1;
    if (examples[level].length < 5) examples[level].push(url);
  }
  return { counts, examples, total: urls.length };
}

function pct(value, total) {
  return total ? Number((100 * value / total).toFixed(2)) : 0;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.reputation) loadReputation(JSON.parse(fs.readFileSync(args.reputation, "utf8")));
  const [phishing, benign] = await Promise.all([
    readPhishing(args.phishing, args.limit),
    readBenign(args.benign, args.limit)
  ]);
  const phish = tally(phishing);
  const good = tally(benign);
  const detected = phish.counts.medium + phish.counts.high;
  const falsePositive = good.counts.medium + good.counts.high;
  const report = {
    generatedAt: new Date().toISOString(),
    reputation: args.reputation || null,
    sampleSize: { phishing: phish.total, benign: good.total },
    phishing: phish.counts,
    benign: good.counts,
    metrics: {
      phishingRecallPercent: pct(detected, phish.total),
      highRiskRecallPercent: pct(phish.counts.high, phish.total),
      falsePositivePercent: pct(falsePositive, good.total),
      specificityPercent: pct(good.counts.low, good.total)
    },
    diagnosticExamples: {
      missedPhishing: phish.examples.low,
      falsePositives: [...good.examples.medium, ...good.examples.high].slice(0, 5)
    }
  };
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
