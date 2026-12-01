#!/usr/bin/env bash
# Build the report (two passes for TOC page numbers) and the paper, then render PDFs.
set -euo pipefail
cd "$(dirname "$0")"
SOFFICE="/home/alan/Projects/CNS/.venv/bin/python /home/alan/.claude/plugins/cache/anthropic-agent-skills/document-skills/e4bb5d960d87/skills/docx/scripts/office/soffice.py"
pdf() { (cd .. && $SOFFICE --headless --convert-to pdf "$1" >/dev/null 2>&1); }
node report.js
pdf CNS_Project_Report.docx
python3 toc_pages.py ../CNS_Project_Report.pdf report_headings.json toc.json
node report.js toc.json
node paper.js
for f in CNS_Project_Report.docx CNS_Technical_Paper_IEEE.docx; do zip -qd ../$f '*/' 2>/dev/null || true; pdf $f; done
pdfinfo ../CNS_Project_Report.pdf | grep Pages
pdfinfo ../CNS_Technical_Paper_IEEE.pdf | grep Pages
