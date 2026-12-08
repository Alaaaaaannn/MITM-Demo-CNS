import * as React from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Check, ChevronRight, Eye, Fingerprint, KeyRound, Lock, Pause, Play, RotateCcw, ShieldAlert, ShieldCheck,
  SkipForward, Skull, Terminal, User, X, Zap,
} from "lucide-react";
import { AnimatedBeam, LogLine, LogViewer, cn, type LogLevel } from "./twentyfirst";
import { PHASES, attackResult, derive, parse, type Ev, type Live, type RunResult, type Scenario } from "./lib";

const STEP_MS = 650;
const EASE = [0.22, 1, 0.36, 1] as const;
type Status = "idle" | "running" | "playing" | "paused" | "done" | "error";

// ---------- account highlighting ----------
// Real account: solid green. Mallory's account: red with a warning glyph, so it never relies on colour alone.
export function Hi({ text }: { text: string }) {
  return (
    <>
      {text.split(/(1234-5678|9999-0000)/).map((part, i) =>
        part === "1234-5678" ? (
          <mark key={i} className="whitespace-nowrap rounded-sm bg-ok px-1.5 font-semibold text-ink-950">{part}</mark>
        ) : part === "9999-0000" ? (
          <mark key={i} className="whitespace-nowrap rounded-sm bg-bad px-1.5 font-semibold text-white">⚠ {part}</mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

// Beam colours carry the link state; the stage also prints it as text.
const TONES = {
  idle: { a: "#8a96a8", b: "#5ec8e5", label: "Link idle", cls: "text-ink-300", icon: null },
  good: { a: "#3ecf8e", b: "#5ec8e5", label: "Link protected", cls: "text-ok", icon: <Lock className="size-4" /> },
  bad: { a: "#f2555a", b: "#f59e0b", label: "Link compromised", cls: "text-bad", icon: <Skull className="size-4" /> },
  blocked: { a: "#f59e0b", b: "#4b5563", label: "Attack blocked", cls: "text-warn", icon: <ShieldCheck className="size-4" /> },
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
    fetch("/api/scenarios").then((r) => r.json()).then(setList)
      .catch(() => setErr("Couldn't reach the backend. Start it with python -m securechat.web"));
  }, []);

  const busy = status === "running" || status === "playing" || status === "paused";

  const runLive = React.useCallback(async () => {
    setStatus("running"); setRes(null); setEvs([]); setCur(0); setErr("");
    try {
      const r = await fetch(`/api/run/${sel}`, { method: "POST" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: RunResult = await r.json();
      await new Promise((ok) => setTimeout(ok, 900)); // let the start-up stage show
      setRes(data); setEvs(parse(data.log)); setStatus("playing");
    } catch (e) {
      setErr(`Run failed: ${(e as Error).message}`); setStatus("error");
    }
  }, [sel]);

  const step = React.useCallback(() => {
    if (status !== "paused" && status !== "playing") return;
    setStatus("paused");
    setCur((c) => Math.min(c + 1, evs.length));
  }, [status, evs.length]);

  const togglePause = React.useCallback(() => {
    if (status === "playing") setStatus("paused");
    else if (status === "paused") setStatus(cur >= evs.length ? "done" : "playing");
  }, [status, cur, evs.length]);

  const pick = React.useCallback((n: number) => {
    if (busy) return;
    setSel(n); setStatus("idle"); setRes(null); setEvs([]); setCur(0);
  }, [busy]);

  // Playback
  React.useEffect(() => {
    if (status === "paused" && cur >= evs.length && evs.length) { setStatus("done"); return; }
    if (status !== "playing") return;
    if (cur >= evs.length) { setStatus("done"); return; }
    const prev = evs[cur - 1];
    const mult = prev?.kind === "packet" ? 1.7 : prev && prev.kind !== "info" ? 1.5 : 1;
    const t = setTimeout(() => setCur((c) => c + 1), (STEP_MS * mult) / speed);
    return () => clearTimeout(t);
  }, [status, cur, evs, speed]);

  // Presenter keys: 1-8 pick, Enter run, Space pause, Right arrow step.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select")) return;
      if (/^[1-8]$/.test(e.key)) pick(+e.key);
      else if (e.key === "Enter" && !busy && !(e.target instanceof HTMLButtonElement)) runLive();
      else if (e.key === " " && (status === "playing" || status === "paused")) { e.preventDefault(); togglePause(); }
      else if (e.key === "ArrowRight") step();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick, runLive, togglePause, step, busy, status]);

  const shown = evs.slice(0, cur);
  const live = derive(shown);
  const last = shown[shown.length - 1];
  const scenario = list.find((s) => s.number === sel);
  const tone = live.blocked ? "blocked" : live.compromised ? "bad"
    : live.secure || (last && /established/.test(last.text) && res && !res.outcome.mallory_read.length) ? "good" : "idle";

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-ink-950 text-ink-100">
        <div className="mx-auto max-w-[1680px] space-y-4 px-6 py-4">
          <Header />

          <Controls list={list} sel={sel} pick={pick} onRun={runLive} status={status} speed={speed} setSpeed={setSpeed}
            onPause={togglePause} onStep={step} onSkip={() => setCur(evs.length)} />

          {err && <div role="alert" className="rounded-lg border border-bad/50 bg-bad/10 px-4 py-3 text-lg text-red-200">{err}</div>}

          {scenario && <ScenarioInfo s={scenario} />}

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_520px] xl:items-start">
            <Stage status={status} evs={evs} cur={cur} last={last} live={live} tone={tone} speed={speed} res={res} />
            <Timeline shown={shown} total={evs.length} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <PartyPanel who="Alice" role="Sender" p={live.alice} first />
            <MalloryPanel live={live} />
            <PartyPanel who="Bob" role="Receiver" p={live.bob} />
          </div>

          <FingerprintBar a={live.alice.fp} b={live.bob.fp} />

          <Wire wire={res?.wire ?? ""} reveal={status === "done"} />
        </div>
      </div>
    </MotionConfig>
  );
}

// ---------- header ----------
function Header() {
  return (
    <header className="flex items-baseline justify-between gap-4">
      <h1 className="flex items-center gap-2.5 text-2xl font-semibold">
        <ShieldAlert className="size-6 text-ink-300" aria-hidden />SecureChat MITM lab
      </h1>
      <p className="text-ink-300">Keys: <Kbd>1</Kbd>–<Kbd>8</Kbd> pick · <Kbd>Enter</Kbd> run · <Kbd>Space</Kbd> pause · <Kbd>→</Kbd> step</p>
    </header>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-white/15 bg-ink-800 px-1.5 py-0.5 font-mono text-[15px] text-ink-100">{children}</kbd>;
}

// ---------- controls ----------
function Controls({ list, sel, pick, onRun, status, speed, setSpeed, onPause, onStep, onSkip }: {
  list: Scenario[]; sel: number; pick: (n: number) => void; onRun: () => void; status: Status;
  speed: number; setSpeed: (n: number) => void; onPause: () => void; onStep: () => void; onSkip: () => void;
}) {
  const busy = status === "running" || status === "playing" || status === "paused";
  const live = status === "playing" || status === "paused";
  return (
    <div className="flex flex-wrap items-stretch gap-3">
      <div className="grid flex-1 grid-cols-4 gap-2 xl:grid-cols-8" role="radiogroup" aria-label="Scenario">
        {list.map((s) => (
          <button key={s.number} role="radio" aria-label={`Scenario ${s.number}: ${s.title}`} aria-checked={s.number === sel} onClick={() => pick(s.number)} disabled={busy && s.number !== sel}
            className={cn("rounded-lg border px-3 py-2 text-left transition-colors",
              s.number === sel ? "border-accent bg-ink-800" : "border-white/8 bg-ink-900 hover:border-white/25",
              busy && s.number !== sel && "opacity-40")}>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-2xl font-semibold tabular-nums">{s.number}</span>
              <span className="font-mono text-sm text-ink-300">{s.mode}</span>
            </div>
            <div className={cn("font-mono", s.attack === "passive" ? "text-ink-300" : "text-red-300")}>{s.attack}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {live ? (
          <div className="flex flex-1 gap-2">
            <button onClick={onPause} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-ink-100 px-5 text-lg font-semibold text-ink-950 transition-colors hover:bg-white">
              {status === "paused" ? <Play className="size-5" /> : <Pause className="size-5" />}{status === "paused" ? "Resume" : "Pause"}
            </button>
            <button onClick={onStep} aria-label="Step one event" className="rounded-lg border border-white/15 px-3 transition-colors hover:bg-ink-800">
              <ChevronRight className="size-6" />
            </button>
          </div>
        ) : (
          <button onClick={onRun} disabled={status === "running"}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-ink-100 px-7 text-xl font-semibold text-ink-950 transition-colors hover:bg-white disabled:bg-ink-700 disabled:text-ink-300">
            {status === "done" ? <RotateCcw className="size-5" /> : <Play className="size-5" />}
            {status === "running" ? "Starting…" : status === "done" ? "Run again" : "Run live"}
          </button>
        )}
        <div className="flex gap-1" role="group" aria-label="Playback speed">
          {[0.5, 1, 2].map((s) => (
            <button key={s} onClick={() => setSpeed(s)} aria-pressed={speed === s}
              className={cn("flex-1 rounded-md border px-2 py-1 font-mono transition-colors", speed === s ? "border-accent text-ink-100" : "border-white/8 text-ink-300 hover:text-ink-100")}>{s}×</button>
          ))}
          <button onClick={onSkip} disabled={!live} aria-label="Skip to end"
            className="rounded-md border border-white/8 px-2 text-ink-300 transition-colors hover:text-ink-100 disabled:opacity-30"><SkipForward className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}

function ScenarioInfo({ s }: { s: Scenario }) {
  return (
    <motion.div key={s.number} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }}
      className="grid gap-4 rounded-xl border border-white/8 bg-ink-900 px-5 py-3 md:grid-cols-[2fr_1fr_1fr]">
      <div>
        <div className="font-mono text-ink-300">Scenario {s.number} · {s.mode} / {s.attack}</div>
        <div className="text-2xl font-semibold">{s.title}</div>
      </div>
      <div><div className="text-ink-300">Goal</div><div className="text-lg">{s.goal}</div></div>
      <div><div className="text-ink-300">Expected</div><div className="text-lg"><Hi text={s.expected} /></div></div>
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
  const moving = status === "running" || status === "playing";
  const dur = moving ? 1.4 : 3.2;
  const phase = last?.phase ?? (status === "running" ? 0 : -1);
  const pct = evs.length ? (cur / evs.length) * 100 : 0;
  const hot = (who: string) => last?.actor === who || (last?.kind === "packet" && who === "MALLORY");
  const showing = status === "playing" || status === "paused";

  return (
    <section aria-label="Attack visual" className="relative flex flex-col overflow-hidden rounded-xl border border-white/8 bg-ink-900">
      {/* phases + progress */}
      <div className="border-b border-white/8 px-5 pt-3 pb-3">
        <ol className="flex items-center gap-2">
          {PHASES.map((p, i) => {
            const doneStep = i < phase || (i === phase && status === "done");
            const current = i === phase && !doneStep;
            return (
              <React.Fragment key={p}>
                <li aria-current={current ? "step" : undefined}
                  className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors",
                    doneStep ? "text-ok" : current ? "bg-ink-800 text-ink-100 ring-1 ring-accent" : "text-ink-400")}>
                  {doneStep ? <Check className="size-4" /> : <span className="font-mono text-sm">{i + 1}</span>}{p}
                </li>
                {i < PHASES.length - 1 && <li aria-hidden className={cn("h-px flex-1", i < phase ? "bg-ok/50" : "bg-white/8")} />}
              </React.Fragment>
            );
          })}
        </ol>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/8">
          {status === "running" ? <div className="indeterminate h-full w-1/3 rounded-full bg-accent" /> : (
            <motion.div className="h-full origin-left rounded-full bg-accent" initial={false}
              animate={{ scaleX: (status === "done" ? 100 : pct) / 100 }} transition={{ duration: 0.4, ease: EASE }} />
          )}
        </div>
      </div>

      {/* actors */}
      <div ref={box} className="relative h-[320px] px-[7%]">
        <AnimatedBeam containerRef={box} fromRef={a} toRef={m} curvature={-40} duration={dur} gradientStartColor={T.a} gradientStopColor={T.b} />
        <AnimatedBeam containerRef={box} fromRef={m} toRef={b} curvature={-40} duration={dur} delay={dur / 2} gradientStartColor={T.a} gradientStopColor={T.b}
          pathOpacity={tone === "blocked" ? 0.04 : 0.12} />
        <AnimatedBeam containerRef={box} fromRef={b} toRef={m} curvature={-40} duration={dur * 1.3} reverse gradientStartColor={T.b} gradientStopColor={T.a} />
        <AnimatedBeam containerRef={box} fromRef={m} toRef={a} curvature={-40} duration={dur * 1.3} reverse delay={dur / 3} gradientStartColor={T.b} gradientStopColor={T.a} />

        <div className="relative z-10 flex h-full items-center justify-between">
          <Node refEl={a} name="Alice" sub="Sender" hot={hot("ALICE")} alert={!!live.alice.alert} icon={<User className="size-10" />} />
          <Node refEl={m} name="Mallory" sub="Attacker in the middle" hot={hot("MALLORY")} attack={last?.kind === "attack"} foiled={live.blocked}
            icon={<Skull className="size-11" />} radar />
          <Node refEl={b} name="Bob" sub="Receiver" hot={hot("BOB")} alert={!!live.bob.alert} icon={<User className="size-10" />} />
        </div>

        <AnimatePresence>
          {last?.kind === "packet" && showing && <Packet key={last.i} ev={last} box={box} a={a} m={m} b={b} speed={speed} />}
        </AnimatePresence>
        <AnimatePresence>
          {last && (last.kind === "attack" || last.kind === "alert" || last.kind === "failed") && showing && (
            <motion.div key={`burst${last.i}`} role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              className={cn("absolute bottom-3 left-1/2 z-20 flex max-w-[80%] -translate-x-1/2 items-start gap-2 rounded-lg border bg-ink-950 px-4 py-2 text-lg",
                last.kind === "attack" ? "border-bad text-red-100" : "border-warn text-amber-100")}>
              {last.kind === "attack" ? <Zap className="mt-1 size-5 shrink-0 text-bad" /> : <ShieldAlert className="mt-1 size-5 shrink-0 text-warn" />}
              <span><Hi text={last.text.length > 150 ? last.text.slice(0, 150) + "…" : last.text} /></span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* now line + counters */}
      <div className="grid items-center gap-4 border-t border-white/8 px-5 py-3 md:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 items-center gap-3 font-mono text-lg" aria-live="polite">
          {status === "paused" && <span className="shrink-0 rounded bg-ink-700 px-2 text-sm text-ink-100">Paused</span>}
          {/* No exit animation: a stalled exit (throttled tab) must never blank this line. */}
            <motion.div key={last?.i ?? status} initial={{ opacity: 0.4, y: 3 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: EASE }} className="min-w-0 truncate">
              {status === "running" ? "Starting Bob's server, Mallory's proxy and Alice's client on localhost"
                : last ? <><span className="text-ink-300">{last.actor.toLowerCase()}</span> <Hi text={last.text} /></>
                  : "Pick a scenario and press Run live"}
            </motion.div>
          {moving && <span className="caret shrink-0" aria-hidden>▍</span>}
        </div>
        <div className="flex items-center gap-5 font-mono">
          <Stat label="t" value={last ? `${last.ms.toFixed(1)} ms` : "–"} />
          <Stat label="frames" value={live.mallory.packets} />
          <Stat label="leaked" value={live.mallory.read.length} bad={live.mallory.read.length > 0} />
          <Stat label="altered" value={live.mallory.mod.length} bad={live.mallory.mod.length > 0} />
          <span className={cn("flex items-center gap-1.5 font-sans font-semibold", T.cls)}>{T.icon}{T.label}</span>
        </div>
      </div>

      <AnimatePresence>{status === "done" && res && <Verdict res={res} />}</AnimatePresence>
    </section>
  );
}

function Stat({ label, value, bad }: { label: string; value: React.ReactNode; bad?: boolean }) {
  return (
    <div className="text-center">
      <div className={cn("text-lg font-semibold tabular-nums", bad ? "text-bad" : "text-ink-100")}>{value}</div>
      <div className="text-sm text-ink-300">{label}</div>
    </div>
  );
}

function Node({ refEl, name, sub, icon, hot, alert, attack, foiled, radar }: {
  refEl: React.RefObject<HTMLDivElement | null>; name: string; sub: string; icon: React.ReactNode;
  hot?: boolean; alert?: boolean; attack?: boolean; foiled?: boolean; radar?: boolean;
}) {
  return (
    <div className="flex w-44 flex-col items-center gap-3">
      <div className="relative">
        {/* Mallory's ring turns while she listens on the link; it stops once she is caught. */}
        {radar && <div className={cn("absolute -inset-5 rounded-full border-2 border-dashed", foiled ? "border-white/10" : "radar border-bad/40")} />}
        <motion.div ref={refEl} animate={{ scale: hot ? 1.06 : 1 }} transition={{ duration: 0.2, ease: EASE }}
          className={cn("relative grid size-28 place-items-center rounded-full border-2 bg-ink-950 text-ink-100 transition-colors",
            attack ? "border-bad bg-red-950 text-red-200" : hot ? "border-ink-100" : "border-white/20")}>
          {icon}
        </motion.div>
        {alert && (
          <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
            className="absolute -right-4 -top-3 flex items-center gap-1 rounded-md bg-warn px-2 py-0.5 text-sm font-semibold text-ink-950">
            <ShieldCheck className="size-4" />Alert
          </motion.div>
        )}
        {foiled && radar && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="absolute -right-4 -top-3 flex items-center gap-1 rounded-md bg-ink-700 px-2 py-0.5 text-sm font-semibold text-warn">
            <X className="size-4" />Caught
          </motion.div>
        )}
      </div>
      <div className="text-center">
        <div className="text-2xl font-semibold">{name}</div>
        <div className="text-ink-300">{sub}</div>
      </div>
    </div>
  );
}

// Packets are drawn as frame chips: what kind of frame, which way, how big. Same frames as the wire capture.
const FLAVOR = {
  leak: { cls: "border-warn", tagCls: "text-warn", icon: <Eye className="size-4" />, tag: "Read by Mallory" },
  mod: { cls: "border-bad", tagCls: "text-bad", icon: <Zap className="size-4" />, tag: "Altered" },
  cipher: { cls: "border-ok", tagCls: "text-ok", icon: <Lock className="size-4" />, tag: "Encrypted" },
  error: { cls: "border-bad", tagCls: "text-bad", icon: <ShieldAlert className="size-4" />, tag: "Abort" },
  ctrl: { cls: "border-white/30", tagCls: "text-ink-300", icon: <KeyRound className="size-4" />, tag: "Handshake" },
};

function frameMeta(payload: string) {
  const seq = payload.match(/seq=(\d+)/)?.[1];
  const bytes = payload.match(/\((\d+) B\)/)?.[1];
  const type = payload.startsWith("ciphertext") ? "DATA" : payload.match(/^([A-Z_]+)/)?.[1] ?? "DATA";
  return [type, seq && `seq ${seq}`, bytes && `${bytes} B`].filter(Boolean).join(" · ");
}

function Packet({ ev, box, a, m, b, speed }: {
  ev: Ev; box: React.RefObject<HTMLDivElement | null>; a: React.RefObject<HTMLDivElement | null>;
  m: React.RefObject<HTMLDivElement | null>; b: React.RefObject<HTMLDivElement | null>; speed: number;
}) {
  if (!box.current || !a.current || !m.current || !b.current) return null;
  const c = box.current.getBoundingClientRect();
  const cx = (r: React.RefObject<HTMLDivElement | null>) => { const e = r.current!.getBoundingClientRect(); return e.left - c.left + e.width / 2; };
  const [from, to] = ev.dir === "AB" ? [a, b] : [b, a];
  const f = FLAVOR[ev.flavor ?? "ctrl"];
  const payload = ev.payload ?? "";
  const label = payload.replace(/^(PLAINTEXT READ|DECRYPTED|MODIFIED to): /, "");
  const dur = (STEP_MS * 1.6) / 1000 / speed;
  return (
    <motion.div className="absolute left-0 top-[12%] z-20"
      initial={{ x: cx(from), opacity: 0 }}
      animate={{ x: [cx(from), cx(m), cx(m), cx(to)], opacity: [0, 1, 1, 1] }}
      exit={{ opacity: 0 }}
      transition={{ duration: dur, times: [0, 0.35, 0.65, 1], ease: "easeInOut" }}>
      <div className={cn("-translate-x-1/2 rounded-md border-2 bg-ink-950 px-3 py-1.5 font-mono", f.cls)} style={{ width: "max-content", maxWidth: 400 }}>
        <div className={cn("flex items-center gap-1.5 text-sm", f.tagCls)}>
          {f.icon}{f.tag} · {ev.dir === "AB" ? "Alice → Bob" : "Bob → Alice"}
        </div>
        <div className="text-sm text-ink-300">{frameMeta(payload)}</div>
        {(ev.flavor === "leak" || ev.flavor === "mod") && <div className="truncate text-ink-100"><Hi text={label.length > 52 ? label.slice(0, 52) + "…" : label} /></div>}
      </div>
    </motion.div>
  );
}

function Verdict({ res }: { res: RunResult }) {
  const ar = attackResult(res.outcome);
  return (
    <motion.div role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}
      className={cn("flex flex-wrap items-center gap-6 border-t-2 px-5 py-4", res.passed ? "border-ok bg-ok/8" : "border-bad bg-bad/10")}>
      <div className={cn("flex items-center gap-2 rounded-lg px-6 py-2 text-5xl font-semibold", res.passed ? "bg-ok text-ink-950" : "bg-bad text-white")}>
        {res.passed ? <Check className="size-10" /> : <X className="size-10" />}{res.passed ? "PASS" : "FAIL"}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-lg text-ink-300">{res.passed ? "Behaved as expected" : "Did not behave as expected"}</div>
        <div className={cn("flex items-center gap-2 text-2xl font-semibold", ar.ok ? "text-ok" : "text-bad")}>
          {ar.ok ? <ShieldCheck className="size-7" /> : <Skull className="size-7" />}{ar.text}
        </div>
      </div>
      <div className="font-mono text-ink-300">handshake {res.outcome.handshake_ms.toFixed(1)} ms</div>
    </motion.div>
  );
}

// ---------- panels ----------
function Card({ title, sub, icon, accent, children }: { title: string; sub: string; icon: React.ReactNode; accent?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cn("rounded-xl border bg-ink-900 p-5", accent ?? "border-white/8")}>
      <div className="mb-4 flex items-baseline gap-2.5">
        <span className="self-center text-ink-300">{icon}</span>
        <span className="text-xl font-semibold">{title}</span><span className="text-ink-300">{sub}</span>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function MsgList({ label, items, empty, tone = "text-ink-100" }: { label: string; items: string[]; empty: string; tone?: string }) {
  return (
    <div>
      <div className="mb-1.5 text-ink-300">{label} <span className="font-mono tabular-nums">({items.length})</span></div>
      {items.length === 0 ? <div className="text-ink-400">{empty}</div> : (
        <ul className="space-y-1.5">
          <AnimatePresence initial={false}>
            {items.map((t, i) => (
              <motion.li key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }}
                className={cn("rounded-md border border-white/6 bg-ink-950 px-3 py-1.5 text-lg leading-snug", tone)}><Hi text={t} /></motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function AlertBox({ text }: { text: string }) {
  return (
    <motion.div role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className="flex gap-2 rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-lg text-amber-100">
      <ShieldAlert className="mt-1 size-5 shrink-0 text-warn" /><span><span className="font-semibold">Security alert:</span> {text}</span>
    </motion.div>
  );
}

function PartyPanel({ who, role, p, first }: { who: string; role: string; p: Live["alice"]; first?: boolean }) {
  return (
    <Card title={who} sub={role} icon={<User className="size-5" />}>
      {p.alert && <AlertBox text={p.alert} />}
      {first ? <MsgList label="Sent" items={p.sent} empty="Nothing sent yet" /> : <MsgList label="Received" items={p.recv} empty="Nothing received yet" />}
      {first && <MsgList label="Replies received" items={p.recv} empty="No replies yet" tone="text-ink-300" />}
      <div className="flex items-center gap-2 font-mono text-ink-300"><Fingerprint className="size-4" />{p.fp || "No session key yet"}</div>
    </Card>
  );
}

function MalloryPanel({ live }: { live: Live }) {
  const M = live.mallory;
  return (
    <Card title="Mallory" sub="Attacker in the middle" icon={<Skull className="size-5" />} accent="border-bad/30">
      {M.actions.map((t, i) => (
        <motion.div key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="flex gap-2 rounded-md border border-bad/40 bg-bad/10 px-3 py-1.5 text-lg text-red-100">
          <Zap className="mt-1 size-4 shrink-0 text-bad" /><span className="line-clamp-2">{t}</span>
        </motion.div>
      ))}
      <MsgList label="Read in plaintext" items={M.read} empty="Nothing readable" tone="text-amber-100" />
      {M.mod.length > 0 && <MsgList label="Altered and forwarded" items={M.mod} empty="" tone="text-red-100" />}
      <div className="flex items-center gap-2 text-ink-300"><Lock className="size-4" />{M.cipher} encrypted frame{M.cipher === 1 ? "" : "s"} seen, unreadable</div>
      {live.blocked && <div className="flex items-center gap-2 rounded-lg bg-warn px-3 py-2 font-semibold text-ink-950"><X className="size-5" />Mallory was detected. Attack foiled</div>}
    </Card>
  );
}

function FingerprintBar({ a, b }: { a: string; b: string }) {
  if (!a && !b) return null;
  const both = a && b;
  const same = both && a === b;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-3 font-mono text-lg",
        !both ? "border-white/8 bg-ink-900" : same ? "border-ok/50 bg-ok/8" : "border-bad/60 bg-bad/10")}>
      <span className="flex items-center gap-2 font-sans text-ink-300"><Fingerprint className="size-5" />Session fingerprints</span>
      <span><span className="text-ink-300">Alice</span> {a || "…"}</span>
      <span className={cn("flex items-center gap-1.5 rounded px-3 py-0.5 font-sans font-semibold", !both ? "text-ink-300" : same ? "bg-ok text-ink-950" : "bg-bad text-white")}>
        {!both ? "Waiting" : same ? <><Check className="size-5" />Match</> : <><X className="size-5" />Different: MITM</>}
      </span>
      <span><span className="text-ink-300">Bob</span> {b || "…"}</span>
    </motion.div>
  );
}

// ---------- timeline + wire ----------
const ACTOR_CLS: Record<string, string> = { ALICE: "text-ink-100", BOB: "text-ink-100", MALLORY: "text-red-300", SETUP: "text-ink-400", RESULT: "text-ink-300" };

function level(e: Ev): LogLevel {
  if (e.kind === "alert") return "error";
  if (e.kind === "attack" || e.flavor === "mod" || e.flavor === "leak") return "warn";
  if (e.kind === "ok" || e.kind === "failed") return "success";
  if (e.actor === "SETUP") return "debug";
  return "info";
}

function Timeline({ shown, total }: { shown: Ev[]; total: number }) {
  return (
    <section aria-label="Event timeline" className="flex h-[560px] flex-col rounded-xl border border-white/8 bg-ink-900 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xl font-semibold"><Terminal className="size-5 text-ink-300" />Event timeline</div>
        <span className="font-mono text-ink-300 tabular-nums">{shown.length}/{total || "–"}</span>
      </div>
      <LogViewer className="min-h-0 flex-1 text-[15px]">
        {shown.length === 0 ? <div className="p-6 text-center text-ink-400">Events appear here while the scenario runs</div> :
          shown.map((e) => (
            <LogLine key={e.i} level={level(e)} time={`+${e.ms.toFixed(0)}`}
              source={<span className={cn("inline-block w-[4.5rem] lowercase", ACTOR_CLS[e.actor])}>{e.actor}</span>}
              className={e.kind === "alert" || e.kind === "attack" ? "bg-bad/10" : ""}>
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
    <section aria-label="Raw wire capture" className="rounded-xl border border-white/8 bg-ink-900 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xl font-semibold"><Eye className="size-5 text-ink-300" />Raw wire capture</div>
        <span className="font-mono text-ink-300">{reveal ? `${frames} frames` : "After the run"}</span>
      </div>
      <pre className="max-h-[480px] overflow-auto rounded-lg border border-white/6 bg-ink-950 p-3 font-mono text-[15px] leading-snug text-ink-100">
        {reveal ? wire.split("\n").map((l, i) => (
          <div key={i} className={l.startsWith("## ") ? "mt-3 font-semibold text-accent" : l.startsWith("#") ? "text-ink-300" : ""}><Hi text={l} /></div>
        )) : <span className="text-ink-400">Bytes Mallory captured on the TCP link appear when the run finishes</span>}
      </pre>
    </section>
  );
}
