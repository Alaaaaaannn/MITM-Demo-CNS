// MITM dashboard blocks rebuilt from 21st previews (layout and behaviour only, own code):
//  ScenarioBoard  <- "Kubernetes Pod Table" (Hirael), "Departures Board" (flightcn), "Uptime Card" (Kokonut UI)
//  RunReport      <- "Incident Report Large" (reaviz) + dot-matrix numbers from "Signal Matrix Board" (Systra)
//  AuditLog       <- "Audit Log Table" (Spectrum UI)
//  PacketStream   <- "Streaming Data Rows" (Motiq)
import * as React from "react";
import { motion } from "framer-motion";
import { Check, Loader2, Play, X } from "lucide-react";
import { Hi, LogViewer, cn } from "../../twentyfirst";
import type { Ev, Outcome, RunResult, Scenario } from "../../lib";

// ---------- shared ----------
type Pill = { label: string; cls: string };
const pill = (p: Pill) => (
  <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-medium", p.cls)}>
    {p.label}
  </span>
);
const OK = "border-ok/30 bg-ok/10 text-ok";
const BAD = "border-bad/30 bg-bad/10 text-bad";
const WARN = "border-warn/30 bg-warn/10 text-warn";
const MUTED = "border-white/10 bg-ink-800 text-ink-300";
const ACC = "border-accent/30 bg-accent/10 text-accent";

function evPill(e: Ev): Pill {
  if (e.kind === "packet") {
    if (e.flavor === "leak") return { label: "Plaintext read", cls: BAD };
    if (e.flavor === "mod") return { label: "Modified", cls: BAD };
    if (e.flavor === "cipher") return { label: "Ciphertext", cls: OK };
    if (e.flavor === "error") return { label: "Error", cls: WARN };
    return { label: "Control", cls: MUTED };
  }
  if (e.kind === "attack") return { label: "Attack", cls: BAD };
  if (e.kind === "alert") return { label: "Alert", cls: WARN };
  if (e.kind === "failed") return { label: "Blocked", cls: WARN };
  if (e.kind === "ok") return { label: "OK", cls: OK };
  return { label: "Info", cls: MUTED };
}

function evBar(e: Ev) {
  const c = evPill(e).cls;
  return c === BAD ? "bg-bad" : c === WARN ? "bg-warn" : c === OK ? "bg-ok" : "bg-ink-700";
}

function Chips<T extends string>({ value, set, options, label }: {
  value: T; set: (v: T) => void; options: { v: T; label: string; n: number }[]; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => set(o.v)}
          className={cn("rounded-full border px-3 py-1 text-[15px]",
            value === o.v ? "border-ink-100 bg-ink-100 text-ink-950" : "border-white/10 text-ink-300 hover:bg-ink-800")}>
          {o.label} <span className="tabular-nums opacity-70">{o.n}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- scenario board ----------
export type Board = Record<number, { res: RunResult; evs: Ev[] }>;

function attackOk(o: Outcome) {
  return !(o.mallory_modified > 0 || o.mallory_read.length > 0);
}

type BoardFilter = "all" | "notrun" | "succeeded" | "defended" | "fail";

export function ScenarioBoard({ list, board, running, sel, pick, onRunAll, busy }: {
  list: Scenario[]; board: Board; running: number | null; sel: number;
  pick: (n: number) => void; onRunAll: () => void; busy: boolean;
}) {
  const [f, setF] = React.useState<BoardFilter>("all");
  const test = (s: Scenario, k: BoardFilter) => {
    const b = board[s.number];
    if (k === "all") return true;
    if (k === "notrun") return !b;
    if (!b) return false;
    if (k === "fail") return !b.res.passed;
    return k === "defended" ? attackOk(b.res.outcome) : !attackOk(b.res.outcome);
  };
  const opts: { v: BoardFilter; label: string }[] = [
    { v: "all", label: "All" }, { v: "notrun", label: "Not run" }, { v: "succeeded", label: "Attack succeeded" },
    { v: "defended", label: "Defended" }, { v: "fail", label: "Test failed" },
  ];
  const rows = list.filter((s) => test(s, f));
  const ran = list.filter((s) => board[s.number]);
  const passed = ran.filter((s) => board[s.number].res.passed).length;

  return (
    <section aria-label="All scenarios" className="rounded-xl border border-white/8 bg-ink-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/6 px-4 py-3">
        <h2 className="text-lg font-semibold">All scenarios</h2>
        <Chips label="Filter scenarios" value={f} set={setF} options={opts.map((o) => ({ ...o, n: list.filter((s) => test(s, o.v)).length }))} />
        <button onClick={onRunAll} disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 hover:bg-ink-800 disabled:opacity-40">
          {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {running ? `Running ${running} of ${list.length}` : "Run all 8"}
        </button>
      </div>

      <div className="max-h-[520px] overflow-auto">
        <table className="w-full text-left">
          <thead className="sticky top-0 z-10 bg-ink-800 text-ink-300">
            <tr>
              <th className="px-4 py-2 font-medium">#</th>
              <th className="px-4 py-2 font-medium">Scenario</th>
              <th className="px-4 py-2 font-medium">Outcome</th>
              <th className="w-[34%] px-4 py-2 font-medium">Event trace</th>
              <th className="px-4 py-2 font-medium">Test</th>
            </tr>
          </thead>
          <tbody key={f}>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-ink-400">
                No scenarios here yet. <button className="underline" onClick={() => setF("all")}>Show all</button>
              </td></tr>
            )}
            {rows.map((s) => {
              const b = board[s.number];
              const isRun = running === s.number;
              const out: Pill = isRun ? { label: "Running", cls: ACC } : !b ? { label: "Not run", cls: MUTED }
                : attackOk(b.res.outcome)
                  ? { label: b.res.outcome.alice_alert || b.res.outcome.bob_alert ? "Blocked" : "Ciphertext only", cls: OK }
                  : { label: b.res.outcome.mallory_modified ? "Message altered" : "Plaintext read", cls: BAD };
              return (
                <motion.tr key={s.number} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  className={cn("border-t border-white/6", sel === s.number && "bg-ink-800/70")}>
                  <td className="px-4 py-2.5 font-mono text-ink-300 tabular-nums">{s.number}</td>
                  <td className="px-4 py-2.5">
                    <button onClick={() => pick(s.number)} disabled={busy} className="text-left disabled:cursor-not-allowed">
                      <div className="font-medium">{s.title}</div>
                      <div className="text-[15px] text-ink-400">{s.mode} · {s.attack}</div>
                    </button>
                  </td>
                  <td className="px-4 py-2.5">{pill(out)}</td>
                  <td className="px-4 py-2.5">
                    {b ? (
                      <div className="flex h-7 items-stretch gap-px" aria-label={`${b.evs.length} events`}>
                        {b.evs.map((e) => (
                          <span key={e.i} title={`${e.actor}: ${e.text}`}
                            className={cn("min-w-[2px] flex-1 rounded-[2px] transition-transform hover:scale-y-125", evBar(e))} />
                        ))}
                      </div>
                    ) : <div className="h-7 rounded bg-ink-800/60" />}
                  </td>
                  <td className="px-4 py-2.5">
                    {b ? (b.res.passed
                      ? <span className="inline-flex items-center gap-1 font-semibold text-ok"><Check className="size-4" aria-hidden />PASS</span>
                      : <span className="inline-flex items-center gap-1 font-semibold text-bad"><X className="size-4" aria-hidden />FAIL</span>)
                      : <span className="text-ink-400">–</span>}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
          <caption className="caption-bottom py-2.5 text-[15px] text-ink-400">
            {ran.length} of {list.length} run · {passed} pass
          </caption>
        </table>
      </div>
    </section>
  );
}

// ---------- dot-matrix digits ----------
const GLYPH: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

export function DotNumber({ value, className }: { value: number; className?: string }) {
  const s = String(Math.max(0, Math.round(value)));
  const W = s.length * 6 - 1;
  return (
    <svg viewBox={`0 0 ${W * 6} 42`} className={cn("h-10", className)} role="img" aria-label={s}>
      {[...s].flatMap((ch, k) => GLYPH[ch].flatMap((row, y) => [...row].map((bit, x) => (
        <circle key={`${k}-${x}-${y}`} cx={(k * 6 + x) * 6 + 3} cy={y * 6 + 3} r={2.2}
          fill="currentColor" opacity={bit === "1" ? 1 : 0.08} />
      ))))}
    </svg>
  );
}

// ---------- run report ----------
export function RunReport({ shown, outcome, title }: { shown: Ev[]; outcome?: Outcome; title?: string }) {
  const end = shown.length ? shown[shown.length - 1].ms : 1;
  let n = 0;
  const pts = shown.map((e) => { if (e.kind === "packet") n++; return [e.ms, n] as const; });
  const max = Math.max(1, n);
  const W = 600, H = 150;
  const xy = pts.map(([t, v]) => `${((t / Math.max(end, 1)) * W).toFixed(1)},${(H - (v / max) * (H - 12)).toFixed(1)}`);
  const line = xy.length ? `M0,${H} L${xy.join(" L")}` : "";
  const area = xy.length ? `${line} L${W},${H} Z` : "";

  const leaks = shown.filter((e) => e.kind === "packet" && (e.flavor === "leak" || e.flavor === "mod")).length;
  const alerts = shown.filter((e) => e.kind === "alert" || e.kind === "failed").length;
  const tiles = [
    { k: "Packets through Mallory", v: n, cls: "text-ink-100" },
    { k: "Plaintext leaked or altered", v: leaks, cls: leaks ? "text-bad" : "text-ok" },
    { k: "Alerts raised", v: alerts, cls: alerts ? "text-warn" : "text-ink-300" },
    { k: "Handshake ms", v: outcome?.handshake_ms ?? 0, cls: "text-accent" },
  ];

  return (
    <section aria-label="Run report" className="overflow-hidden rounded-xl border border-white/8 bg-ink-900">
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="text-lg font-semibold">Run report</h2>
        <span className="text-ink-300">{title ?? "No run yet"}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-2 block h-36 w-full" aria-hidden>
        <defs>
          <linearGradient id="rr-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#5ec8e5" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#5ec8e5" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="rgba(255,255,255,.06)" />)}
        <path d={area} fill="url(#rr-fill)" />
        <path d={line} fill="none" stroke="#5ec8e5" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="px-4 pb-1 text-sm text-ink-400">Packets over time ({end.toFixed(0)} ms)</p>
      <div className="grid grid-cols-2 gap-px border-t border-white/6 bg-white/6">
        {tiles.map((t) => (
          <div key={t.k} className="bg-ink-900 px-4 py-3">
            <div className="text-[15px] text-ink-400">{t.k}</div>
            <DotNumber value={t.v} className={cn("mt-2", t.cls)} />
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- audit log (timeline) ----------
const ACTOR: Record<string, string> = {
  ALICE: "bg-accent/20 text-accent", BOB: "bg-ok/20 text-ok", MALLORY: "bg-bad/20 text-bad",
  SETUP: "bg-ink-700 text-ink-300", RESULT: "bg-ink-700 text-ink-100",
};
type LogFilter = "all" | "packet" | "attack" | "alert";

export function AuditLog({ shown, total }: { shown: Ev[]; total: number }) {
  const [f, setF] = React.useState<LogFilter>("all");
  const is = (e: Ev, k: LogFilter) => k === "all" || (k === "packet" ? e.kind === "packet"
    : k === "attack" ? e.kind === "attack" || e.flavor === "leak" || e.flavor === "mod" : e.kind === "alert" || e.kind === "failed");
  const rows = shown.filter((e) => is(e, f));
  const opts: { v: LogFilter; label: string }[] = [
    { v: "all", label: "All" }, { v: "packet", label: "Packets" }, { v: "attack", label: "Attacks" }, { v: "alert", label: "Alerts" },
  ];
  return (
    <section aria-label="Event log" className="flex h-[560px] flex-col rounded-xl border border-white/8 bg-ink-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/6 px-4 py-3">
        <h2 className="text-lg font-semibold">Event log</h2>
        <span className="font-mono text-ink-300 tabular-nums">{shown.length}/{total || "–"}</span>
        <Chips label="Filter events" value={f} set={setF} options={opts.map((o) => ({ ...o, n: shown.filter((e) => is(e, o.v)).length }))} />
      </div>
      <LogViewer className="m-2 flex-1 border-0 bg-transparent p-0 font-sans text-[16px]">
        {rows.length === 0 ? <div className="p-6 text-center text-ink-400">Events appear here while the scenario runs</div> : (
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-ink-900 text-sm text-ink-400">
              <tr><th className="px-2 py-1 font-medium">ms</th><th className="px-2 py-1 font-medium">Actor</th>
                <th className="px-2 py-1 font-medium">Event</th><th className="px-2 py-1 font-medium">Level</th></tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <motion.tr key={e.i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="border-t border-white/5 align-top">
                  <td className="px-2 py-1.5 font-mono text-ink-400 tabular-nums">{e.ms.toFixed(0)}</td>
                  <td className="px-2 py-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={cn("grid size-6 place-items-center rounded-full text-xs font-bold", ACTOR[e.actor])}>{e.actor[0]}</span>
                      <span className="text-[15px] capitalize text-ink-300">{e.actor.toLowerCase()}</span>
                    </span>
                  </td>
                  <td className="break-words px-2 py-1.5 font-mono text-[15px]"><Hi text={e.text} /></td>
                  <td className="px-2 py-1.5">{pill(evPill(e))}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        )}
      </LogViewer>
    </section>
  );
}

// ---------- packet stream ----------
export function PacketStream({ shown }: { shown: Ev[] }) {
  const pk = shown.filter((e) => e.kind === "packet");
  const rows = pk.slice(-8).reverse();
  return (
    <section aria-label="Packets" className="overflow-hidden rounded-xl border border-white/8 bg-ink-900">
      <div className="flex items-center justify-between border-b border-white/6 px-4 py-3">
        <h2 className="text-lg font-semibold">Packets through Mallory</h2>
        <span className="text-ink-300">Latest {rows.length} of {pk.length}</span>
      </div>
      <table className="w-full text-left">
        <thead className="text-sm text-ink-400">
          <tr><th className="px-4 py-2 font-medium">#</th><th className="px-4 py-2 font-medium">Direction</th>
            <th className="px-4 py-2 font-medium">What Mallory got</th><th className="px-4 py-2 font-medium">Payload</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-ink-400">Packets appear here as Mallory forwards them</td></tr>}
          {rows.map((e, idx) => (
            <motion.tr key={e.i} layout initial={{ opacity: 0, backgroundColor: "rgba(94,200,229,0.18)" }}
              animate={{ opacity: 1, backgroundColor: "rgba(94,200,229,0)" }} transition={{ duration: 1.2 }}
              className="border-t border-white/6">
              <td className="px-4 py-2 font-mono text-ink-400 tabular-nums">{pk.length - idx}</td>
              <td className="whitespace-nowrap px-4 py-2">{e.dir === "AB" ? "Alice → Bob" : "Bob → Alice"}</td>
              <td className="px-4 py-2">{pill(evPill(e))}</td>
              <td className="max-w-0 truncate px-4 py-2 font-mono text-[15px] text-ink-300" title={e.payload}><Hi text={e.payload ?? ""} /></td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
