"""Collect dated phishing links and ordinary links into one deduplicated list.

Phishing: every link ever added to the OpenPhish community feed, dated by the feed's own
Git history, plus PhishTank verified reports from 2025 on.
Ordinary: links people actually published (README lists, blog rolls, account-settings
directories, university lists, package homepages), plus Tranco domains for training only.
Nothing is ever visited.
"""
import argparse, collections, csv, hashlib, json, random, re
from pathlib import Path
from urllib.parse import urlsplit

p = argparse.ArgumentParser()
p.add_argument("--data", type=Path, required=True)
p.add_argument("--out", type=Path, required=True)
a = p.parse_args()
random.seed(2401)
rank = {}
for line in (a.data / "src_data/top-1m.csv").open():
    r, d = line.strip().split(","); rank[d] = int(r)

def host(u):
    try: return (urlsplit(u).hostname or "").lower().rstrip(".")
    except ValueError: return ""

def tier(h):
    """3 = top 10k, 2 = top 100k, 1 = top 1M, 0 = not ranked. Longest ranked parent wins."""
    parts = h.split(".")
    for i in range(len(parts) - 1):
        r = rank.get(".".join(parts[i:]))
        if r: return 3 if r <= 10_000 else 2 if r <= 100_000 else 1
    return 0

def key(u):
    s = urlsplit(u); h = host(u)
    return (h[4:] if h.startswith("www.") else h) + s.path.rstrip("/") + ("?" + s.query if s.query else "")

rows, seen = [], set()
phish = [(d, u, "openphish") for u, d in json.load(open(a.data / "openphish.json")).items()]
with (a.data / "src_data/online-valid.csv").open(errors="replace") as f:
    phish += [(r["submission_time"], r["url"], "phishtank") for r in csv.DictReader(f) if r["submission_time"] >= "2025"]
for d, u, src in sorted(phish):
    h = host(u)
    if not h or "." not in h: continue
    k = key(u)
    if k in seen: continue
    seen.add(k); rows.append({"u": u, "y": 1, "d": d[:10], "s": src, "r": tier(h)})
print("phishing", len(rows))

JUNK = re.compile(r"[{}$<>|*]|%s|example|localhost|contoso|yourdomain|your-|your_|\.local(?:/|:|$)|//foo|//bar|\.\.\.|username|#\{|127\.0\.|192\.168|//\d+\.\d+\.\d+\.\d+")
bad = {key(r["u"]) for r in rows}
groups = json.load(open(a.data / "benign_raw.json"))
groups["npm"] = (a.data / "npm/homes.txt").read_text().split("\n")
n0 = len(rows); per = collections.Counter(); bseen = set()
HELD = {"jdm-contrib_jdm", "2factorauth_twofactorauth", "apple_password-manager-resources", "outcoldman_hackernews-personal-blogs", "emmabostian_developer-portfolios", "hosts:Evavic44_portfolio-ideas", "hosts:open-domains_register", "hosts:thedev-id_thedev.id"}
order = sorted(groups, key=lambda g: g not in HELD)
for g in order:
    links = sorted({u.split(",")[0].rstrip("#") if "citizenlab" in g else u.rstrip("#") for u in groups[g]})
    random.shuffle(links)
    for u in links:
        h = host(u)
        if not h or "." not in h or JUNK.search(u) or len(u) > 600: continue
        k = key(u)
        if k in bseen or k in bad: continue
        if per[h] >= 6: continue
        per[h] += 1; bseen.add(k)
        rows.append({"u": u, "y": 0, "d": "", "s": g, "r": tier(h)})
print("ordinary", len(rows) - n0)
n1 = len(rows)
for d in random.sample(sorted(rank), 120_000):
    if d not in bad: rows.append({"u": f"https://{d}/", "y": 0, "d": "", "s": "tranco", "r": 0})
print("tranco", len(rows) - n1)
with a.out.open("w") as f:
    for r in rows: f.write(json.dumps(r) + "\n")
