// Everything heavy lives here once, instead of on every page you open.
importScripts("features.js", "model.js", "lists.js", "score.js");
const file = (name) => fetch(chrome.runtime.getURL(`assets/${name}`));
const FEED = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt";
const DAY = 864e5;

const ready = (async () => {
  const [sites, model, popular, reported, { feed = {} }] = await Promise.all([
    file("sites.json").then((r) => r.json()), file("link-model.json").then((r) => r.json()),
    file("popular.bin").then((r) => r.arrayBuffer()), file("reported.bin").then((r) => r.arrayBuffer()), chrome.storage.local.get("feed")
  ]);
  HooklineFeatures.load(sites); HooklineModel.load(model); HooklineLists.loadPopular(popular); HooklineLists.loadReported(reported);
  HooklineLists.setFresh(Object.keys(feed));
})();

// Downloads the public list of newly reported phishing links. Nothing about you is sent.
async function refresh() {
  try {
    const r = await fetch(FEED, { cache: "no-store", credentials: "omit" });
    if (!r.ok) return;
    const now = Date.now(), { feed = {} } = await chrome.storage.local.get("feed");
    for (const u of (await r.text()).split("\n")) if (/^https?:\/\//.test(u)) feed[u.trim()] = now;
    const kept = Object.fromEntries(Object.entries(feed).filter(([, t]) => now - t < 30 * DAY).sort((a, b) => b[1] - a[1]).slice(0, 12000));
    await chrome.storage.local.set({ feed: kept, feedAt: now });
    await ready; HooklineLists.setFresh(Object.keys(kept));
  } catch { /* offline: try again later */ }
}
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create("feed", { periodInMinutes: 720 }); refresh(); });
chrome.runtime.onStartup.addListener(async () => { const { feedAt = 0 } = await chrome.storage.local.get("feedAt"); if (Date.now() - feedAt > DAY / 2) refresh(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "feed") refresh(); });

const allowed = new Set(); // sites you chose to open anyway, until the browser closes
const restored = chrome.storage.session.get("allowed").then(({ allowed: a = [] }) => a.forEach((s) => allowed.add(s)));

async function judge(links, base) {
  await ready; await restored;
  const { trustedSites = [] } = await chrome.storage.local.get("trustedSites");
  return links.map(({ href, text }) => {
    const r = HooklineScorer.scoreUrl(href, { text, base });
    if (r.level !== "low" && (allowed.has(r.site) || trustedSites.includes(r.site))) return { level: "low", site: r.site, reasons: [], url: r.url };
    return r;
  });
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === "judge") { judge(m.links, sender.url).then(reply); return true; }
  if (m.type === "allow") { allowed.add(m.site); chrome.storage.session.set({ allowed: [...allowed] }).then(() => reply(true)); return true; }
  if (m.type === "count" && sender.tab) { // the toolbar icon only speaks up when something is wrong
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: m.risky ? String(m.risky) : "" });
    if (m.risky) { chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: m.high ? "#c8201c" : "#ffcb1f" }); chrome.action.setBadgeTextColor?.({ tabId: sender.tab.id, color: m.high ? "#ffffff" : "#2b1600" }); }
  }
  return false;
});
