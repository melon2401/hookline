#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const readline = require("node:readline");

function parseArgs(argv) {
  const args = { size: 4194304, hashes: 7 };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--input") args.input = argv[++i];
    else if (argv[i] === "--output") args.output = argv[++i];
    else if (argv[i] === "--size") args.size = Number(argv[++i]);
    else if (argv[i] === "--hashes") args.hashes = Number(argv[++i]);
  }
  if (!args.input || !args.output) throw new Error("Usage: node scripts/build-reputation.js --input online-valid.csv --output assets/reputation.json");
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

function hash32(value, seed) {
  let hash = seed >>> 0;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= hash >>> 13;
  }
  return hash >>> 0;
}

async function main() {
  const args = parseArgs(process.argv);
  const urls = new Set();
  const input = readline.createInterface({ input: fs.createReadStream(args.input), crlfDelay: Infinity });
  let urlIndex = 1;
  let first = true;
  for await (const line of input) {
    if (!line.trim()) continue;
    const fields = parseCsv(line);
    if (first) {
      first = false;
      const index = fields.indexOf("url");
      if (index >= 0) { urlIndex = index; continue; }
    }
    try {
      const url = new URL(fields[urlIndex]);
      url.hash = "";
      urls.add(url.href);
    } catch {}
  }

  const bits = Buffer.alloc(Math.ceil(args.size / 8));
  for (const url of urls) {
    const h1 = hash32(url, 2166136261);
    const h2 = hash32(url, 2246822519) || 1;
    for (let i = 0; i < args.hashes; i += 1) {
      const index = ((h1 + Math.imul(i, h2)) >>> 0) % args.size;
      bits[index >>> 3] |= 1 << (index & 7);
    }
  }

  const output = {
    version: 1,
    source: "PhishTank verified online feed",
    generatedAt: new Date().toISOString(),
    entries: urls.size,
    size: args.size,
    hashes: args.hashes,
    bits: bits.toString("base64")
  };
  fs.writeFileSync(args.output, `${JSON.stringify(output)}\n`);
  console.log(`Wrote ${urls.size} hashed URLs to ${args.output} (${bits.length} bytes)`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
