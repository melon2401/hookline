const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Model = require("../src/model.js");

const root = path.join(__dirname, "..");
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
Model.loadModel(read("assets/domain-model.json"));
Model.loadSuffixes(read("assets/public-suffixes.json"));
const fixture = read("tests/fixtures/model-parity.json");

test("FNV-1a matches the reference value", () => {
  assert.equal(Model.fnv1a("a"), 0xe40c292c);
  assert.equal(Model.fnv1a(""), 0x811c9dc5);
});

test("JavaScript scores match the Python model on held-out domains", () => {
  for (const { domain, score } of fixture.scores) {
    assert.ok(Math.abs(Model.scoreDomain(domain) - score) < 1e-4, `${domain}: ${Model.scoreDomain(domain)} vs ${score}`);
  }
});

test("registrable domains match the training pipeline, including PSL wildcards and exceptions", () => {
  for (const { host, domain } of fixture.registrable) assert.equal(Model.registrableDomain(host), domain, host);
});

test("a popular domain stays low while a fresh throwaway domain is flagged", () => {
  assert.equal(Model.assess("www.wikipedia.org").level, "low");
  assert.notEqual(Model.assess("allegro-pm-depozyt61592.cyou").level, "low");
});
