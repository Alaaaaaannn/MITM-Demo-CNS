// Adapted from 21st.dev components:
//  - AnimatedBeam  https://21st.dev/@abushaidislam7/components/animated-beam-integration
//  - LogViewer     https://21st.dev/@mohammadshehadeh/components/log-viewer (MIT, Hirael)
import * as React from "react";
import { motion } from "framer-motion";

export const cn = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export interface AnimatedBeamProps {
  containerRef: React.RefObject<HTMLElement | null>;
  fromRef: React.RefObject<HTMLElement | null>;
  toRef: React.RefObject<HTMLElement | null>;
  curvature?: number;
  reverse?: boolean;
  pathColor?: string;
  pathWidth?: number;
  pathOpacity?: number;
  gradientStartColor?: string;
  gradientStopColor?: string;
  delay?: number;
  duration?: number;
}

export function AnimatedBeam({
  containerRef, fromRef, toRef, curvature = 0, reverse = false, duration = 2.5, delay = 0,
  pathColor = "#94a3b8", pathWidth = 3, pathOpacity = 0.15,
  gradientStartColor = "#3b82f6", gradientStopColor = "#8b5cf6",
}: AnimatedBeamProps) {
  const id = React.useId();
  const [d, setD] = React.useState("");
  const [dim, setDim] = React.useState({ width: 0, height: 0 });
  const [g, setG] = React.useState({ x1: "0", y1: "0", x2: "0", y2: "0" });

  const update = React.useCallback(() => {
    const c = containerRef.current, a = fromRef.current, b = toRef.current;
    if (!c || !a || !b) return;
    const cr = c.getBoundingClientRect(), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    setDim({ width: cr.width, height: cr.height });
    const sx = ra.left - cr.left + ra.width / 2, sy = ra.top - cr.top + ra.height / 2;
    const ex = rb.left - cr.left + rb.width / 2, ey = rb.top - cr.top + rb.height / 2;
    setD(`M ${sx},${sy} Q ${(sx + ex) / 2},${(sy + ey) / 2 - curvature} ${ex},${ey}`);
    setG({ x1: `${sx}px`, y1: `${sy}px`, x2: `${ex}px`, y2: `${ey}px` });
  }, [containerRef, fromRef, toRef, curvature]);

  React.useEffect(() => {
    update();
    const ro = new ResizeObserver(update);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [update, containerRef]);

  return (
    <svg fill="none" width={dim.width} height={dim.height}
      className="pointer-events-none absolute inset-0 z-0" viewBox={`0 0 ${dim.width} ${dim.height}`}>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" {...g}>
          <stop offset="0%" stopColor={gradientStartColor} stopOpacity="0" />
          <stop offset="25%" stopColor={gradientStartColor} stopOpacity="0.9" />
          <stop offset="60%" stopColor={gradientStopColor} stopOpacity="1" />
          <stop offset="100%" stopColor={gradientStopColor} stopOpacity="0" />
        </linearGradient>
        <filter id={`glow-${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <path d={d} stroke={pathColor} strokeWidth={pathWidth} strokeOpacity={pathOpacity} strokeLinecap="round" />
      {d && (
        <motion.path
          key={`${gradientStartColor}${duration}`}
          d={d} stroke={`url(#${id})`} strokeWidth={pathWidth * 1.8} strokeLinecap="round"
          strokeDasharray="45 155" filter={`url(#glow-${id})`}
          initial={{ strokeDashoffset: reverse ? 0 : 200 }}
          animate={{ strokeDashoffset: reverse ? 200 : 0 }}
          transition={{ duration, delay, ease: [0.45, 0.05, 0.55, 0.95], repeat: Infinity, repeatType: "loop" }}
        />
      )}
    </svg>
  );
}

export type LogLevel = "debug" | "info" | "warn" | "error" | "success";
const levelText: Record<LogLevel, string> = {
  debug: "text-ink-400", info: "text-ink-300", warn: "text-warn", error: "text-bad", success: "text-ok",
};
const levelLabel: Record<LogLevel, string> = { debug: "DBG", info: "INF", warn: "WRN", error: "ERR", success: "OK " };

export function LogViewer({ follow = true, className, children }: { follow?: boolean; className?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const pinned = React.useRef(true);
  const onScroll = () => {
    const el = ref.current;
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && follow && pinned.current) el.scrollTop = el.scrollHeight;
  });
  return (
    <div ref={ref} onScroll={onScroll}
      className={cn("overflow-auto rounded-lg border border-white/6 bg-ink-950 p-3 font-mono text-[16px] leading-relaxed", className)}>
      {children}
    </div>
  );
}

export function LogLine({ level = "info", time, source, className, children }:
  { level?: LogLevel; time?: React.ReactNode; source?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("flex gap-3 rounded px-1 py-0.5 break-words whitespace-pre-wrap", className)}>
      {time && <span className="w-10 shrink-0 text-right text-ink-400 tabular-nums">{time}</span>}
      <span className={cn("shrink-0 select-none", levelText[level])}>{levelLabel[level]}</span>
      {source && <span className="shrink-0">{source}</span>}
      <span className="min-w-0 text-ink-100">{children}</span>
    </motion.div>
  );
}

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

