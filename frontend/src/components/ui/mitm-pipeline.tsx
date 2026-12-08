// Network map after 21st "AI Agent Pipeline" (@monolythdev), rebuilt for Alice -> Mallory -> Bob.
import { motion } from "framer-motion";
import type { Ev, Live } from "../../lib";

export type Tone = "idle" | "good" | "bad" | "blocked";

const COLOR: Record<Tone, string> = { idle: "#5ec8e5", good: "#3ecf8e", bad: "#f2555a", blocked: "#f5b53d" };
const P1 = "M138,80 L228,80";
const P2 = "M352,80 L442,80";

function Dot({ path, delay, color, size }: { path: string; delay: number; color: string; size: number }) {
  return (
    <circle r={size} fill={color}>
      <animateMotion dur="1.1s" repeatCount="indefinite" begin={`${delay}s`} path={path} />
    </circle>
  );
}

function Box({ x, y, w, h, label, sub, stroke, fill = "#16181b", strong = false }: {
  x: number; y: number; w: number; h: number; label: string; sub: string; stroke: string; fill?: string; strong?: boolean;
}) {
  const cx = x + w / 2;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} fill={fill} stroke={stroke} strokeWidth={strong ? 1.5 : 1} />
      <text x={cx} y={y + h / 2 - 2} textAnchor="middle" fontSize="16" fontWeight="600" fill="#eef1f4">{label}</text>
      <text x={cx} y={y + h / 2 + 17} textAnchor="middle" fontSize="13" fill={strong ? stroke : "#a9b1bb"}>{sub}</text>
    </g>
  );
}

export function MitmPipeline({ tone, active, last, live, handshakeMs }: {
  tone: Tone; active: boolean; last?: Ev; live: Live; handshakeMs?: number;
}) {
  const c = COLOR[tone];
  const state = tone === "bad" ? (live.mallory.mod.length ? "Changing messages" : "Reading traffic")
    : tone === "blocked" ? "Caught" : tone === "good" ? "Ciphertext only" : active ? "Listening" : "Waiting";
  const stats = [
    ["Packets", live.mallory.packets],
    ["Ciphertext", live.mallory.cipher],
    ["Plaintext read", live.mallory.read.length],
    ["Modified", live.mallory.mod.length],
  ] as const;

  return (
    <section aria-label="Network path" className="overflow-hidden rounded-xl border border-white/8 bg-ink-900">
      <div className="flex items-center justify-between border-b border-white/6 px-4 py-2.5">
        <h2 className="font-semibold">Network path</h2>
        <span className="text-ink-300">{active ? "Traffic flowing" : "Idle"}</span>
      </div>

      <svg viewBox="0 0 580 160" className="block w-full" role="img" aria-label={`Alice to Mallory to Bob. Mallory: ${state}`}>
        <path d={P1} stroke={c} strokeOpacity={0.35} strokeWidth={2} strokeDasharray="4 6" />
        <path d={P2} stroke={c} strokeOpacity={0.35} strokeWidth={2} strokeDasharray="4 6" />
        {active && [0, 0.37, 0.74].map((d, i) => (
          <g key={i}>
            <Dot path={P1} delay={d} color={c} size={3.5 - i} />
            <Dot path={P2} delay={d + 0.2} color={c} size={3.5 - i} />
          </g>
        ))}
        <Box x={18} y={52} w={120} h={56} label="Alice" sub="Sender" stroke="rgba(255,255,255,.12)" />
        <Box x={228} y={40} w={124} h={80} label="Mallory" sub={state} stroke={c} fill="#0e0f11" strong />
        <Box x={442} y={52} w={120} h={56} label="Bob" sub="Receiver" stroke="rgba(255,255,255,.12)" />
      </svg>

      <div className="flex h-14 items-center gap-2 border-t border-white/6 px-4 font-mono text-[15px]">
        <span style={{ color: c }} aria-hidden>›</span>
        <motion.span key={last?.i ?? -1} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="truncate text-ink-300">
          {last ? `[${last.actor}] ${last.text}` : "Pick a scenario and press Run live"}
        </motion.span>
      </div>

      <dl className="flex flex-wrap gap-x-7 gap-y-2 border-t border-white/6 px-4 py-3">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-ink-400">{k}</dt>
            <dd className="font-mono text-xl tabular-nums">{v}</dd>
          </div>
        ))}
        <div className="ml-auto text-right">
          <dt className="text-sm text-ink-400">Handshake</dt>
          <dd className="font-mono text-xl tabular-nums">{handshakeMs ? `${handshakeMs.toFixed(0)} ms` : "–"}</dd>
        </div>
      </dl>
    </section>
  );
}
