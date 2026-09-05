(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineScorer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RISK = Object.freeze({ LOW: "low", MEDIUM: "medium", HIGH: "high" });
  const SUSPICIOUS_WORDS = /(?:verify|secure|account|signin|login|password|wallet|payment|invoice|update|confirm|support)/gi;
  const RISKY_TLDS = new Set(["zip", "mov", "top", "click", "work", "gq", "tk", "rest", "fit", "country"]);
  const SHORTENERS = new Set(["bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "rb.gy", "rebrand.ly"]);
  let reputation = null;

  function hash32(value, seed) {
    let hash = seed >>> 0;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
      hash ^= hash >>> 13;
    }
    return hash >>> 0;
  }

  function loadReputation(data) {
    if (!data || data.version !== 1 || !data.size || !data.hashes || !data.bits) {
      reputation = null;
      return false;
    }
    let binary;
    if (typeof Buffer !== "undefined") binary = Buffer.from(data.bits, "base64");
    else {
      const decoded = atob(data.bits);
      binary = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
    }
    reputation = { size: data.size, hashes: data.hashes, bits: binary, generatedAt: data.generatedAt, entries: data.entries };
    return true;
  }

  function normalizeReputationUrl(input) {
    try {
      const url = new URL(input);
      url.hash = "";
      return url.href;
    } catch {
      return String(input);
    }
  }

  function reputationHasUrl(input) {
    if (!reputation) return false;
    const value = normalizeReputationUrl(input);
    const h1 = hash32(value, 2166136261);
    const h2 = hash32(value, 2246822519) || 1;
    for (let i = 0; i < reputation.hashes; i += 1) {
      const index = ((h1 + Math.imul(i, h2)) >>> 0) % reputation.size;
      if ((reputation.bits[index >>> 3] & (1 << (index & 7))) === 0) return false;
    }
    return true;
  }

  function isPrivateIpv4(hostname) {
    const octets = hostname.split(".").map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    return octets[0] === 10 || octets[0] === 127 ||
      (octets[0] === 169 && octets[1] === 254) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168);
  }

  function isIpv4(hostname) {
    const octets = hostname.split(".").map(Number);
    return octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  }

  function result(level, score, reasons, url) {
    const titles = {
      low: "LOW RISK — few warning signs found.",
      medium: "MEDIUM RISK — this link deserves a closer look.",
      high: "HIGH RISK — this link may be dangerous."
    };
    return { level, score, reasons: reasons.slice(0, 3), title: titles[level], url: url.href };
  }

  function scoreUrl(input, base) {
    let url;
    try {
      url = new URL(input, base || "https://example.test");
    } catch {
      return { level: RISK.HIGH, score: 100, reasons: ["The destination is not a valid web address."], title: "HIGH RISK — this link is malformed.", url: String(input) };
    }

    if (!["http:", "https:"].includes(url.protocol)) return result(RISK.LOW, 0, ["This is not an external web link."], url);

    const host = url.hostname.toLowerCase();
    const reasons = [];
    let score = 0;
    const add = (points, reason) => { score += points; reasons.push(reason); };

    if (reputationHasUrl(url.href)) add(100, "This exact destination appears in Hookline’s verified phishing reputation data.");

    const model = typeof globalThis !== "undefined" ? globalThis.HooklineModel : null;
    const learned = model && model.isReady() && !isIpv4(host) ? model.assess(host) : null;
    if (learned && learned.level === "high") add(55, `The domain ${learned.domain} closely resembles recently reported phishing domains.`);
    else if (learned && learned.level === "medium") add(22, `The domain ${learned.domain} shares patterns with recently reported phishing domains.`);

    if (url.protocol === "http:") add(12, "The connection is not encrypted with HTTPS.");
    if (url.username || url.password || url.href.includes("@")) add(45, "The address hides its real destination after an @ sign.");
    if (host.startsWith("xn--") || host.includes(".xn--")) add(35, "The domain uses encoded characters that can imitate familiar names.");
    if (isIpv4(host) && !isPrivateIpv4(host)) add(38, "The link uses a public IP address instead of a recognizable domain.");
    if (SHORTENERS.has(host)) add(28, "A shortened link conceals the final destination.");

    const labels = host.split(".");
    if (labels.length > 4) add(15, "The address uses an unusual number of subdomains.");
    if (host.length > 45) add(12, "The domain name is unusually long.");
    if ((host.match(/-/g) || []).length >= 3) add(15, "The domain contains an unusual number of hyphens.");
    if (/\d{5,}/.test(host)) add(10, "The domain contains a long, unusual number sequence.");
    if (RISKY_TLDS.has(labels.at(-1))) add(18, "The domain ending is frequently abused in deceptive links.");

    const wordMatches = `${host}${url.pathname}`.match(SUSPICIOUS_WORDS) || [];
    if (wordMatches.length >= 2) add(18, "The address combines several account or login-related terms.");
    if (url.href.length > 180) add(12, "The destination is unusually long and difficult to inspect.");

    const capped = Math.min(100, score);
    if (capped >= 55) return result(RISK.HIGH, capped, reasons, url);
    if (capped >= 20) return result(RISK.MEDIUM, capped, reasons, url);
    return result(RISK.LOW, capped, reasons.length ? reasons : ["Hookline found no warning signs in this URL."], url);
  }

  return { RISK, scoreUrl, isPrivateIpv4, loadReputation, reputationHasUrl };
});
