"""Train Hookline's link model, always testing on phishing reported after training ended.

Two text models (address, path) learn from the older links. A small tree model then learns,
on newer links the text models never saw, how to combine them with the shape of the address,
popularity and brand misuse. Thresholds come from one later month. The test is later still.

  python ml/train.py --links links.jsonl --feat feat --text-end 2026-06-01 --tree-end 2026-09-01 --val-end 2026-10-01
"""
import argparse, base64, hashlib, json
from pathlib import Path
import lightgbm as lgb
import numpy as np
from scipy.sparse import csr_matrix, vstack
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score

ROOT = Path(__file__).resolve().parent.parent
SIZE = 1 << 18
DENSE = ["platform", "ip", "nameLength", "digits", "digitRun", "hyphens", "entropy", "vowels", "consonantRun", "subLabels", "subLength",
    "hostLength", "pathLength", "depth", "queryLength", "queryParts", "hashLength", "hashEmail", "longToken", "pageFile", "hiddenDir", "cmsDir", "lureHost", "lurePath",
    "brandExact", "brandName", "brandNear", "brandSub", "brandPath", "port", "userinfo", "punycode", "root", "rank"]
HELD_OUT = {"jdm-contrib_jdm", "2factorauth_twofactorauth", "apple_password-manager-resources",
            "outcoldman_hackernews-personal-blogs", "emmabostian_developer-portfolios", "hosts:Evavic44_portfolio-ideas", "hosts:open-domains_register", "hosts:thedev-id_thedev.id"}

p = argparse.ArgumentParser()
p.add_argument("--links", required=True); p.add_argument("--feat", required=True)
p.add_argument("--start", default="2025-01-01"); p.add_argument("--text-end", required=True)
p.add_argument("--tree-end", required=True); p.add_argument("--val-end", required=True)
p.add_argument("--C", type=float, default=4.0)
p.add_argument("--high-fpr", type=float, default=0.001); p.add_argument("--medium-fpr", type=float, default=0.005)
p.add_argument("--shared-fpr", type=float, default=0.015); p.add_argument("--save"); p.add_argument("--report", help="also write the test report and test links"); p.add_argument("--cache")
a = p.parse_args()

rows = [json.loads(l) for l in open(a.links)]
meta = [l.rstrip("\n").split("\t") for l in open(a.feat + ".meta")]
y = np.array([r["y"] for r in rows]); date = np.array([r["d"] for r in rows]); src = np.array([r["s"] for r in rows])
site = [m[0] for m in meta]; platform = np.array([m[2] == "1" for m in meta]); suffix = np.array([m[3] for m in meta])
dense = np.fromfile(a.feat + ".dense", np.float32).reshape(len(rows), -1); assert dense.shape[1] == len(DENSE)

def sparse(kind):
    n = np.fromfile(f"{a.feat}.{kind}.len", np.int32); idx = np.fromfile(f"{a.feat}.{kind}.idx", np.int32)
    ptr = np.concatenate([[0], np.cumsum(n)]); val = np.repeat(1 / np.sqrt(np.maximum(n, 1)), n).astype(np.float32)
    return csr_matrix((val, idx, ptr), shape=(len(n), SIZE))
H, P = sparse("host"), sparse("path")

# A site belongs to the period it was first reported in; repeats never cross periods.
first = {}
for s, yy, d in zip(site, y, date):
    if yy and (s not in first or d < first[s]): first[s] = d
fd = np.array([first.get(s, "") for s in site])
bucket = np.array([int(hashlib.sha1(s.encode()).hexdigest()[:8], 16) % 100 for s in site])
held_sites = {s for s, g in zip(site, src) if g in HELD_OUT}
held = np.array([s in held_sites for s in site])
cnt, keep = {}, np.ones(len(rows), bool)
for i, s in enumerate(site):  # one campaign host cannot dominate
    cnt[s] = cnt.get(s, 0) + 1
    if cnt[s] > (3 if y[i] else 8): keep[i] = False

phish = y == 1; good = (y == 0) & (fd == ""); listed = good & (src != "tranco")
text = keep & ((phish & (fd >= a.start) & (fd < a.text_end)) | (good & ~held & (bucket < 55)))
tree = keep & ((phish & (fd >= a.text_end) & (fd < a.tree_end)) | (listed & ~held & (bucket >= 55) & (bucket < 75)))
val  = keep & ((phish & (fd >= a.tree_end) & (fd < a.val_end)) | (listed & ~held & (bucket >= 75) & (bucket < 85)))
test = keep & ((phish & (fd >= a.val_end)) | (listed & (held | (bucket >= 85))))
for n, m in dict(text=text, tree=tree, val=val, test=test).items(): print(n, "phish", int((m & phish).sum()), "ordinary", int((m & ~phish).sum()), flush=True)

def quantise(w):
    s = np.abs(w).max() / 127; return np.round(w / s).astype(np.int8), float(s)
def fit(X, m):
    c = LogisticRegression(C=a.C, max_iter=120, solver="lbfgs", class_weight="balanced").fit(X[m], y[m])
    q, s = quantise(c.coef_[0]); return q, s, float(c.intercept_[0])
haspath = np.diff(P.indptr) > 0
hq, pq = fit(H, text), fit(P, text & haspath)
sc = lambda X, q: X @ (q[0].astype(np.float32) * q[1]) + q[2]
hs = np.round(sc(H, hq), 4); ps = np.where(haspath, np.round(sc(P, pq), 4), 0)
F = np.column_stack([hs, ps, dense]).astype(np.float64); names = ["hostText", "pathText"] + DENSE
w = np.ones(len(y)); w[phish] = (tree & ~phish).sum() / max(1, (tree & phish).sum())
ds = lgb.Dataset(F[tree], y[tree], weight=w[tree], feature_name=names)
dv = lgb.Dataset(F[val], y[val], reference=ds)
bst = lgb.train(dict(objective="binary", learning_rate=0.05, num_leaves=31, min_data_in_leaf=60, feature_fraction=0.8, bagging_fraction=0.8, bagging_freq=1,
    lambda_l2=5, metric="average_precision", verbose=-1, num_threads=2, seed=2401, deterministic=True), ds, 500, [dv], callbacks=[lgb.early_stopping(50, verbose=False)])
s = bst.predict(F, raw_score=True)
print("trees", bst.best_iteration, sorted(zip(bst.feature_importance("gain").round(), names), reverse=True)[:14])

print("validation AP", round(average_precision_score(y[val], s[val]), 5), "recall at 0.5% false alarms", round(float((s[val & phish] >= np.quantile(s[val & ~phish], .995)).mean()), 4))
# Free-hosted sites get their own cut-offs, so a student's portfolio is not judged by the bar for a shop.
# "look" is never shown to anyone: it only decides which opened pages deserve a closer check.
T = {}
for kind, m, hf, mf in (("own", ~platform, a.high_fpr, a.medium_fpr), ("shared", platform, 2 * a.high_fpr, a.shared_fpr)):
    ok = val & ~phish & m; T[kind] = {"high": float(np.quantile(s[ok], 1 - hf)), "medium": float(np.quantile(s[ok], 1 - mf)), "look": float(np.quantile(s[ok], .90))}
    print(kind, int(ok.sum()), T[kind])
high = np.where(platform, T["shared"]["high"], T["own"]["high"]); medium = np.where(platform, T["shared"]["medium"], T["own"]["medium"])
def at(m, t): return float((s[m] >= t[m]).mean()) if m.any() else float("nan")
def line(name, m):
    r = dict(n=int(m.sum()), medium=round(at(m, medium), 4), high=round(at(m, high), 4)); print(f"{name:34} n={r['n']:6}  flagged {r['medium']:.2%}  high {r['high']:.2%}"); return r
tp, tn = test & phish, test & ~phish
rep = {"windows": vars(a), "groups": {}}
if tp.any():
    rep |= {"roc_auc": roc_auc_score(y[test], s[test]), "average_precision": average_precision_score(y[test], s[test])}
    print("AUC", rep["roc_auc"], "AP", rep["average_precision"], "| host text alone", roc_auc_score(y[test], hs[test]))
own_dom = ~platform; ranked = np.array([r["r"] for r in rows])
for n, m in {"phishing: all": tp, "phishing: OpenPhish": tp & (src == "openphish"), "phishing: PhishTank": tp & (src == "phishtank"),
    "phishing: free hosting": tp & platform, "phishing: own domain": tp & own_dom, "phishing: own domain, unranked": tp & own_dom & (ranked == 0), "phishing: ranked domain": tp & own_dom & (ranked > 0),
    "ordinary: all": tn, "ordinary: unseen sources": tn & held, "ordinary: account pages": tn & np.isin(src, ["jdm-contrib_jdm", "2factorauth_twofactorauth", "apple_password-manager-resources"]),
    "ordinary: unranked": tn & (ranked == 0) & own_dom, "ordinary: free hosting": tn & platform, "ordinary: pages.dev": tn & (suffix == "pages.dev"), "ordinary: vercel.app": tn & (suffix == "vercel.app"), "ordinary: github.io": tn & (suffix == "github.io"),
    "ordinary: free hosting, unseen": tn & platform & held}.items():
    if m.any(): rep["groups"][n] = line(n, m)
if a.cache: np.savez(a.cache, text=text, tree=tree, platform=platform, held=held, fd=fd, s=s, test=test, val=val, y=y, hs=hs, ps=ps, high=high, medium=medium); 
if a.report:
    with open(a.links.replace("links.jsonl", "test-links.jsonl"), "w") as f:
        for i in np.where(test)[0]: f.write(json.dumps({"u": rows[i]["u"], "d": str(fd[i]), "y": int(y[i]), "s": rows[i]["s"], "platform": bool(platform[i]), "held": bool(held[i])}) + "\n")
    Path(a.report).write_text(json.dumps(rep, indent=1, default=str) + "\n")
if a.save:
    def node(t):
        if "leaf_value" in t: return [round(t["leaf_value"], 5)]
        assert t["decision_type"] == "<="
        return [t["split_feature"], t["threshold"], node(t["left_child"]), node(t["right_child"])]
    trees = [node(t["tree_structure"]) for t in bst.dump_model(num_iteration=bst.best_iteration)["tree_info"]]
    b = lambda q: {"w": base64.b64encode(q[0].tobytes()).decode(), "scale": q[1], "bias": q[2]}
    out = {"version": 2, "size": SIZE, "host": b(hq), "path": b(pq), "features": names, "trees": trees, "thresholds": T,
           "trainedThrough": a.val_end}
    Path(a.save).write_text(json.dumps(out, separators=(",", ":")))
    pick = np.random.default_rng(1).choice(np.where(test)[0], 300, replace=False)
    (ROOT / "tests/fixtures/links-parity.json").write_text(json.dumps([{"u": rows[i]["u"], "r": rows[i]["r"], "s": round(float(s[i]), 5)} for i in pick if (y[i] == 0)][:120] ))
