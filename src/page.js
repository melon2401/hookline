// Second look, after a page has opened: does it ask for something secret while pretending to be someone else?
// Works on a short summary of the page. Nothing typed into the page is ever read.
(function (root, factory) {
  const need = typeof require === "function";
  const api = factory(need ? require("./features.js") : root.HooklineFeatures);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklinePage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (F) {
  "use strict";
  // name shown on the page -> the names its real sites are registered under
  const BRANDS = Object.entries({
    PayPal: "paypal", Netflix: "netflix", Facebook: "facebook meta fb", Instagram: "instagram", WhatsApp: "whatsapp", LinkedIn: "linkedin", TikTok: "tiktok", Roblox: "roblox", Spotify: "spotify",
    Microsoft: "microsoft live office microsoftonline azure sharepoint", "Office 365": "microsoft live office microsoftonline", Outlook: "microsoft live office outlook microsoftonline", OneDrive: "microsoft live office", SharePoint: "sharepoint microsoft",
    Google: "google youtube withgoogle", Gmail: "google gmail", iCloud: "icloud apple", "Apple ID": "apple icloud", Amazon: "amazon aws amazonaws", eBay: "ebay", DocuSign: "docusign", Dropbox: "dropbox", Adobe: "adobe adobelogin", Yahoo: "yahoo",
    Xfinity: "xfinity comcast", Comcast: "comcast xfinity", "AT&T": "att", USPS: "usps", FedEx: "fedex", DHL: "dhl", "Royal Mail": "royalmail", "Canada Post": "canadapost canadapost-postescanada", Interac: "interac", "Wells Fargo": "wellsfargo", "Bank of America": "bankofamerica bofa",
    "Capital One": "capitalone", "American Express": "americanexpress amex aexp", HSBC: "hsbc", Barclays: "barclays barclaycard", Santander: "santander", Revolut: "revolut", Scotiabank: "scotiabank", Desjardins: "desjardins", CIBC: "cibc", "TD Canada Trust": "td", "RBC Royal Bank": "rbcroyalbank royalbank rbc",
    MetaMask: "metamask", Coinbase: "coinbase", Binance: "binance", Kraken: "kraken", "Trust Wallet": "trustwallet", Trezor: "trezor", "Ledger Live": "ledger", KuCoin: "kucoin", WalletConnect: "walletconnect reown", OpenSea: "opensea", Uniswap: "uniswap", Steam: "steampowered steamcommunity steam", Discord: "discord", Allegro: "allegro allegrolokalnie", Vinted: "vinted", Walmart: "walmart", Swisscom: "swisscom"
  }).map(([name, own]) => ({ name, own: new Set(own.split(" ")), re: new RegExp(`(?:^|[^\\p{L}\\p{N}])${name.replace(/[&]/g, "(?:&|and)").replace(/ /g, "\\s?")}(?=$|[^\\p{L}\\p{N}])`, "iu") }));
  // Services that forward whatever is typed to a stranger. Fine for "contact us", never for a password.
  const DROPS = /(?:^|\.)(?:formspree\.io|formsubmit\.co|submit-form\.com|getform\.io|web3forms\.com|formcarry\.com|formbold\.com|usebasin\.com|api\.telegram\.org|hooks\.slack\.com|discord\.com|script\.google\.com)$/;
  const WHAT = { password: "password", card: "card number", seed: "recovery phrase" };
  // Titles that talk about a brand rather than claim to be it.
  const ABOUT = /\b(?:for|vs|versus|alternative|review|integration|plugin|extension|guide|tutorial|how to|template|clone|api|docs|news|with)\b/i;

  function judge(facts, link) {
    if (!facts || !facts.secret || link.level === "high") return null;
    const p = F.parseHost(new URL(link.url).hostname), owner = p.owner.split(".")[0], ask = WHAT[facts.secret];
    if (link.rank === 3 && !p.platform) return null;
    const unknown = link.rank === 0 || p.platform;
    const out = (reasons) => ({ ...link, level: "high", page: true, reasons });

    if (unknown && facts.formHosts.some((h) => DROPS.test(h))) return out([`It sends your ${ask} to a form service, not to a login system.`]);

    const title = facts.title || "", claims = `${title} | ${facts.siteName || ""}`;
    for (const b of BRANDS) {
      if (!p.platform && b.own.has(owner)) return null; // this is the brand's own site
      const said = b.re.test(claims) && !ABOUT.test(title);
      const shown = b.re.test(facts.heading || "") || facts.logos.some((l) => b.re.test(l.alt) || b.own.has(F.parseHost(l.host || "x.invalid").owner.split(".")[0]));
      if (!said && !shown) continue;
      // An unknown address needs the claim plus either a logo/heading or an address that already looked odd.
      // A known site needs all of it, and only in a tucked-away folder: that is what a break-in looks like.
      const deep = new URL(link.url).pathname.split("/").filter(Boolean).length >= 2;
      if (unknown ? said && (shown || link.look || link.level === "medium") : said && shown && deep) return out([`It says it’s ${b.name} and asks for your ${ask}, but this is ${p.site}.`]);
    }
    if (facts.secret === "seed" && unknown) return out(["It asks for a wallet recovery phrase. No real service needs that."]);
    if (link.level === "medium") return { ...out([`It asks for your ${ask}, and the address looks doubtful.`, ...link.reasons]), level: "medium" };
    return null;
  }
  return { judge };
});
