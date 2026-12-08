// Shared helpers for building the CNS report and paper with docx-js.
const fs = require("fs");
const path = require("path");
const d = require("docx");

const ROOT = path.resolve(__dirname, "..", "..");
const EV = path.join(ROOT, "evidence");
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(EV, p), "utf8"));

function data() {
  const bench = readJSON("benchmarks/results.json");
  const scen = readJSON("scenarios/summary.json");
  const pytestOut = fs.readFileSync(path.join(EV, "tests/pytest_output.txt"), "utf8");
  const nTests = (pytestOut.match(/ PASSED/g) || []).length;
  const nFailed = (pytestOut.match(/ FAILED/g) || []).length;
  const sysinfo = fs.readFileSync(path.join(EV, "system_info.txt"), "utf8");
  const info = {};
  for (const line of sysinfo.split("\n")) {
    const m = line.match(/^(\w+)\s*:\s*(.*)$/);
    if (m) info[m[1]] = m[2].trim();
  }
  const pkgs = {};
  for (const m of sysinfo.matchAll(/^\s+([\w-]+)==([\w.]+)/gm)) pkgs[m[1]] = m[2];
  info.pkgs = pkgs;
  return { bench, scen, nTests, nFailed, info };
}

const f = (x, n = 3) => Number(x).toFixed(n);

// --- inline markup: **bold**, *italic*, `code`
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new d.TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new d.TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else if (t.startsWith("`")) out.push(new d.TextRun({ text: t.slice(1, -1), font: "Courier New", size: base.codeSize || 20, ...base, ...{ font: "Courier New" } }));
    else out.push(new d.TextRun({ text: t.slice(1, -1), italics: true, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new d.TextRun({ text: text.slice(last), ...base }));
  return out;
}

function makeKit(opts) {
  const { bodySize, font, contentWidth, justify = true, codeSize, captionSize, tableSize } = opts;
  const headerFill = opts.headerFill || "D9E2F3";
  const borderColor = opts.borderColor || "808080";
  const centerHeader = !!opts.centerHeader;
  const base = { codeSize };
  let figNo = 0, tabNo = 0;

  const p = (text, o = {}) => new d.Paragraph({
    children: runs(text, { ...base, ...(o.run || {}) }),
    alignment: o.align || (justify ? d.AlignmentType.JUSTIFIED : d.AlignmentType.LEFT),
    spacing: { after: o.after ?? 120, before: o.before ?? 0, line: o.line },
    indent: o.indent,
    keepNext: o.keepNext,
  });

  const bullet = (text, level = 0) => new d.Paragraph({
    children: runs(text, base), numbering: { reference: "bullets", level },
    alignment: justify ? d.AlignmentType.JUSTIFIED : d.AlignmentType.LEFT, spacing: { after: 60 },
  });
  const numbered = (text, ref = "numbers") => new d.Paragraph({
    children: runs(text, base), numbering: { reference: ref, level: 0 },
    alignment: justify ? d.AlignmentType.JUSTIFIED : d.AlignmentType.LEFT, spacing: { after: 60 },
  });

  const h = (level, text, o = {}) => new d.Paragraph({
    heading: [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3][level - 1],
    pageBreakBefore: o.pageBreakBefore,
    children: [new d.TextRun(text)],
  });

  function pngSize(file) {
    const b = fs.readFileSync(file);
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }

  function figure(file, caption, widthFrac = 1.0) {
    figNo += 1;
    const full = path.isAbsolute(file) ? file : path.join(EV, file);
    const { w, h } = pngSize(full);
    const widthPx = Math.round((contentWidth / 1440) * 96 * widthFrac);
    const heightPx = Math.round(widthPx * h / w);
    return [
      new d.Paragraph({
        alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
        children: [new d.ImageRun({ type: "png", data: fs.readFileSync(full), transformation: { width: widthPx, height: heightPx },
          altText: { title: `Figure ${figNo}`, description: caption, name: `fig${figNo}` } })],
      }),
      new d.Paragraph({
        alignment: d.AlignmentType.CENTER, spacing: { after: 200 },
        children: [new d.TextRun({ text: `Fig. ${figNo}. `, bold: true, size: captionSize }), ...runs(caption, { size: captionSize })],
      }),
    ];
  }
  const nextFig = () => figNo + 1;
  const nextTab = () => tabNo + 1;

  const border = { style: d.BorderStyle.SINGLE, size: 4, color: borderColor };
  const borders = { top: border, bottom: border, left: border, right: border };

  function table(header, rows, widths, caption, o = {}) {
    if (caption) tabNo += 1;
    const total = widths.reduce((a, b) => a + b, 0);
    const scale = contentWidth / total;
    const cw = widths.map((x) => Math.floor(x * scale));
    cw[cw.length - 1] += contentWidth - cw.reduce((a, b) => a + b, 0);
    const cell = (text, i, head) => new d.TableCell({
      borders, width: { size: cw[i], type: d.WidthType.DXA },
      shading: head ? { fill: headerFill, type: d.ShadingType.CLEAR, color: "auto" } : undefined,
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      children: [new d.Paragraph({
        alignment: head && centerHeader ? d.AlignmentType.CENTER : o.alignCols && o.alignCols[i] === "r" ? d.AlignmentType.RIGHT : d.AlignmentType.LEFT,
        children: runs(String(text), { size: tableSize, bold: head ? true : undefined, codeSize: tableSize - 2 }),
      })],
    });
    const out = [];
    if (caption) out.push(new d.Paragraph({
      alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 80 },
      children: [new d.TextRun({ text: o.romanCaption ? `TABLE ${roman(tabNo)}` : `Table ${tabNo}. `, bold: true, size: captionSize }),
        ...(o.romanCaption ? [new d.TextRun({ text: "", break: 1 })] : []),
        ...runs(o.romanCaption ? caption.toUpperCase() : caption, { size: captionSize })],
    }));
    out.push(new d.Table({
      width: { size: contentWidth, type: d.WidthType.DXA }, columnWidths: cw,
      rows: [new d.TableRow({ tableHeader: true, children: header.map((t, i) => cell(t, i, true)) }),
        ...rows.map((r) => new d.TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false)) }))],
    }));
    out.push(new d.Paragraph({ spacing: { after: 120 }, children: [] }));
    return out;
  }

  function code(text, size = codeSize) {
    const lines = text.replace(/\s+$/, "").split("\n");
    return lines.map((ln, i) => new d.Paragraph({
      shading: { fill: "F3F4F6", type: d.ShadingType.CLEAR, color: "auto" },
      spacing: { after: i === lines.length - 1 ? 160 : 0, line: 240 },
      keepLines: true, keepNext: i < lines.length - 1,
      children: [new d.TextRun({ text: ln.length ? ln : " ", font: "Courier New", size })],
    }));
  }

  return { p, bullet, numbered, h, figure, table, code, nextFig, nextTab };
}

function roman(n) {
  const m = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let s = "";
  for (const [v, r] of m) while (n >= v) { s += r; n -= v; }
  return s;
}

const numberingConfig = (indentStep = 360) => ({
  config: [
    { reference: "bullets", levels: [
      { level: 0, format: d.LevelFormat.BULLET, text: "•", alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: indentStep * 2, hanging: indentStep } } } },
      { level: 1, format: d.LevelFormat.BULLET, text: "–", alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: indentStep * 3, hanging: indentStep } } } },
    ] },
    ...["numbers", "numbers2", "numbers3", "numbers4"].map((reference) => ({ reference, levels: [
      { level: 0, format: d.LevelFormat.DECIMAL, text: "%1.", alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: indentStep * 2, hanging: indentStep } } } },
    ] })),
  ],
});

function excerpt(relFile, startRe, endRe) {
  const src = fs.readFileSync(path.join(ROOT, relFile), "utf8").split("\n");
  const s = src.findIndex((l) => startRe.test(l));
  if (s < 0) throw new Error(`excerpt start not found in ${relFile}: ${startRe}`);
  let e = src.findIndex((l, i) => i > s && endRe.test(l));
  if (e < 0) e = src.length;
  return src.slice(s, e).join("\n");
}

module.exports = { d, data, f, runs, makeKit, numberingConfig, excerpt, ROOT, EV, roman };
