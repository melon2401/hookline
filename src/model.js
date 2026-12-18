// Hookline's trained domain classifier. Mirrors ml/features.py exactly:
// hashed character n-grams (FNV-1a) of the registrable domain + shape tokens,
// binary presence, L2-normalised, scored with logistic-regression weights.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  let model = null;
  let suffixes = null;
  const encoder = new TextEncoder();

  function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (const byte of encoder.encode(text)) {
      hash ^= byte;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function shapeTokens(domain) {
    const dot = domain.lastIndexOf(".");
    const label = dot > 0 ? domain.slice(0, dot) : domain;
    const tld = dot > 0 ? domain.slice(dot + 1) : "";
    const digits = [...label].filter((c) => c >= "0" && c <= "9").length;
    return [
      `tld:${tld}`,
      `len:${Math.min(Math.floor(label.length / 4), 10)}`,
      `digits:${Math.min(digits, 6)}`,
      `hyphens:${Math.min((label.match(/-/g) || []).length, 4)}`,
      `xn:${label.startsWith("xn--") || domain.includes(".xn--") ? 1 : 0}`
    ];
  }

  function tokens(domain, sizes = [2, 3, 4, 5]) {
    // Python slices by code point; spread the string so non-ASCII domains match.
    const chars = [..."^" + domain + "$"];
    const out = [];
    for (const n of sizes) for (let i = 0; i + n <= chars.length; i += 1) out.push(`g${n}:${chars.slice(i, i + n).join("")}`);
    return out.concat(shapeTokens(domain));
  }

  function decodeWeights(b64) {
    let bytes;
    if (typeof Buffer !== "undefined") bytes = Uint8Array.from(Buffer.from(b64, "base64"));
    else bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  }

  function loadModel(data) {
    if (!data || data.version !== 1 || !data.weights) { model = null; return false; }
    model = { ...data, weights: decodeWeights(data.weights) };
    return model.weights.length === data.nFeatures;
  }

  function loadSuffixes(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.rules)) { suffixes = null; return false; }
    suffixes = new Set(data.rules);
    return true;
  }

  // Public Suffix List algorithm: longest matching rule, wildcards, exceptions.
  function registrableDomain(host) {
    if (!suffixes || !host) return null;
    const labels = host.toLowerCase().replace(/\.$/, "").split(".");
    if (labels.length < 2 || labels.some((l) => !l)) return null;
    let suffixLength = 0;
    for (let i = 0; i < labels.length; i += 1) {
      const candidate = labels.slice(i).join(".");
      const wildcard = i + 1 < labels.length ? "*." + labels.slice(i + 1).join(".") : null;
      if (suffixes.has(`!${candidate}`)) { suffixLength = labels.length - i - 1; break; }
      if (suffixes.has(candidate) || (wildcard && suffixes.has(wildcard))) { suffixLength = labels.length - i; break; }
    }
    if (suffixLength === 0 || suffixLength >= labels.length) return null;
    return labels.slice(labels.length - suffixLength - 1).join(".");
  }

  function scoreDomain(domain) {
    if (!model) return null;
    const indices = new Set(tokens(domain.toLowerCase(), model.ngramSizes).map((t) => fnv1a(t) % model.nFeatures));
    const value = 1 / Math.sqrt(indices.size);
    let z = model.bias;
    for (const i of indices) z += model.weights[i] * value;
    return z;
  }

  function assess(host) {
    const domain = registrableDomain(host);
    if (!domain || !model) return null;
    const score = scoreDomain(domain);
    const level = score >= model.thresholds.high ? "high" : score >= model.thresholds.medium ? "medium" : "low";
    return { domain, score, level };
  }

  return { fnv1a, tokens, loadModel, loadSuffixes, registrableDomain, scoreDomain, assess, isReady: () => Boolean(model && suffixes) };
});
