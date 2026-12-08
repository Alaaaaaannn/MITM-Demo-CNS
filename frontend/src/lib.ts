// Turns the backend's log lines into replayable events and running state.

export type Actor = "SETUP" | "ALICE" | "BOB" | "MALLORY" | "RESULT";
export type Kind = "info" | "packet" | "attack" | "alert" | "ok" | "failed";
export type Flavor = "leak" | "mod" | "cipher" | "error" | "ctrl";

export interface Ev {
  i: number;
  ms: number;
  actor: Actor;
  text: string;
  phase: number;
  kind: Kind;
  dir?: "AB" | "BA";
  payload?: string;
  flavor?: Flavor;
}

export interface Scenario {
  number: number;
  title: string;
  mode: string;
  attack: string;
  goal: string;
  expected: string;
}

export interface Outcome {
  bob_received: string[];
  alice_received: string[];
  alice_alert: string;
  bob_alert: string;
  mallory_read: string[];
  mallory_modified: number;
  alice_fp: string;
  bob_fp: string;
  handshake_ms: number;
}

export interface RunResult {
  number: number;
  passed: boolean;
  outcome: Outcome;
  sent: string[];
  log: string[];
  wire: string;
}

export const PHASES = ["Setup", "Handshake", "Messages", "Teardown", "Verdict"];

const LINE = /\+\s*([\d.]+)ms \[(\w+)\s*\] (.*)$/;

function phaseOf(actor: Actor, text: string): number {
  if (actor === "SETUP") return 0;
  if (actor === "RESULT") return 4;
  if (/BYE|peer left|^done\.|connection ended/.test(text)) return 3;
  if (/sending:|received:|ciphertext|READ:|DECRYPTED:|MODIFIED|TAMPER|REPLAY/.test(text)) return 2;
  return 1;
}

function flavorOf(payload: string): Flavor {
  if (payload.startsWith("MODIFIED")) return "mod";
  if (/READ:|DECRYPTED:/.test(payload)) return "leak";
  if (payload.startsWith("ciphertext")) return "cipher";
  if (payload.startsWith("ERROR")) return "error";
  return "ctrl";
}

export function parse(log: string[]): Ev[] {
  let phase = 0;
  const out: Ev[] = [];
  log.forEach((line, i) => {
    const m = line.match(LINE);
    if (!m) return;
    const actor = m[2] as Actor;
    const text = m[3];
    phase = Math.max(phase, phaseOf(actor, text));
    const ev: Ev = { i, ms: +m[1], actor, text, phase, kind: "info" };
    const pk = text.match(/^\[(Alice->Bob|Bob->Alice)\] (.*)$/);
    if (pk) {
      ev.kind = "packet";
      ev.dir = pk[1] === "Alice->Bob" ? "AB" : "BA";
      ev.payload = pk[2];
      ev.flavor = flavorOf(pk[2]);
    } else if (/SECURITY ALERT/.test(text)) ev.kind = "alert";
    else if (actor === "MALLORY" && /ATTACK FAILED/.test(text)) ev.kind = "failed";
    else if (actor === "MALLORY" && /^(KEYSWAP|TAMPER|REPLAY|DOWNGRADE|MITM ESTABLISHED)/.test(text)) ev.kind = "attack";
    else if (/verified|established|verdict : PASS/.test(text)) ev.kind = "ok";
    out.push(ev);
  });
  return out;
}

const unquote = (t: string) => t.trim().replace(/^["']|["']$/g, "");

export interface Party { sent: string[]; recv: string[]; alert: string; fp: string }
export interface Live {
  alice: Party;
  bob: Party;
  mallory: { read: string[]; mod: string[]; actions: string[]; cipher: number; packets: number };
  compromised: boolean;
  blocked: boolean;
  secure: boolean;
}

export function derive(evs: Ev[]): Live {
  const party = (): Party => ({ sent: [], recv: [], alert: "", fp: "" });
  const s: Live = {
    alice: party(), bob: party(),
    mallory: { read: [], mod: [], actions: [], cipher: 0, packets: 0 },
    compromised: false, blocked: false, secure: false,
  };
  for (const e of evs) {
    if (e.actor === "ALICE" || e.actor === "BOB") {
      const p = e.actor === "ALICE" ? s.alice : s.bob;
      let m;
      if ((m = e.text.match(/^sending: (.*)$/))) p.sent.push(unquote(m[1]));
      else if ((m = e.text.match(/^received: (.*)$/))) p.recv.push(unquote(m[1]));
      else if ((m = e.text.match(/SECURITY ALERT: (.*)$/))) { p.alert = m[1]; s.blocked = true; }
      if ((m = e.text.match(/session fingerprint (\S+)/))) p.fp = m[1];
      if (/verified/.test(e.text)) s.secure = true;
    }
    if (e.kind === "packet" && e.payload) {
      s.mallory.packets++;
      let m;
      if ((m = e.payload.match(/(?:READ|DECRYPTED): (.*)$/))) { s.mallory.read.push(unquote(m[1])); s.compromised = true; }
      else if ((m = e.payload.match(/MODIFIED to: (.*)$/))) { s.mallory.mod.push(unquote(m[1])); s.compromised = true; }
      else if (e.flavor === "cipher") s.mallory.cipher++;
    }
    if (e.kind === "attack") {
      s.mallory.actions.push(e.text);
      if (/KEYSWAP|MITM/.test(e.text)) s.compromised = true;
    }
    if (e.kind === "failed") s.blocked = true;
  }
  if (s.blocked) s.compromised = false;
  return s;
}

// Final call for the banner, from the backend's outcome.
export function attackResult(o: Outcome): { ok: boolean; text: string } {
  if (o.mallory_modified > 0) return { ok: false, text: "Attack succeeded: Mallory changed a message and nobody noticed" };
  if (o.mallory_read.length > 0) return { ok: false, text: "Attack succeeded: Mallory read the plaintext" };
  if (o.alice_alert || o.bob_alert) return { ok: true, text: "Attack blocked: the protocol detected Mallory" };
  return { ok: true, text: "Attack defeated: Mallory saw only ciphertext" };
}
