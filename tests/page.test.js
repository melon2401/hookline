"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const F = require("../src/features.js"), M = require("../src/model.js"), L = require("../src/lists.js"), S = require("../src/score.js"), P = require("../src/page.js");
const asset = (n) => fs.readFileSync(path.join(__dirname, "../assets", n));
F.load(JSON.parse(asset("sites.json"))); M.load(JSON.parse(asset("link-model.json"))); L.loadPopular(asset("popular.bin")); L.loadCommon(asset("common.bin"));
const judge = (href, facts) => P.judge({ title: "", siteName: "", heading: "", logos: [], formHosts: [], secret: "password", ...facts }, S.scoreUrl(href));

test("a page that claims a brand and wants a password is stopped", () => {
  assert.equal(judge("https://quiet-meadow-films.com/", { title: "Netflix - Sign In", heading: "Netflix" }).level, "high");
  assert.equal(judge("https://some-bakery.ca/wp-content/uploads/x/", { title: "Outlook Web App", heading: "Outlook" }).level, "high");
});
test("a well-known site that was broken into is caught by its page", () => {
  const link = { ...S.scoreUrl("https://some-bakery.ca/img/secure/login"), rank: 1, level: "low" };
  assert.equal(P.judge({ title: "PayPal: Log in", siteName: "", heading: "PayPal", logos: [], formHosts: [], secret: "password" }, link).level, "high");
});
test("real sites are left alone", () => {
  assert.equal(judge("https://www.paypal.com/signin", { title: "Log in to your PayPal account" }), null);
  assert.equal(judge("https://signin.ebay.ca/ws", { title: "Sign in or Register | eBay", heading: "eBay" }), null);
  assert.equal(judge("https://maplewoodceramics.ca/account/login", { title: "Account - Maplewood Ceramics", heading: "Log in" }), null);
});
test("a 'sign in with Google' button is not a claim to be Google", () => assert.equal(judge("https://maplewoodceramics.ca/login", { title: "Log in - Maplewood Ceramics", heading: "Sign in with Google" }), null));
test("tools about a brand are not the brand", () => assert.equal(judge("https://tidy-captions.io/login", { title: "Captions for Instagram - Log in", heading: "Instagram captions" }), null));
test("a doubtful address that wants a password gets a yellow card, not a red one", () => {
  const link = { ...S.scoreUrl("https://maplewoodceramics.ca/login"), level: "medium", reasons: [] };
  assert.equal(P.judge({ title: "Log in", siteName: "", heading: "", logos: [], formHosts: [], secret: "password" }, link).level, "medium");
});
test("a contact form is fine, a mailed password is not", () => {
  assert.equal(judge("https://maplewoodceramics.ca/contact", { formHosts: ["formspree.io"], secret: null }), null);
  assert.equal(judge("https://maplewoodceramics.ca/portal", { formHosts: ["formspree.io"] }).level, "high");
});
test("names built like this month's scams are marked, and only then", () => {
  const u = "https://sp5ct12-tormazi-biz.pages.dev/"; L.setRecent([]); const before = S.scoreUrl(u).level;
  L.setRecent(["sp5ct12-kelmuri-biz", "sp5ct12-mavlori-biz", "sp5ct12-dormazi-biz", "sp5ct12-dormelo-biz-aom", "sp5ct12-tormelo-biz", "sp5ct12-vormazi-biz", "sp5ct12-lormazi-biz", "sp5ct12-tormavi-biz"]);
  assert.equal(S.scoreUrl(u).level, "high", before); assert.equal(S.scoreUrl("https://amir-builds.vercel.app/").level, "low"); L.setRecent([]);
});
