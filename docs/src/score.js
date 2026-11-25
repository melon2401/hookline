// Turns a link into one of three answers and a reason a person can act on.
(function (root, factory) {
  const need = typeof require === "function";
  const api = factory(need ? require("./features.js") : root.HooklineFeatures, need ? require("./model.js") : root.HooklineModel, need ? require("./lists.js") : root.HooklineLists);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineScorer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (F, Model, Lists) {
  "use strict";
  const ORDER = { low: 0, medium: 1, high: 2 };
  const NAMES = { usps: "USPS", dhl: "DHL", ups: "UPS", att: "AT&T", hsbc: "HSBC", ing: "ING", irs: "IRS", dpd: "DPD", bbva: "BBVA", paypal: "PayPal", fedex: "FedEx", whatsapp: "WhatsApp", linkedin: "LinkedIn", tiktok: "TikTok", github: "GitHub", docusign: "DocuSign", metamask: "MetaMask", govuk: "GOV.UK", icloud: "iCloud", ebay: "eBay", okx: "OKX", smbc: "SMBC" };
  const title = (b) => NAMES[b] || b[0].toUpperCase() + b.slice(1);

  // Links are often wrapped by the app they were shared in. Judge where they really go.
  const WRAPPERS = [
    [/(?:^|\.)google\.[a-z.]+$/, /^\/url$/, ["q", "url"]], [/^lm?\.(?:facebook|instagram|messenger)\.com$/, /^\/(?:l\.php)?$/, ["u"]],
    [/safelinks\.protection\.outlook\.com$/, /./, ["url"]], [/(?:^|\.)youtube\.com$/, /^\/redirect$/, ["q"]],
    [/(?:^|\.)linkedin\.com$/, /^\/(?:redir\/redirect|safety\/go)\/?$/, ["url"]], [/^(?:out|www)\.reddit\.com$/, /^\/$|^\/out/, ["url"]],
    [/(?:^|\.)duckduckgo\.com$/, /^\/l\/$/, ["uddg"]], [/^steamcommunity\.com$/, /^\/linkfilter\/?$/, ["url", "u"]]
  ];
  function unwrap(url, depth = 0) {
    for (const [host, path, keys] of WRAPPERS) {
      if (depth > 3 || !host.test(url.hostname) || !path.test(url.pathname)) continue;
      for (const k of keys) {
        const v = url.searchParams.get(k);
        if (v && /^https?:\/\//i.test(v)) { try { return unwrap(new URL(v), depth + 1); } catch { /* keep the wrapper */ } }
      }
    }
    return url;
  }

  const PRIVATE = /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|^\[|^0\.0\.0\.0$/;
  const REDIRECTORS = /^(?:t\.co|bit\.ly|lnkd\.in|tinyurl\.com|goo\.gl|ow\.ly|buff\.ly|amzn\.to|youtu\.be|fb\.me|g\.co|aka\.ms|trib\.al)$/;

  // "paypal.com" written on a link that goes somewhere else.
  function writtenSite(text) {
    const m = /^\s*(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/?#:]\S*)?\s*$/i.exec(text || "");
    if (!m) return null;
    const p = F.parseHost(m[1]);
    return p.name && p.suffix && !p.ip ? p : null;
  }

  function scoreUrl(input, options = {}) {
    let url;
    try { url = unwrap(new URL(input, options.base)); } catch { return { level: "low", site: "", reasons: [], url: String(input) }; }
    if (!/^https?:$/.test(url.protocol) || PRIVATE.test(url.hostname) || !url.hostname.includes(".")) return { level: "low", site: url.hostname, reasons: [], url: url.href };
    const rank = Lists.tier(url.hostname);
    const d = F.describe(url.href, rank), p = d.parts, f = {};
    F.DENSE.forEach((n, i) => { f[n] = d.dense[i]; });
    // The biggest sites skip the model: its answer would never be used.
    const known = rank === 3 && !p.platform, learned = known ? null : Model.assess(d);
    let level = learned ? learned.level : "low";
    const reasons = [];
    const raise = (to, why) => { if (ORDER[to] > ORDER[level]) level = to; reasons.push(why); };

        const copy = !p.ip && (rank === 0 || p.platform) && learned && learned.value >= -1 && Lists.campaign(p.name) >= 0.5;
    if (copy) level = level === "low" ? "medium" : "high";
    const named = Lists.isListed(p, rank);
    if (named) level = level === "low" ? "medium" : "high";
    if (Lists.isReported(url.href)) raise("high", "People have already reported this one as phishing.");
    if (f.userinfo) raise("high", `It’s dressed up to look like ${decodeURIComponent(url.username).slice(0, 40)}, but it goes to ${p.site}.`);
    const written = writtenSite(options.text);
    if (written && written.owner !== p.owner && written.name !== p.name && !REDIRECTORS.test(p.owner) && Lists.tier(written.owner) >= 2 && rank < 3)
      raise(level === "low" ? "medium" : "high", `It says ${written.site}, but it goes to ${p.site}.`);
    if (p.ip) raise("medium", "It goes to a bare number instead of a named website.");

    // Suspicious and wearing a famous name: worth stopping the click, not just marking it.
    if (level === "medium" && (f.brandExact || f.brandName || f.brandNear) && (p.platform || rank === 0)) level = "high";

    if (level !== "low") {
      if (d.brand && (f.brandExact || f.brandName || f.brandNear || f.brandSub)) reasons.push(f.brandNear && !f.brandName && !f.brandExact ? `It’s one slip away from ${title(d.brand)}, but it doesn’t look like their site.` : `It uses ${title(d.brand)}’s name, but it doesn’t look like their site.`);
      if (copy) reasons.push("Its name follows the same pattern as scam sites reported this month.");
      if (named) reasons.push("It’s on a public list of scam sites.");
      if (p.platform) reasons.push(`Anyone can make a free page on ${p.suffix}, and this one resembles recent phishing.`);
      if (f.punycode) reasons.push("Some letters are lookalikes from another alphabet.");
      if (f.digits >= 5 || f.hyphens >= 3 || (f.consonantRun >= 6 && f.nameLength > 8)) reasons.push("The name looks machine-made, not chosen.");
      if (f.hiddenDir || (f.cmsDir && f.lurePath)) reasons.push("The page is tucked in a folder where real pages rarely live.");
      if (f.lureHost + f.lurePath >= 2) reasons.push("It leans on words like login, verify or support.");
      if (reasons.length < 2 && !p.platform) reasons.push(rank === 0 ? "It’s not a site many people visit, and it resembles recent phishing." : "It resembles addresses used in recent phishing.");
    }
    return { level, site: p.site || url.hostname, reasons: reasons.slice(0, 3), url: url.href, value: learned ? learned.value : null, look: Boolean(learned && learned.look) && (rank < 3 || p.platform), rank, platform: p.platform };
  }
  return { scoreUrl, unwrap };
});
