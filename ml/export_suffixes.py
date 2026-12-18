"""Export the ICANN public-suffix rules used in training so the extension computes
registrable domains exactly as the model saw them."""
import json
from pathlib import Path

import tldextract

extractor = tldextract.TLDExtract(suffix_list_urls=())._get_tld_extractor()
rules = sorted(extractor.tlds_excl_private)
out = Path(__file__).resolve().parent.parent / "assets" / "public-suffixes.json"
out.write_text(json.dumps({"version": 1, "rules": rules}, separators=(",", ":")))
print(len(rules), "rules ->", out, out.stat().st_size, "bytes")
print([r for r in rules if r.startswith(("*", "!"))][:5])
