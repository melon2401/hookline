const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreUrl, isPrivateIpv4, loadReputation, reputationHasUrl } = require("../src/score.js");

test("ordinary HTTPS domains remain low risk", () => {
  assert.equal(scoreUrl("https://www.wikipedia.org/wiki/Phishing").level, "low");
});

test("URL shorteners are medium risk", () => {
  assert.equal(scoreUrl("https://bit.ly/account-login").level, "medium");
});

test("combined phishing signals are high risk", () => {
  const result = scoreUrl("http://secure-account-login-update.top/verify/password");
  assert.equal(result.level, "high");
  assert.ok(result.reasons.length >= 2);
});

test("public raw IP addresses are suspicious", () => {
  assert.equal(scoreUrl("http://203.0.113.17/login/verify").level, "high");
});

test("private and loopback IPv4 addresses are recognized", () => {
  for (const host of ["10.0.0.1", "127.0.0.1", "172.16.2.3", "192.168.1.1"]) assert.equal(isPrivateIpv4(host), true);
  assert.equal(isPrivateIpv4("203.0.113.17"), false);
});

test("invalid URLs fail closed", () => {
  assert.equal(scoreUrl("http://[broken").level, "high");
});

test("safe demo fixtures produce medium and high warnings without live phishing sites", () => {
  assert.equal(scoreUrl("http://account-login.example.test/verify").level, "medium");
  assert.equal(scoreUrl("http://203.0.113.17/secure-account-login/verify/password").level, "high");
});

test("local reputation filter can promote a known URL to high risk", () => {
  const size = 64;
  const hashes = 7;
  const bits = Buffer.alloc(size / 8, 255).toString("base64");
  assert.equal(loadReputation({ version: 1, size, hashes, bits }), true);
  assert.equal(reputationHasUrl("https://known-phish.test/clean-looking-path"), true);
  assert.equal(scoreUrl("https://known-phish.test/clean-looking-path").level, "high");
  loadReputation(null);
});
