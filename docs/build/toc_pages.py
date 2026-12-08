"""Find the page range of each Table of Contents entry in the rendered report PDF.

Pages are numbered continuously from the cover (DL report format), so the printed
page number equals the PDF page index + 1.
usage: toc_pages.py report.pdf toc_entries.json out.json
"""
import json
import re
import subprocess
import sys

pdf, entries_json, out = sys.argv[1:4]
text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
pages = [re.sub(r"\s+", "", p) for p in text.split("\f")]
if pages and not pages[-1]:
    pages.pop()
toc_idx = next(i for i, p in enumerate(pages) if "tableofcontents" in p.lower())

entries = json.load(open(entries_json))
starts, cursor = [], toc_idx + 1
for e in entries:
    key = re.sub(r"\s+", "", e["find"])
    idx = next((i for i in range(cursor, len(pages)) if key in pages[i]), None)
    if idx is None:
        sys.exit(f"TOC entry not found in PDF: {e['find']}")
    starts.append(idx + 1)
    cursor = idx

result = {}
for i, e in enumerate(entries):
    first = starts[i]
    last = (starts[i + 1] - 1) if i + 1 < len(starts) else len(pages)
    result[e["label"]] = str(first) if last <= first else f"{first}-{last}"
json.dump(result, open(out, "w"), indent=1)
print(f"{len(result)} TOC entries located; document has {len(pages)} pages")
