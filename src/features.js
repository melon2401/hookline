// One featurizer for training and for the browser. ml/featurize.js runs this same
// file over the training links, so the model can never see different features in
// Chrome from the ones it learned on.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineFeatures = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BITS = 18;
  const SIZE = 1 << BITS;
  let icann = new Set();
  let shared = new Set(); // suffixes where strangers get their own subdomain: pages.dev, weebly.com…
  let brands = [];        // [name, [official registrable names]]

  function load(data) {
    icann = new Set(data.icann);
    shared = new Set(data.shared);
    brands = data.brands.map(([name, ...own]) => ({ name, own: new Set([name, ...own]) }));
  }

  function suffixLength(labels, rules) {
    for (let i = 0; i < labels.length; i += 1) {
      const rest = labels.slice(i + 1).join(".");
      const here = rest ? `${labels[i]}.${rest}` : labels[i];
      if (rules.has(`!${here}`)) return labels.length - i - 1;
      if (rules.has(here) || (rest && rules.has(`*.${rest}`))) return labels.length - i;
    }
    return 0;
  }

  // "login.foo.pages.dev" -> site "foo.pages.dev", sub "login", owner "pages.dev"
  function parseHost(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, "");
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith("[")) return { host, ip: true, site: host, name: host, suffix: "", sub: "", platform: false, owner: host };
    let labels = host.split(".");
    const n = suffixLength(labels, icann) || 1;
    const owner = labels.slice(Math.max(0, labels.length - n - 1)).join(".");
    let cut = n;
    const s = suffixLength(labels, shared);
    const platform = s > n || (s === n && s > 0);
    if (s > n) cut = s;
    if (labels[0] === "www" && labels.length > cut + 1) labels = labels.slice(1);
    const at = Math.max(0, labels.length - cut - 1);
    // A bare platform such as "vercel.app" is the platform's own site.
    const bare = labels.length <= cut;
    return {
      host, ip: false, owner, platform: platform && !bare,
      site: labels.slice(at).join("."), name: bare ? labels.slice(0, -n).join(".") : labels[at],
      suffix: labels.slice(bare ? labels.length - n : at + 1).join("."),
      sub: labels.slice(0, at).join(".")
    };
  }

  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      h = Math.imul(h ^ (c & 255), 0x01000193);
      if (c > 255) h = Math.imul(h ^ (c >>> 8), 0x01000193);
    }
    h ^= h >>> 15; // FNV's low bits are weak on short strings
    return (h >>> 0) & (SIZE - 1);
  }

  function grams(out, tag, text, sizes) {
    for (const n of sizes) for (let i = 0; i + n <= text.length; i += 1) out.add(hash(`${tag}${n}:${text.substr(i, n)}`));
  }

  const count = (text, re) => (text.match(re) || []).length;
  const clip = (v, max) => (v > max ? max : v);

  function entropy(text) {
    if (!text) return 0;
    const seen = {};
    for (const c of text) seen[c] = (seen[c] || 0) + 1;
    let e = 0;
    for (const k in seen) { const p = seen[k] / text.length; e -= p * Math.log2(p); }
    return Math.round(e * 100) / 100;
  }

  const LOOKALIKE = { 0: "o", 1: "l", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b" };
  const plain = (text) => text.replace(/[0134578]/g, (c) => LOOKALIKE[c] || c).replace(/rn/g, "m").replace(/vv/g, "w");

  function nearMiss(a, b) { // exactly one edit or one swap apart
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i += 1;
    const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) ||
      (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }

  // Which famous name is this address borrowing, and where does it put it?
  function brandUse(p, path, rank) {
    const ownerName = p.owner.split(".")[0];
    const words = p.name.split("-").filter(Boolean);
    const found = { brand: "", inName: 0, exact: 0, near: 0, inSub: 0, inPath: 0 };
    for (const { name, own } of brands) {
      // paypal.com is PayPal; paypal.com.et is not, unless it is a site people really use.
      if (!p.platform && own.has(ownerName) && (p.suffix === "com" || rank >= 2)) return { brand: "", inName: 0, exact: 0, near: 0, inSub: 0, inPath: 0 };
      const hit = {
        exact: words.includes(name) ? 1 : 0,
        inName: name.length > 4 && p.name.includes(name) ? 1 : 0,
        near: name.length > 4 && words.some((w) => w !== name && (nearMiss(w, name) || (/\d|rn|vv/.test(w) && plain(w).includes(name)))) ? 1 : 0,
        inSub: p.sub && (name.length > 4 ? p.sub.includes(name) : p.sub.split(/[.-]/).includes(name)) ? 1 : 0,
        inPath: name.length > 4 && path.includes(name) ? 1 : 0
      };
      const weight = hit.exact * 4 + hit.inName * 3 + hit.near * 3 + hit.inSub * 3 + hit.inPath;
      if (weight && !(found.weight >= weight)) Object.assign(found, hit, { brand: name, weight });
    }
    return found;
  }

  const LURE = /(?:verif|secur|account|sign-?in|log-?in|logon|passw|wallet|payment|invoice|update|confirm|support|appeal|unlock|suspend|recover|claim|bonus|airdrop|billing|webmail|auth|connect|help|service|free|gift|reward|track|deliver|parcel|refund|bank)/g;
  const EXECUTABLE = /\.(?:php|html?|aspx?|jsp|cgi|exe|apk|zip|js)$/;

  const DENSE = ["platform", "ip", "nameLength", "digits", "digitRun", "hyphens", "entropy", "vowels", "consonantRun", "subLabels", "subLength",
    "hostLength", "pathLength", "depth", "queryLength", "queryParts", "hashLength", "hashEmail", "longToken", "pageFile", "hiddenDir", "cmsDir", "lureHost", "lurePath",
    "brandExact", "brandName", "brandNear", "brandSub", "brandPath", "port", "userinfo", "punycode", "root", "rank"];

  function describe(input, rank) {
    const url = new URL(input);
    const p = parseHost(url.hostname);
    let path = url.pathname.toLowerCase();
    if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
    const query = url.search.length > 1 ? url.search.toLowerCase() : "";
    const frag = url.hash.length > 1 ? url.hash.toLowerCase() : "";
    const name = p.ip ? "" : p.name;
    const hostText = `${p.sub ? `${p.sub}.` : ""}${name}`;

    // Sparse text features, split so host and path get their own model.
    const h = new Set(), t = new Set();
    if (!p.ip) {
      grams(h, "g", `^${p.site}$`, [2, 3, 4, 5]);
      if (p.sub) grams(h, "s", `^${p.sub}$`, [3, 4]);
      const digits = count(name, /\d/g), hy = count(name, /-/g);
      const suffix = p.suffix;
      for (const f of [`suffix:${suffix}`, `tld:${suffix.slice(suffix.lastIndexOf(".") + 1)}`, `len:${clip(name.length >> 2, 10)}`, `digits:${clip(digits, 6)}`, `hyphens:${clip(hy, 6)}`,
        `sx:${suffix}|${clip(name.length >> 2, 10)}`, `sd:${suffix}|${clip(digits, 4)}`, `sh:${suffix}|${clip(hy, 5)}`, `subs:${p.sub ? p.sub.split(".").length : 0}`,
        `shape:${suffix}|${name.replace(/[a-z]+/g, "a").replace(/\d+/g, "0").slice(0, 16)}`]) h.add(hash(f));
    }
    const full = `${path}${query}`;
    if (full.length > 1) {
      for (const w of full.split(/[^a-z0-9]+/)) if (w && w.length < 25) t.add(hash(`w:${w}`));
      grams(t, "p", full.slice(0, 90), [3, 4]);
      t.add(hash(`plen:${clip(full.length >> 3, 20)}`));
      t.add(hash(`ext:${(path.match(/\.([a-z0-9]{1,5})$/) || [0, ""])[1]}`));
    }

    const b = brandUse(p, full, rank || 0);
    const runs = name.match(/\d+/g) || [];
    const letters = count(name, /[a-z]/g);
    const cons = name.match(/[bcdfghjklmnpqrstvwxz]+/g) || [];
    const longest = (list) => list.reduce((m, x) => Math.max(m, x.length), 0);
    const dense = [p.platform ? 1 : 0, p.ip ? 1 : 0, name.length, count(name, /\d/g), longest(runs), count(name, /-/g), entropy(name),
      letters ? Math.round(100 * count(name, /[aeiouy]/g) / letters) : 0, longest(cons), p.sub ? p.sub.split(".").length : 0, p.sub.length,
      p.host.length, path.length, count(path, /\//g), query.length, query ? query.split("&").length : 0, frag.length, /[a-z0-9]@|=[a-z0-9+/]{16,}/.test(frag) ? 1 : 0,
      longest(full.split(/[^a-z0-9]+/)), EXECUTABLE.test(path) ? 1 : 0, /\/\.[a-z]/.test(path) ? 1 : 0, /\/wp-(?:content|includes|admin)|\/plugins\/|\/cgi-bin/.test(path) ? 1 : 0,
      count(hostText, LURE), count(full, LURE), b.exact, b.inName, b.near, b.inSub, b.inPath,
      url.port ? 1 : 0, url.username || url.password ? 1 : 0, p.host.includes("xn--") ? 1 : 0, full.length <= 1 ? 1 : 0, rank === undefined ? 0 : rank];
    return { parts: p, brand: b.brand, host: h, path: t, dense };
  }

  return { SIZE, DENSE, load, parseHost, describe, hash, nearMiss };
});
