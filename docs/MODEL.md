# How Hookline judges a link

Hookline reads the text of a link. It never opens it. Five things decide the answer:

1. **Reported links.** A compact list of about 56,000 links already reported as phishing, refreshed every three hours from the public OpenPhish feed.
2. **A trained model.** Two logistic regressions, one for the address and one for the path, read short runs of letters. A gradient-boosted tree model combines their scores with the shape of the link, how popular the site is, and whether it borrows a famous name.
3. **Recent name patterns.** Scammers reuse the shape of a name, such as `sp5ct12-kelmuri-biz` and `sp5ct12-mavlori-biz`. If at least half of a name is made of four-letter pieces that at least four sites reported in the last 30 days share, and that are rare on ordinary sites, the link moves up one level.
4. **A public scam list.** PhishDestroy lists about 1.2 million sites. It sometimes names real ones, so it only counts for sites outside the top million or on free hosting, where it moves the link up one level.
5. **A few plain rules**, such as an address hidden behind an `@`, or a link that says `paypal.com` and goes elsewhere.

After a page opens, `src/page.js` looks once more. It warns if the page asks for a password, card or recovery phrase while claiming to be a company whose site it isn’t, or while sending the answer to a form-mail service. It reads the title, headings and logos, never what you type.

## Data

| | Source | Size |
|---|---|---|
| Phishing | Every link added to the OpenPhish community feed, dated from the feed's Git history, plus verified PhishTank reports | 393,286 links |
| Ordinary | Links published in READMEs, blog lists, university and account-settings directories, free-subdomain registries and package homepages | 209,638 links |
| Ordinary, training only | Random Tranco top-1M sites | 119,991 sites |

One "ordinary" source turned out to contain a blocklist of about 1,000 spam sites. It was removed before the final training.

## Test

The model learned from earlier reports. We set thresholds on a separate validation set and tested on sites first reported after validation. A site appears on only one side of each split, with at most three phishing links per site. The already-reported list was switched off, because it would know the answers.

| Same 76,365 links | Phishing caught | Phishing stopped | Ordinary links flagged | Ordinary links stopped |
|---|---:|---:|---:|---:|
| Before (v0.3) | 35.90% | 3.34% | 0.70% | 0.03% |
| Address model | 83.04% | 61.25% | 0.82% | 0.08% |
| + this month’s name patterns (v1.1) | 87.47% | 68.14% | 0.83% | 0.08% |
| **+ public scam list (v1.2)** | **88.72%** | **70.55%** | 0.85% | 0.08% |

"Caught" means a yellow or red light. "Stopped" means a red one, where the click is held. The replay runs in date order: a link first reported on one day is judged using only names reported in the 30 days before it, and only list entries added before that day. The pattern rule’s cut-off was chosen on the validation set.

ROC-AUC of the model alone: 0.991. Free-hosted phishing caught: 93%. Phishing on its own domain: 75%.

**Tried and dropped:**

- Retraining every two weeks: 83.3% caught instead of 83.1%.
- A neural network that reads the address letter by letter: 87.48% instead of 87.47% once name patterns were on, at about twenty times the work per link.
- Phishing.Database, ScamSniffer, Hagezi, a scam-shop list, a crypto-scam list and a sample of newly registered domains: each added 0.04 points or less.


## Where it is weaker

- The page check has only been tested on pages written for the tests, not on real phishing pages. It is not counted in any number here.
- Name patterns depend on the extension having picked up recent reports. Each release includes the last 30 days, and Chrome has to run now and then to collect more.
- Free-hosted ordinary sites get a mark more often than others: 3.0% overall, and 6.5% on vercel.app for the model alone.
- Of the phishing the address model missed, 58% sat on free hosting, 38% on unranked domains of its own and 4% on established websites.
- The ordinary links lean toward tech, blogs and universities, so false alarms on other parts of the web may differ.
- Several versions were compared against this test period while the ordinary-link sources were being fixed, so treat the numbers as slightly optimistic.
- The released model repeats the same training with the latest available data. This evaluation does not cover phishing reported after that cutoff. On the same ordinary links it flags 0.74% and stops 0.13%.

## Reproduce

```sh
pip install -r ml/requirements.txt
python ml/build_links.py --data DATA --out DATA/links.jsonl
node ml/featurize.js DATA/links.jsonl DATA/feat
cutoff() {
  python -c 'import json, sys; print(json.load(open("docs/model-report.json"))["windows"][sys.argv[1]])' "$1"
}
python ml/train.py --links DATA/links.jsonl --feat DATA/feat --text-end "$(cutoff text_end)" --tree-end "$(cutoff tree_end)" --val-end "$(cutoff val_end)" --save DATA/tested.json --report DATA/report.json
node scripts/compare-model.js DATA/test-links.jsonl DATA/openphish.json DATA/tested.json
```

The OpenPhish community feed is for non-commercial use only.
