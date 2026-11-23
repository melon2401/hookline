"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const F = require("../src/features.js"), M = require("../src/model.js"), L = require("../src/lists.js"), S = require("../src/score.js");
const asset = (n) => fs.readFileSync(path.join(__dirname, "../assets", n));
F.load(JSON.parse(asset("sites.json"))); M.load(JSON.parse(asset("link-model.json"))); L.loadPopular(asset("popular.bin")); L.loadReported(asset("reported.bin")); L.loadCommon(asset("common.bin")); L.loadListed(asset("listed.bin"));
const level = (u, o) => S.scoreUrl(u, o).level;

test("browser scores match the training code", () => {
  for (const { u, r, s } of JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/links-parity.json")))) assert.ok(Math.abs(M.score(F.describe(u, r)) - s) < 0.02, u);
});
test("everyday sites stay silent", () => {
  for (const u of ["https://www.google.com/search?q=login", "https://accounts.google.com/v3/signin", "https://www.paypal.com/signin", "https://github.com/login", "https://uwaterloo.ca/",
    "https://learn.uwaterloo.ca/d2l/login", "https://www.interac.ca/en/", "https://secure.royalbank.com/login", "https://bit.ly/3xYz", "https://t.co/abc", "http://neverssl.com", "https://en.wikipedia.org/wiki/Phishing",
    "http://192.168.1.1/admin", "http://localhost:3000/login", "mailto:a@b.co", "javascript:void(0)"]) assert.equal(level(u), "low", u);
});
test("fakes of famous names are stopped", () => {
  for (const u of ["https://netflix-billing-update.com", "https://interac-etransfer-deposit.top/", "https://paypal.com.et/login", "https://secure-paypal-login.pages.dev/verify"]) assert.equal(level(u), "high", u);
});
test("an address hidden behind an @ is stopped", () => assert.equal(level("https://www.paypal.com@evil-host.top/"), "high"));
test("a link that says one site and opens another is marked", () => {
  assert.notEqual(level("https://some-quiet-place.net/a", { text: "paypal.com" }), "low");
  assert.equal(level("https://www.paypal.com/ca/home", { text: "paypal.com" }), "low");
  assert.equal(level("https://t.co/xyz", { text: "nytimes.com" }), "low");
});
test("wrapped links are judged by where they go", () => {
  assert.equal(level("https://www.google.com/url?q=https%3A%2F%2Fnetflix-billing-update.com"), "high");
  assert.equal(level("https://l.facebook.com/l.php?u=https%3A%2F%2Fuwaterloo.ca"), "low");
});
test("reported links match with or without www, http and a trailing slash", () => {
  L.setFresh(["http://www.some-reported-shop.example/pay/"]);
  assert.equal(level("https://some-reported-shop.example/pay"), "high"); L.setFresh([]);
});
test("one reported page does not condemn a shared or popular site", () => {
  L.setFresh(["https://github.com/bad/repo", "https://bad-one.pages.dev/x"]);
  assert.equal(level("https://github.com/good/repo"), "low"); assert.equal(level("https://bad-one.pages.dev/other"), "high"); assert.equal(level("https://pages.dev/"), "low"); L.setFresh([]);
});
test("site names respect country and free-hosting suffixes", () => {
  assert.equal(F.parseHost("www.bbc.co.uk").site, "bbc.co.uk"); assert.equal(F.parseHost("a.b.pages.dev").site, "b.pages.dev");
  assert.equal(F.parseHost("login.foo.weebly.com").platform, true); assert.equal(F.parseHost("vercel.app").platform, false);
});
test("the broad public list never marks a well-known site", () => {
  L.setListed(["github.com", "uwaterloo.ca", "quiet-corner-notes.ca"]);
  assert.equal(level("https://github.com/a/b"), "low"); assert.equal(level("https://uwaterloo.ca/"), "low"); assert.notEqual(level("https://quiet-corner-notes.ca/"), "low"); L.setListed([]);
});
