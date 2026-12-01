"""Find the printed page number of each heading in the rendered report PDF."""
import json, re, subprocess, sys
pdf, headings_json, out = sys.argv[1:4]
text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
pages = text.split("\f")
norm = lambda s: re.sub(r"\s+", "", s)
npages = [norm(p) for p in pages]
toc_idx = next(i for i, p in enumerate(npages) if "TABLEOFCONTENTS" in p)
# main matter starts on the first page after the TOC that contains the first heading
heads = json.load(open(headings_json))
first = norm(heads[0]["text"])
start = next(i for i in range(toc_idx + 1, len(npages)) if first in npages[i])
result, cursor = {}, start
for h in heads:
    key = norm(h["text"])
    idx = next((i for i in range(cursor, len(npages)) if key in npages[i]), None)
    if idx is None:
        print("NOT FOUND:", h["text"]); continue
    result[h["text"]] = idx - start + 1
    cursor = idx
json.dump(result, open(out, "w"), indent=1)
print(f"{len(result)}/{len(heads)} headings located; main matter starts at PDF page {start + 1}")
