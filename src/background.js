// Everything heavy lives here once, instead of on every page you open.
importScripts("features.js", "model.js", "lists.js", "score.js", "page.js");
const file = (name) => fetch(chrome.runtime.getURL(`assets/${name}`));
const FEED = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt";
const DAY = 864e5, LISTED_THROUGH = "2026-12-23"; // last full day inside assets/listed.bin
let shipped = {}; // names reported in the month before this version was released

// Exact links to block, and the name patterns this month's scams share.
function learn(feed) {
  const now = Date.now(), names = [];
  for (const [day, list] of Object.entries(shipped)) if (now - Date.parse(day) < 30 * DAY) names.push(...list);
  for (const u of Object.keys(feed)) { try { names.push(HooklineLists.nameOf(u).split("|")[0]); } catch { /* skip */ } }
  HooklineLists.setFresh(Object.keys(feed)); HooklineLists.setRecent(names);
}

const ready = (async () => {
  const [sites, model, popular, reported, common, listed, recent, { feed = {}, scams = {} }] = await Promise.all([
    file("sites.json").then((r) => r.json()), file("link-model.json").then((r) => r.json()),
    file("popular.bin").then((r) => r.arrayBuffer()), file("reported.bin").then((r) => r.arrayBuffer()),
    file("common.bin").then((r) => r.arrayBuffer()), file("listed.bin").then((r) => r.arrayBuffer()), file("recent.json").then((r) => r.json()), chrome.storage.local.get(["feed", "scams"])
  ]);
  HooklineFeatures.load(sites); HooklineModel.load(model); HooklineLists.loadPopular(popular); HooklineLists.loadReported(reported); HooklineLists.loadCommon(common); HooklineLists.loadListed(listed); HooklineLists.setListed(Object.values(scams).flat());
  shipped = recent; learn(feed);
})();

// Downloads the public list of newly reported phishing links. Nothing about you is sent.
async function refresh() {
  try {
    const r = await fetch(FEED, { cache: "no-store", credentials: "omit" });
    if (!r.ok) return;
    const now = Date.now(), { feed = {} } = await chrome.storage.local.get("feed");
    for (const u of (await r.text()).split("\n")) if (/^https?:\/\//.test(u)) feed[u.trim()] ||= now;
    const kept = Object.fromEntries(Object.entries(feed).filter(([, t]) => now - t < 30 * DAY).sort((a, b) => b[1] - a[1]).slice(0, 20000));
    await chrome.storage.local.set({ feed: kept, feedAt: now });
    await ready; learn(kept);
  } catch { /* offline: try again later */ }
}
// PhishDestroy publishes what it added each day. Pick up the days since this version, one small file at a time.
async function refreshScams() {
  try {
    const { scams = {} } = await chrome.storage.local.get("scams"), today = new Date().toISOString().slice(0, 10), keep = {};
    for (let i = 0; i < 14; i += 1) {
      const day = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
      if (day <= LISTED_THROUGH) break;
      if (scams[day] && i > 1) { keep[day] = scams[day]; continue; } // today and yesterday may still grow
      const r = await fetch(`https://raw.githubusercontent.com/phishdestroy/destroylist/main/archives/changes/${day.slice(0, 7)}/${day}.json`, { cache: "no-store", credentials: "omit" });
      if (!r.ok) { if (scams[day]) keep[day] = scams[day]; continue; }
      const j = await r.json();
      keep[day] = [...(j.primary_added || []), ...(j.community_added || [])].filter((n) => typeof n === "string" && !n.includes("/")).map((n) => n.toLowerCase().replace(/^www\./, "")).slice(0, 15000);
    }
    await chrome.storage.local.set({ scams: keep, scamsAt: today });
    await ready; HooklineLists.setListed(Object.values(keep).flat());
  } catch { /* offline: try again later */ }
}
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create("feed", { periodInMinutes: 180 }); refresh(); refreshScams(); });
chrome.runtime.onStartup.addListener(async () => { const { feedAt = 0 } = await chrome.storage.local.get("feedAt"); if (Date.now() - feedAt > DAY / 8) { refresh(); refreshScams(); } });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "feed") { refresh(); refreshScams(); } });

const allowed = new Set(); // sites you chose to open anyway, until the browser closes
const restored = chrome.storage.session.get("allowed").then(({ allowed: a = [] }) => a.forEach((s) => allowed.add(s)));

async function judge(links, base) {
  await ready; await restored;
  const { trustedSites = [] } = await chrome.storage.local.get("trustedSites");
  return links.map(({ href, text }) => {
    const r = HooklineScorer.scoreUrl(href, { text, base });
    if (allowed.has(r.site) || trustedSites.includes(r.site)) return { level: "low", site: r.site, reasons: [], url: r.url, trusted: true };
    return r;
  });
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === "judge") { judge(m.links, sender.url).then(reply); return true; }
  if (m.type === "page") { // the page that is open, plus a short summary of what it shows and asks for
    judge([{ href: m.href, text: "" }], m.href).then(([v]) => reply(v.level === "high" ? v : v.trusted ? null : HooklinePage.judge(m.facts, v))).catch(() => reply(null));
    return true;
  }
  if (m.type === "allow") { allowed.add(m.site); chrome.storage.session.set({ allowed: [...allowed] }).then(() => reply(true)); return true; }
  if (m.type === "count" && sender.tab) { // the toolbar icon only speaks up when something is wrong
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: m.risky ? String(m.risky) : "" });
    if (m.risky) { chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: m.high ? "#c8201c" : "#ffcb1f" }); chrome.action.setBadgeTextColor?.({ tabId: sender.tab.id, color: m.high ? "#ffffff" : "#2b1600" }); }
  }
  return false;
});
