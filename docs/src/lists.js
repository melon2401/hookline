// Compact yes/no lists (Bloom filters): how popular a site is, and links already reported as phishing.
(function (root, factory) {
  const api = factory(typeof require === "function" ? require("./features.js") : root.HooklineFeatures);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineLists = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (F) {
  "use strict";
  function h32(text, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i += 1) { h = Math.imul(h ^ text.charCodeAt(i), 16777619); h ^= h >>> 13; }
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return (h ^ (h >>> 15)) >>> 0;
  }
  // File layout: "HKL1", then per filter: bit count (u32), hash count (u32), bits.
  function* slots(text, size, hashes) {
    const a = h32(text, 2166136261), b = h32(text, 2246822519) | 1;
    for (let i = 0; i < hashes; i += 1) yield ((a + Math.imul(i, b)) >>> 0) % size;
  }
  function build(items, bitsEach, hashes) {
    const size = Math.max(64, Math.ceil(items.length * bitsEach / 8) * 8), bits = new Uint8Array(size / 8);
    for (const t of items) for (const s of slots(t, size, hashes)) bits[s >> 3] |= 1 << (s & 7);
    return { size, hashes, bits };
  }
  function has(filter, text) {
    if (!filter) return false;
    for (const s of slots(text, filter.size, filter.hashes)) if (!(filter.bits[s >> 3] & (1 << (s & 7)))) return false;
    return true;
  }
  function pack(filters) {
    const total = 4 + filters.reduce((n, f) => n + 8 + f.bits.length, 0), out = new Uint8Array(total), view = new DataView(out.buffer);
    out.set([72, 75, 76, 49]);
    let at = 4;
    for (const f of filters) { view.setUint32(at, f.size, true); view.setUint32(at + 4, f.hashes, true); out.set(f.bits, at + 8); at += 8 + f.bits.length; }
    return out;
  }
  function unpack(buffer) {
    const u8 = new Uint8Array(buffer), view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), list = [];
    if (u8[0] !== 72 || u8[3] !== 49) return list;
    for (let at = 4; at < u8.length;) { const size = view.getUint32(at, true), hashes = view.getUint32(at + 4, true); list.push({ size, hashes, bits: u8.subarray(at + 8, at + 8 + size / 8) }); at += 8 + size / 8; }
    return list;
  }

  let popular = [], reported = null, common = null, listed = null, listedNow = new Set(), fresh = new Set(), pieces = new Map();
  const loadPopular = (buffer) => { popular = unpack(buffer); };
  const loadCommon = (buffer) => { [common] = unpack(buffer); };
  const loadListed = (buffer) => { [listed] = unpack(buffer); };
  const setListed = (names) => { listedNow = new Set(names); };
  const loadReported = (buffer) => { [reported] = unpack(buffer); };

  // 3 = top 10k site, 2 = top 100k, 1 = top 1M, 0 = not on the list.
  function tier(hostname) {
    const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
    for (let i = 0; i < labels.length - 1; i += 1) {
      const d = labels.slice(i).join(".");
      if (has(popular[0], d)) return 3;
      if (has(popular[1], d)) return 2;
      if (has(popular[2], d)) return 1;
    }
    return 0;
  }
  function linkKey(input) {
    const u = new URL(input);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  }
  // A reported link also marks its whole site, unless other people share that site.
  function keysFor(input) {
    const u = new URL(input), p = F.parseHost(u.hostname), keys = [linkKey(input)];
    if (p.platform || (!p.ip && tier(u.hostname) === 0) || p.ip) keys.push(`site:${p.site}`);
    return keys;
  }
  const setFresh = (urls) => { fresh = new Set(); for (const u of urls) { try { keysFor(u).forEach((k) => fresh.add(k)); } catch { /* skip */ } } };
  // Scammers put up the same kind of name again and again (sp5ct12-kelmuri-biz, sp5ct12-mavlori-biz…).
  // Cut names into four-letter pieces and remember the ones this month's reports keep reusing.
  function cut(name) { const out = new Set(); for (let i = 0; i + 4 <= name.length; i += 1) out.add(name.substr(i, 4)); return out; }
  function setRecent(names) {
    pieces = new Map();
    for (const n of new Set(names)) for (const g of cut(n)) pieces.set(g, (pieces.get(g) || 0) + 1);
  }
  function nameOf(input) { const p = F.parseHost(new URL(input).hostname); return p.ip || !p.name ? "" : `${p.name}|${p.suffix}`; }
  // 0 to 1: how much of this name is made of pieces that are common in recent reports and rare elsewhere.
  function campaign(name) {
    if (name.length < 8) return 0;
    const own = [...cut(name)].filter((g) => !has(common, g));
    return own.filter((g) => (pieces.get(g) || 0) >= 4).length / Math.max(6, own.length);
  }
  // The PhishDestroy list is broad and sometimes names real sites, so it only counts where few people go.
  function isListed(p, rank) {
    if (p.ip || (rank > 0 && !p.platform)) return false;
    const host = p.host.replace(/^www\./, "");
    return [host, p.site].some((n) => listedNow.has(n) || has(listed, n));
  }
  function isReported(input) { return keysFor(input).some((k) => fresh.has(k) || has(reported, k)); }
  return { build, has, pack, unpack, loadPopular, loadReported, loadCommon, loadListed, setListed, isListed, setRecent, nameOf, campaign, tier, linkKey, keysFor, setFresh, isReported };
});
