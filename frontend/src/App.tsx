import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Eye, Fingerprint, Gauge, KeyRound, Lock, Play, Radio, RotateCcw, ShieldAlert, ShieldCheck,
  SkipForward, Skull, Terminal, User, Zap,
} from "lucide-react";
import { AnimatedBeam, LogLine, LogViewer, cn, type LogLevel } from "./twentyfirst";
import { PHASES, attackResult, derive, parse, type Ev, type Live, type RunResult, type Scenario } from "./lib";

const STEP_MS = 650;
type Status = "idle" | "running" | "playing" | "done" | "error";

// ---------- account highlighting ----------
export function Hi({ text }: { text: string }) {
  return (
    <>
      {text.split(/(1234-5678|9999-0000)/).map((part, i) =>
        part === "1234-5678" ? (
          <mark key={i} className="rounded bg-emerald-400 px-1.5 font-bold text-black">{part}</mark>
        ) : part === "9999-0000" ? (
          <mark key={i} className="animate-pulse rounded bg-red-500 px-1.5 font-bold text-white">{part}</mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

const TONES = {
  idle: { a: "#38bdf8", b: "#6366f1", label: "Standing by", cls: "text-sky-300" },
  good: { a: "#10b981", b: "#22d3ee", label: "Channel protected", cls: "text-emerald-300" },
  bad: { a: "#f97316", b: "#ef4444", label: "Channel compromised", cls: "text-red-400" },
  blocked: { a: "#ef4444", b: "#64748b", label: "Attack blocked", cls: "text-amber-300" },
};

export default function App() {
  const [list, setList] = React.useState<Scenario[]>([]);
  const [sel, setSel] = React.useState(3);
  const [res, setRes] = React.useState<RunResult | null>(null);
  const [evs, setEvs] = React.useState<Ev[]>([]);
  const [cur, setCur] = React.useState(0);
  const [status, setStatus] = React.useState<Status>("idle");
  const [speed, setSpeed] = React.useState(1);
  const [err, setErr] = React.useState("");

  React.useEffect(() => {
    fetch("/api/scenarios").then((r) => r.json()).then(setList).catch(() => setErr("Couldn't reach the backend. Start it with python -m securechat.web"));
  }, []);

  async function runLive() {
    setStatus("running"); setRes(null); setEvs([]); setCur(0); setErr("");
    try {
      const r = await fetch(`/api/run/${sel}`, { method: "POST" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: RunResult = await r.json();
      await new Promise((ok) => setTimeout(ok, 900)); // let the "spinning up" stage show
      setRes(data); setEvs(parse(data.log)); setStatus("playing");
    } catch (e) {
      setErr(`Run failed: ${(e as Error).message}`); setStatus("error");
    }
  }

  React.useEffect(() => {
    if (status !== "playing") return;
    if (cur >= evs.length) { setStatus("done"); return; }
    const prev = evs[cur - 1];
    const mult = prev?.kind === "packet" ? 1.7 : prev && prev.kind !== "info" ? 1.5 : 1;
    const t = setTimeout(() => setCur((c) => c + 1), (STEP_MS * mult) / speed);
    return () => clearTimeout(t);
  }, [status, cur, evs, speed]);

  const shown = evs.slice(0, cur);
  const live = derive(shown);
  const last = shown[shown.length - 1];
  const scenario = list.find((s) => s.number === sel);
  const tone = live.blocked ? "blocked" : live.compromised ? "bad" : live.secure || (last && /established/.test(last.text) && res && !res.outcome.mallory_read.length) ? "good" : "idle";

  return (
    <div className="min-h-screen bg-[#070a0f] bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.08),transparent_60%)] text-slate-100">
      <div className="scanlines pointer-events-none fixed inset-0 z-50" />
      <div className="mx-auto max-w-[1500px] space-y-5 px-6 py-5">
        <Header status={status} />

        <ScenarioPicker list={list} sel={sel} setSel={(n) => { if (status !== "running" && status !== "playing") { setSel(n); setStatus("idle"); setRes(null); setEvs([]); setCur(0); } }}
          onRun={runLive} status={status} speed={speed} setSpeed={setSpeed}
          onSkip={() => setCur(evs.length)} />

        {err && <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-lg text-red-300">{err}</div>}

        {scenario && <ScenarioInfo s={scenario} />}

        <Stage status={status} evs={evs} cur={cur} last={last} live={live} tone={tone} speed={speed} res={res} />

        <div className="grid gap-5 lg:grid-cols-3">
          <PartyPanel who="Alice" role="Sender" color="sky" icon={<User className="size-6" />} p={live.alice} sentLabel="Sent" />
          <MalloryPanel live={live} />
          <PartyPanel who="Bob" role="Receiver" color="emerald" icon={<User className="size-6" />} p={live.bob} sentLabel="Replies" bob />
        </div>

        <FingerprintBar a={live.alice.fp} b={live.bob.fp} />

        <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
          <Timeline shown={shown} total={evs.length} />
          <Wire wire={res?.wire ?? ""} reveal={status === "done"} />
        </div>
      </div>
    </div>
  );
}

// ---------- header ----------
function Header({ status }: { status: Status }) {
  const busy = status === "running" || status === "playing";
  return (
    <header className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="relative grid size-11 place-items-center rounded-xl border border-sky-400/30 bg-sky-400/10">
          <ShieldAlert className="size-6 text-sky-300" />
          <span className="absolute -right-1 -top-1 size-3 animate-ping rounded-full bg-sky-400/70" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SecureChat <span className="text-sky-400">MITM Lab</span></h1>
          <p className="text-sm text-slate-400">Live man-in-the-middle attack and defence on a real TCP chat</p>
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 font-mono text-sm">
        <span className={cn("size-2.5 rounded-full", busy ? "animate-pulse bg-red-500" : "bg-emerald-400")} />
        {busy ? "LIVE · capturing" : "Ready"}
      </div>
    </header>
  );
}

// ---------- picker ----------
function ScenarioPicker({ list, sel, setSel, onRun, status, speed, setSpeed, onSkip }: {
  list: Scenario[]; sel: number; setSel: (n: number) => void; onRun: () => void; status: Status;
  speed: number; setSpeed: (n: number) => void; onSkip: () => void;
}) {
  const busy = status === "running" || status === "playing";
  return (
    <div className="flex flex-wrap items-stretch gap-3">
      <div className="grid flex-1 grid-cols-4 gap-2 xl:grid-cols-8">
        {list.map((s) => (
          <button key={s.number} onClick={() => setSel(s.number)} disabled={busy && s.number !== sel}
            className={cn("group rounded-xl border px-3 py-2 text-left transition",
              s.number === sel ? "border-sky-400 bg-sky-400/15 shadow-[0_0_24px_-6px_rgba(56,189,248,0.6)]" : "border-white/10 bg-white/[0.03] hover:border-white/30",
              busy && s.number !== sel && "opacity-40")}>
            <div className="flex items-center justify-between">
              <span className="text-2xl font-bold tabular-nums">{s.number}</span>
              <span className="rounded bg-white/10 px-1.5 font-mono text-[11px] uppercase">{s.mode}</span>
            </div>
            <div className={cn("font-mono text-sm", s.attack === "passive" ? "text-slate-400" : "text-red-300")}>{s.attack}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <button onClick={onRun} disabled={busy}
          className="relative flex flex-1 items-center gap-2 overflow-hidden rounded-xl bg-red-600 px-7 text-xl font-bold shadow-[0_0_30px_-5px_rgba(239,68,68,0.7)] transition hover:bg-red-500 disabled:bg-slate-700 disabled:shadow-none">
          {status === "done" ? <RotateCcw className="size-6" /> : <Play className="size-6" />}
          {busy ? "Running…" : status === "done" ? "Run again" : "Run live"}
          {!busy && <span className="shine absolute inset-0" />}
        </button>
        <div className="flex gap-1">
          {[0.5, 1, 2].map((s) => (
            <button key={s} onClick={() => setSpeed(s)}
              className={cn("flex-1 rounded-md border px-2 py-1 font-mono text-sm", speed === s ? "border-sky-400 text-sky-300" : "border-white/10 text-slate-400")}>{s}×</button>
          ))}
          <button onClick={onSkip} disabled={status !== "playing"} title="Skip to end"
            className="rounded-md border border-white/10 px-2 text-slate-400 disabled:opacity-30"><SkipForward className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}

function ScenarioInfo({ s }: { s: Scenario }) {
  return (
    <motion.div key={s.number} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      className="grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 md:grid-cols-[2fr_1fr_1fr]">
      <div>
        <div className="font-mono text-sm text-sky-400">SCENARIO {s.number}</div>
        <div className="text-2xl font-semibold">{s.title}</div>
      </div>
      <div><div className="text-xs uppercase tracking-widest text-slate-500">Goal</div><div className="text-lg">{s.goal}</div></div>
      <div><div className="text-xs uppercase tracking-widest text-slate-500">Expected</div><div className="text-lg text-slate-300"><Hi text={s.expected} /></div></div>
    </motion.div>
  );
}

// ---------- stage ----------
function Stage({ status, evs, cur, last, live, tone, speed, res }: {
  status: Status; evs: Ev[]; cur: number; last?: Ev; live: Live; tone: keyof typeof TONES; speed: number; res: RunResult | null;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const a = React.useRef<HTMLDivElement>(null);
  const m = React.useRef<HTMLDivElement>(null);
  const b = React.useRef<HTMLDivElement>(null);
  const T = TONES[tone];
  const busy = status === "running" || status === "playing";
  const dur = busy ? 1.4 : 3;
  const phase = last?.phase ?? (status === "running" ? 0 : -1);
  const pct = evs.length ? (cur / evs.length) * 100 : 0;
  const hot = (who: string) => last?.actor === who || (last?.kind === "packet" && who === "MALLORY");

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1018]">
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />

      {/* phase stepper + progress */}
      <div className="relative z-10 border-b border-white/10 px-6 pt-4 pb-3">
        <div className="flex items-center gap-2">
          {PHASES.map((p, i) => (
            <React.Fragment key={p}>
              <div className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium transition",
                i < phase || (i === phase && status === "done") ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                  : i === phase ? "border-sky-400 bg-sky-400/15 text-sky-200" : "border-white/10 text-slate-500")}>
                <span className={cn("size-2 rounded-full", i === phase && busy ? "animate-ping bg-sky-400" : i <= phase ? "bg-emerald-400" : "bg-slate-600")} />
                {p}
              </div>
              {i < PHASES.length - 1 && <div className={cn("h-px flex-1", i < phase ? "bg-emerald-400/50" : "bg-white/10")} />}
            </React.Fragment>
          ))}
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          {status === "running" ? (
            <div className="indeterminate h-full w-1/3 rounded-full bg-sky-400" />
          ) : (
            <motion.div className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400" animate={{ width: `${status === "done" ? 100 : pct}%` }} transition={{ duration: 0.4 }} />
          )}
        </div>
      </div>

      {/* actors */}
      <div ref={box} className="relative h-[340px] px-[8%]">
        <AnimatedBeam containerRef={box} fromRef={a} toRef={m} curvature={-40} duration={dur} gradientStartColor={T.a} gradientStopColor={T.b} />
        <AnimatedBeam containerRef={box} fromRef={m} toRef={b} curvature={-40} duration={dur} delay={dur / 2} gradientStartColor={T.a} gradientStopColor={T.b}
          pathOpacity={tone === "blocked" ? 0.05 : 0.15} />
        <AnimatedBeam containerRef={box} fromRef={b} toRef={m} curvature={-40} duration={dur * 1.3} reverse gradientStartColor={T.b} gradientStopColor={T.a} />
        <AnimatedBeam containerRef={box} fromRef={m} toRef={a} curvature={-40} duration={dur * 1.3} reverse delay={dur / 3} gradientStartColor={T.b} gradientStopColor={T.a} />

        <div className="relative z-10 flex h-full items-center justify-between">
          <Node refEl={a} name="Alice" sub="sender" ring="sky" hot={hot("ALICE")} alert={!!live.alice.alert} icon={<User className="size-10" />} />
          <Node refEl={m} name="Mallory" sub="attacker in the middle" ring="red" hot={hot("MALLORY")} attack={last?.kind === "attack"} failed={live.blocked}
            icon={<Skull className="size-11" />} radar />
          <Node refEl={b} name="Bob" sub="receiver" ring="emerald" hot={hot("BOB")} alert={!!live.bob.alert} icon={<User className="size-10" />} />
        </div>

        <AnimatePresence>
          {last?.kind === "packet" && status === "playing" && (
            <Packet key={last.i} ev={last} box={box} a={a} m={m} b={b} speed={speed} />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {last && (last.kind === "attack" || last.kind === "alert" || last.kind === "failed") && status === "playing" && (
            <motion.div key={`burst${last.i}`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              className={cn("absolute bottom-3 left-1/2 z-20 max-w-[70%] -translate-x-1/2 rounded-xl border px-4 py-2 text-center text-lg font-semibold",
                last.kind === "attack" ? "border-red-500 bg-red-950/90 text-red-200" : "border-amber-400 bg-amber-950/90 text-amber-100")}>
              {last.kind === "attack" ? <Zap className="mr-2 inline size-5" /> : <ShieldAlert className="mr-2 inline size-5" />}
              <Hi text={last.text.length > 140 ? last.text.slice(0, 140) + "…" : last.text} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ticker + stats */}
      <div className="relative z-10 grid items-center gap-4 border-t border-white/10 bg-black/30 px-6 py-3 md:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 items-center gap-3 font-mono text-[17px]">
          <Radio className={cn("size-5 shrink-0", busy ? "animate-pulse text-red-400" : "text-slate-500")} />
          <AnimatePresence mode="wait">
            <motion.div key={last?.i ?? status} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}
              className="min-w-0 truncate">
              {status === "running" ? "Spinning up Bob's server, Mallory's proxy and Alice's client on localhost…"
                : last ? <><span className="text-slate-500">[{last.actor}]</span> <Hi text={last.text} /></>
                  : "Standing by. Pick a scenario and press Run live."}
            </motion.div>
          </AnimatePresence>
          <span className="caret shrink-0">▍</span>
        </div>
        <div className="flex gap-5 font-mono text-sm">
          <Stat label="t" value={last ? `${last.ms.toFixed(1)}ms` : "—"} />
          <Stat label="frames" value={live.mallory.packets} />
          <Stat label="leaked" value={live.mallory.read.length} bad={live.mallory.read.length > 0} />
          <Stat label="altered" value={live.mallory.mod.length} bad={live.mallory.mod.length > 0} />
          <span className={cn("self-center font-sans font-semibold", T.cls)}>{T.label}</span>
        </div>
      </div>

      <AnimatePresence>{status === "done" && res && <Verdict res={res} />}</AnimatePresence>
    </section>
  );
}

function Stat({ label, value, bad }: { label: string; value: React.ReactNode; bad?: boolean }) {
  return (
    <div className="text-center">
      <div className={cn("text-lg font-bold tabular-nums", bad ? "text-red-400" : "text-slate-100")}>{value}</div>
      <div className="text-[11px] uppercase tracking-widest text-slate-500">{label}</div>
    </div>
  );
}

const RING = { sky: "border-sky-400 text-sky-300 shadow-sky-500/40", red: "border-red-500 text-red-400 shadow-red-500/40", emerald: "border-emerald-400 text-emerald-300 shadow-emerald-500/40" };

function Node({ refEl, name, sub, ring, icon, hot, alert, attack, failed, radar }: {
  refEl: React.RefObject<HTMLDivElement | null>; name: string; sub: string; ring: keyof typeof RING; icon: React.ReactNode;
  hot?: boolean; alert?: boolean; attack?: boolean; failed?: boolean; radar?: boolean;
}) {
  return (
    <div className="flex w-44 flex-col items-center gap-3">
      <div className="relative">
        {radar && <div className="radar absolute -inset-6 rounded-full border-2 border-dashed border-red-500/40" />}
        <div className="breathe absolute -inset-2 rounded-full border border-white/10" />
        <motion.div ref={refEl} animate={{ scale: hot ? 1.12 : 1 }} transition={{ type: "spring", stiffness: 300, damping: 15 }}
          className={cn("relative grid size-28 place-items-center rounded-full border-2 bg-[#0d1520] shadow-[0_0_40px_-5px]", RING[ring],
            attack && "!border-red-400 !bg-red-950 !shadow-red-500/80")}>
          {icon}
        </motion.div>
        {alert && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -right-3 -top-3 grid size-11 place-items-center rounded-full bg-amber-400 text-black shadow-lg shadow-amber-400/50">
            <ShieldCheck className="size-6" />
          </motion.div>
        )}
        {failed && radar && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -right-3 -top-3 rounded-full bg-slate-800 px-2 py-0.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400">
            FOILED
          </motion.div>
        )}
      </div>
      <div className="text-center">
        <div className="text-2xl font-bold">{name}</div>
        <div className="text-sm text-slate-400">{sub}</div>
      </div>
    </div>
  );
}

const FLAVOR = {
  leak: { cls: "border-amber-400 bg-amber-950 text-amber-100", icon: <Eye className="size-4" />, tag: "READ BY MALLORY" },
  mod: { cls: "border-red-500 bg-red-950 text-red-100", icon: <Zap className="size-4" />, tag: "ALTERED" },
  cipher: { cls: "border-emerald-400 bg-emerald-950 text-emerald-100", icon: <Lock className="size-4" />, tag: "ENCRYPTED" },
  error: { cls: "border-red-400 bg-red-950 text-red-100", icon: <ShieldAlert className="size-4" />, tag: "ABORT" },
  ctrl: { cls: "border-sky-400 bg-slate-900 text-sky-100", icon: <KeyRound className="size-4" />, tag: "HANDSHAKE" },
};

function Packet({ ev, box, a, m, b, speed }: {
  ev: Ev; box: React.RefObject<HTMLDivElement | null>; a: React.RefObject<HTMLDivElement | null>;
  m: React.RefObject<HTMLDivElement | null>; b: React.RefObject<HTMLDivElement | null>; speed: number;
}) {
  const cx = (r: React.RefObject<HTMLDivElement | null>) => {
    const c = box.current!.getBoundingClientRect(), e = r.current!.getBoundingClientRect();
    return e.left - c.left + e.width / 2;
  };
  if (!box.current || !a.current || !m.current || !b.current) return null;
  const [from, to] = ev.dir === "AB" ? [a, b] : [b, a];
  const f = FLAVOR[ev.flavor ?? "ctrl"];
  const label = (ev.payload ?? "").replace(/^(PLAINTEXT READ|DECRYPTED|MODIFIED to): /, "");
  const dur = (STEP_MS * 1.6) / 1000 / speed;
  return (
    <motion.div
      initial={{ left: cx(from), opacity: 0 }}
      animate={{ left: [cx(from), cx(m), cx(m), cx(to)], opacity: [0, 1, 1, 1] }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ duration: dur, times: [0, 0.35, 0.65, 1], ease: "easeInOut" }}
      className="absolute top-[14%] z-20 -translate-x-1/2">
      <div className={cn("flex max-w-[380px] flex-col rounded-lg border-2 px-3 py-1.5 font-mono text-sm shadow-xl", f.cls)}>
        <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider opacity-80">{f.icon}{f.tag} · {ev.dir === "AB" ? "Alice → Bob" : "Bob → Alice"}</span>
        <span className="truncate"><Hi text={label.length > 60 ? label.slice(0, 60) + "…" : label} /></span>
      </div>
    </motion.div>
  );
}

function Verdict({ res }: { res: RunResult }) {
  const ar = attackResult(res.outcome);
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      className={cn("relative z-10 flex flex-wrap items-center gap-6 border-t-2 px-6 py-5",
        res.passed ? "border-emerald-400 bg-emerald-500/10" : "border-red-500 bg-red-500/10")}>
      <div className={cn("rounded-2xl px-8 py-3 text-5xl font-black tracking-wider",
        res.passed ? "bg-emerald-400 text-black shadow-[0_0_50px_-5px_rgba(52,211,153,0.8)]" : "bg-red-600 text-white shadow-[0_0_50px_-5px_rgba(239,68,68,0.8)]")}>
        {res.passed ? "PASS" : "FAIL"}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-lg text-slate-300">{res.passed ? "Behaved exactly as expected" : "Did NOT behave as expected"}</div>
        <div className={cn("flex items-center gap-2 text-2xl font-bold", ar.ok ? "text-emerald-300" : "text-red-400")}>
          {ar.ok ? <ShieldCheck className="size-7" /> : <Skull className="size-7" />}{ar.text}
        </div>
      </div>
      <div className="flex items-center gap-2 font-mono text-slate-400"><Gauge className="size-5" /> handshake {res.outcome.handshake_ms.toFixed(1)} ms</div>
    </motion.div>
  );
}

// ---------- panels ----------
function Card({ title, sub, icon, accent, children }: { title: string; sub: string; icon: React.ReactNode; accent: string; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-2xl border bg-white/[0.03] p-5", accent)}>
      <div className="mb-4 flex items-center gap-3">
        {icon}
        <div><div className="text-xl font-bold">{title}</div><div className="text-sm text-slate-400">{sub}</div></div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function MsgList({ label, items, empty, tone = "text-slate-200" }: { label: string; items: string[]; empty: string; tone?: string }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-slate-500">{label} · {items.length}</div>
      {items.length === 0 ? <div className="text-slate-600 italic">{empty}</div> : (
        <ul className="space-y-1.5">
          <AnimatePresence initial={false}>
            {items.map((t, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                className={cn("rounded-md bg-black/30 px-3 py-1.5 text-[16px] leading-snug", tone)}><Hi text={t} /></motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function AlertBox({ text }: { text: string }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
      className="flex gap-2 rounded-lg border border-amber-400/60 bg-amber-400/10 px-3 py-2 text-amber-100">
      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-300" /><span><b>Security alert:</b> {text}</span>
    </motion.div>
  );
}

function PartyPanel({ who, role, color, icon, p, sentLabel, bob }: { who: string; role: string; color: "sky" | "emerald"; icon: React.ReactNode; p: Live["alice"]; sentLabel: string; bob?: boolean }) {
  return (
    <Card title={who} sub={role} accent={color === "sky" ? "border-sky-400/30" : "border-emerald-400/30"}
      icon={<div className={cn("grid size-11 place-items-center rounded-full", color === "sky" ? "bg-sky-400/15 text-sky-300" : "bg-emerald-400/15 text-emerald-300")}>{icon}</div>}>
      {p.alert && <AlertBox text={p.alert} />}
      {bob ? <MsgList label="Received" items={p.recv} empty="Nothing received yet" /> : <MsgList label={sentLabel} items={p.sent} empty="Nothing sent yet" />}
      {bob ? null : <MsgList label="Received" items={p.recv} empty="No replies yet" tone="text-slate-400" />}
      <div className="flex items-center gap-2 font-mono text-sm text-slate-400"><Fingerprint className="size-4" />{p.fp || "no session key yet"}</div>
    </Card>
  );
}

function MalloryPanel({ live }: { live: Live }) {
  const M = live.mallory;
  return (
    <Card title="Mallory" sub="Attacker in the middle" accent="border-red-500/40"
      icon={<div className="grid size-11 place-items-center rounded-full bg-red-500/15 text-red-400"><Skull className="size-6" /></div>}>
      {M.actions.length > 0 && (
        <div className="space-y-1.5">
          {M.actions.map((t, i) => (
            <motion.div key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-red-200">
              <Zap className="mt-0.5 size-4 shrink-0" /><span className="line-clamp-2">{t}</span>
            </motion.div>
          ))}
        </div>
      )}
      <MsgList label="Read in plaintext" items={M.read} empty="Nothing readable" tone="text-amber-200" />
      {M.mod.length > 0 && <MsgList label="Altered and forwarded" items={M.mod} empty="" tone="text-red-200" />}
      <div className="flex items-center gap-2 text-emerald-300/90"><Lock className="size-4" />{M.cipher} ciphertext frame{M.cipher === 1 ? "" : "s"} seen, unreadable</div>
      {live.blocked && <div className="rounded-lg bg-amber-400 px-3 py-2 font-bold text-black">Mallory was detected. Attack foiled.</div>}
    </Card>
  );
}

function FingerprintBar({ a, b }: { a: string; b: string }) {
  if (!a && !b) return null;
  const both = a && b;
  const same = both && a === b;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className={cn("flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-5 py-3 font-mono text-lg",
        !both ? "border-white/10 bg-white/[0.03]" : same ? "border-emerald-400/50 bg-emerald-400/10" : "border-red-500/60 bg-red-500/10")}>
      <span className="flex items-center gap-2 font-sans text-sm uppercase tracking-widest text-slate-400"><Fingerprint className="size-5" />Session fingerprints</span>
      <span><span className="text-sky-300">Alice</span> {a || "…"}</span>
      <span className={cn("rounded px-3 py-0.5 font-sans font-bold", !both ? "text-slate-500" : same ? "bg-emerald-400 text-black" : "animate-pulse bg-red-600 text-white")}>
        {!both ? "waiting" : same ? "MATCH" : "DIFFERENT: MITM"}
      </span>
      <span><span className="text-emerald-300">Bob</span> {b || "…"}</span>
    </motion.div>
  );
}

// ---------- timeline + wire ----------
const ACTOR_CLS: Record<string, string> = { ALICE: "text-sky-300", BOB: "text-emerald-300", MALLORY: "text-red-400", SETUP: "text-slate-500", RESULT: "text-fuchsia-300" };

function level(e: Ev): LogLevel {
  if (e.kind === "alert") return "error";
  if (e.kind === "attack" || e.flavor === "mod" || e.flavor === "leak") return "warn";
  if (e.kind === "ok" || e.kind === "failed") return "success";
  if (e.actor === "SETUP") return "debug";
  return "info";
}

function Timeline({ shown, total }: { shown: Ev[]; total: number }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xl font-bold"><Terminal className="size-5 text-sky-400" />Event timeline</div>
        <span className="font-mono text-sm text-slate-500">{shown.length}/{total || "—"}</span>
      </div>
      <LogViewer className="h-[420px]">
        {shown.length === 0 ? <div className="p-6 text-center text-slate-600">Events stream here while the scenario runs.</div> :
          shown.map((e) => (
            <LogLine key={e.i} level={level(e)} time={`+${e.ms.toFixed(1)}ms`}
              source={<span className={cn("inline-block w-20 font-semibold", ACTOR_CLS[e.actor])}>{e.actor}</span>}
              className={e.kind === "alert" ? "bg-red-500/10" : e.kind === "attack" ? "bg-red-500/5" : ""}>
              <Hi text={e.text} />
            </LogLine>
          ))}
      </LogViewer>
    </section>
  );
}

function Wire({ wire, reveal }: { wire: string; reveal: boolean }) {
  const frames = (wire.match(/^## /gm) ?? []).length;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xl font-bold"><Eye className="size-5 text-red-400" />Raw wire capture</div>
        <span className="font-mono text-sm text-slate-500">{reveal ? `${frames} frames` : "pending"}</span>
      </div>
      <pre className="h-[420px] overflow-auto rounded-lg border border-white/10 bg-black/50 p-3 font-mono text-[13px] leading-snug text-emerald-200/90">
        {reveal ? wire.split("\n").map((l, i) => (
          <div key={i} className={l.startsWith("## ") ? "mt-2 font-bold text-sky-300" : l.startsWith("#") ? "text-slate-500" : ""}><Hi text={l} /></div>
        )) : <span className="text-slate-600">Bytes Mallory captured on the TCP link appear when the run finishes.</span>}
      </pre>
    </section>
  );
}
