# How Hookline judges a link

Hookline reads the text of a link. It never opens it. Three things decide the answer:

1. **Reported links.** A compact list of about 56,000 links already reported as phishing, refreshed twice a day from the public OpenPhish feed.
2. **A trained model.** Two logistic regressions, one for the address and one for the path, read short runs of letters. A gradient-boosted tree model combines their scores with the shape of the link, how popular the site is, and whether it borrows a famous name.
3. **A few plain rules**, such as an address hidden behind an `@`, or a link that says `paypal.com` and goes elsewhere.

## Data

| | Source | Size |
|---|---|---|
| Phishing | Every link added to the OpenPhish community feed since October 2024, dated from the feed's Git history, plus verified PhishTank reports from 2025 on | 393,286 links |
| Ordinary | Links published in READMEs, blog lists, university and account-settings directories, free-subdomain registries and package homepages | 209,638 links |
| Ordinary, training only | Random Tranco top-1M sites | 119,991 sites |

One "ordinary" source turned out to contain a blocklist of about 1,000 spam sites. It was removed before the final training.

## Test

The tested model learned only from links reported before October 2026, and its cut-offs were set on September alone. It was then tested on phishing sites first reported from October 1 to December 24, 2026. A site appears on only one side of each split, with at most three phishing links per site. The already-reported list was switched off, because it would know the answers.

| Same 76,365 links | Phishing caught | Phishing stopped | Ordinary links flagged | Ordinary links stopped |
|---|---:|---:|---:|---:|
| Before (v0.3) | 35.90% | 3.34% | 0.70% | 0.03% |
| **Now (v1.0)** | **83.04%** | **61.25%** | 0.82% | 0.08% |

"Caught" means marked with a lemon or a tomato. "Stopped" means a tomato, where the click is held.

ROC-AUC of the model alone: 0.991. Free-hosted phishing caught: 87%. Phishing on its own domain: 73%.

## Where it is weaker

- Free-hosted ordinary sites get a mark more often than others: 3.0% overall, and 6.5% on vercel.app for the model alone.
- Hacked but well-known websites. Only 39% of phishing on ranked domains was flagged by the model.
- The ordinary links lean toward tech, blogs and universities, so false alarms on other parts of the web may differ.
- Several versions were compared against this test period while the ordinary-link sources were being fixed, so treat the numbers as slightly optimistic.
- The released model repeats the same training with data through December 24. It has no later phishing to be tested on yet. On the same ordinary links it flags 0.74% and stops 0.13%.

## Reproduce

```sh
pip install -r ml/requirements.txt
python ml/build_links.py --data DATA --out DATA/links.jsonl
node ml/featurize.js DATA/links.jsonl DATA/feat
python ml/train.py --links DATA/links.jsonl --feat DATA/feat --text-end 2026-06-01 --tree-end 2026-09-01 --val-end 2026-10-01 --save DATA/tested.json --report DATA/report.json
node scripts/compare-model.js DATA/test-links.jsonl DATA/tested.json
```

The OpenPhish community feed is for non-commercial use only.
