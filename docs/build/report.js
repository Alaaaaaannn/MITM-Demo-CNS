// Builds docs/CNS_Project_Report.docx.  Usage: node report.js [toc.json]
const fs = require("fs");
const path = require("path");
const { d, data, f, makeKit, numberingConfig, excerpt, ROOT } = require("./common");
const REFS = require("./references");

const PAGE_W = 12240, PAGE_H = 15840; // US Letter, as in the DL report template
const M = { top: 1440, bottom: 1440, left: 1080, right: 1080 };
const CW = PAGE_W - M.left - M.right;
const FONT = "Times New Roman";

const D = data();
const B = D.bench;
const ke = B.key_establishment, sg = B.signatures, hs = B.handshake, av = B.avalanche, ov = B.overhead;
const aead = (c, s) => B.aead.find((r) => r.cipher === c && r.size === s);
const passed = D.scen.filter((s) => s.passed).length;
const tocPages = fs.existsSync(process.argv[2] || "") ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : {};

// Tables follow the DL report: black single borders, bold centred header on D9D9D9 grey.
const K = makeKit({ bodySize: 24, font: FONT, contentWidth: CW, codeSize: 16, captionSize: 21, tableSize: 22,
  headerFill: "D9D9D9", borderColor: "000000", centerHeader: true });
const { p, bullet, numbered, figure, table, code } = K;
const headings = [];
const H = (level, text, o) => { headings.push({ level, text }); return K.h(level, text, o); };
const pb = () => new d.Paragraph({ children: [new d.PageBreak()] });
const center = (text, size, o = {}) => new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: o.after ?? 120, before: o.before ?? 0 },
  children: [new d.TextRun({ text, size, bold: o.bold, italics: o.italics, color: o.color, allCaps: o.caps })] });

// ------------------------------------------------------------------ front matter (format of the DL report)
const TITLE = "SecureChat: Design, Implementation and Attack Analysis of an Authenticated End-to-End Encrypted Messaging Protocol";
const COURSE = "Cryptography and Network Security";
const CODE = "[Course Code]";
const MEMBERS = [1, 2, 3, 4].map((i) => ({ name: `[Member ${i} Name]`, usn: `[USN ${i}]` }));
const FACULTY = "[Faculty Name]", DESIGNATION = "[Designation]";

const line = (text, o = {}) => new d.Paragraph({
  alignment: o.align ?? d.AlignmentType.CENTER, spacing: { after: o.after ?? 80, before: o.before ?? 0 },
  pageBreakBefore: o.pageBreakBefore,
  children: (Array.isArray(text) ? text : [text]).map((t) => typeof t === "string"
    ? new d.TextRun({ text: t, size: o.size, bold: o.bold, underline: o.underline ? { type: d.UnderlineType.SINGLE } : undefined })
    : new d.TextRun({ size: o.size, ...t })),
});
const blank = (n = 1) => Array.from({ length: n }, () => new d.Paragraph({ children: [] }));

// A plain table in the DL style: black 4-pt borders, optional grey bold header.
const BLACK = { style: d.BorderStyle.SINGLE, size: 4, color: "000000" };
const NONE = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
function dlTable(widths, rows, o = {}) {
  const cellOf = (text, ci, ri) => {
    const head = o.header && ri === 0;
    const free = o.borderless && o.borderless.includes(ci);
    return new d.TableCell({
      width: { size: widths[ci], type: d.WidthType.DXA },
      borders: free ? { top: NONE, bottom: NONE, right: NONE, left: BLACK } : { top: BLACK, bottom: BLACK, left: BLACK, right: BLACK },
      shading: head && o.headerFill ? { fill: "D9D9D9", type: d.ShadingType.CLEAR, color: "auto" } : undefined,
      verticalAlign: d.VerticalAlign.CENTER,
      margins: { top: 40, bottom: 40, left: 100, right: 100 },
      children: [new d.Paragraph({
        alignment: (o.align && o.align[ci] === "c") || (head && o.centerHeader) ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
        children: [new d.TextRun({ text: String(text), bold: head })],
      })],
    });
  };
  return new d.Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: d.WidthType.DXA }, columnWidths: widths,
    alignment: o.center ? d.AlignmentType.CENTER : undefined,
    indent: o.indent ? { size: o.indent, type: d.WidthType.DXA } : undefined,
    rows: rows.map((r, ri) => new d.TableRow({ cantSplit: true, children: r.map((t, ci) => cellOf(t, ci, ri)) })),
  });
}

const logo = new d.Paragraph({ spacing: { after: 40 }, children: [new d.ImageRun({ type: "jpg",
  data: fs.readFileSync(path.join(__dirname, "assets", "college_logo.jpg")), transformation: { width: 260, height: 77 },
  altText: { title: "College logo", description: "Ramaiah Institute of Technology logo", name: "logo" } })] });

const cover = [
  logo,
  ...blank(1),
  line("Department of Artificial Intelligence and Data Science"),
  line("Ramaiah Institute of Technology", { bold: true, size: 28 }),
  line("(Autonomous Institute, Affiliated to VTU)", { size: 22 }),
  ...blank(2),
  line(TITLE, { bold: true, size: 32 }),
  line(`${COURSE.toUpperCase()} PROJECT REPORT – ${CODE}`, { bold: true, size: 26 }),
  ...blank(1),
  line("SUBMITTED BY", { bold: true, after: 200 }),
  dlTable([3571, 3571], [["Student Name", "Student USN"], ...MEMBERS.map((m) => [m.name, m.usn])],
    { header: true, headerFill: true, center: true, align: ["c", "c"] }),
  ...blank(1),
  line("As part of the Course"),
  line(`${COURSE} – ${CODE}`, { bold: true }),
  ...blank(1),
  line("SUPERVISED BY", { bold: true }),
  line(FACULTY, { bold: true }),
  ...blank(1),
  line("DEPARTMENT OF ARTIFICIAL INTELLIGENCE AND DATA SCIENCE", { bold: true }),
  line("RAMAIAH INSTITUTE OF TECHNOLOGY", { bold: true }),
  line("[Month Year] – [Month Year]"),
];

const certificate = [
  line("CERTIFICATE", { bold: true, size: 32, pageBreakBefore: true }),
  ...blank(2),
  line([
    { text: "This is to certify that " + MEMBERS.map((m) => `Name: ${m.name} (USN: ${m.usn})`).join(", ") + " have completed the “" },
    { text: TITLE, bold: true },
    { text: `” as part of ${COURSE} (${CODE}) Course.` },
  ], { align: d.AlignmentType.JUSTIFIED }),
  ...blank(1),
  line("Submitted by", { align: d.AlignmentType.LEFT }),
  dlTable([3372, 2415, 2900],
    MEMBERS.map((m, i) => [`Name: ${m.name}`, `USN: ${m.usn}`, i === 0 ? "Guided by," : i === 1 ? `(${FACULTY})` : ""]),
    { borderless: [2], align: ["l", "l", "c"] }),
];

const evaluation = [
  line("Evaluation Sheet", { bold: true, size: 32, underline: true, after: 240, pageBreakBefore: true }),
  dlTable([595, 1654, 2555, 1774, 1813, 969], [
    ["Sl. No.", "USN", "Name", "Demonstration of Project (10M)", "Presentation & Report (10M)", "Total (20)"],
    ...MEMBERS.map((m, i) => [`${i + 1}.`, m.usn, m.name, "", "", ""]),
  ], { header: true, headerFill: true, centerHeader: true, center: true, align: ["c", "l", "l", "c", "c", "c"] }),
  ...blank(2),
  line("Evaluated By", { bold: true, align: d.AlignmentType.LEFT, after: 160 }),
  line(`Name: ${FACULTY}`, { align: d.AlignmentType.LEFT, after: 0 }),
  line(`Designation: ${DESIGNATION}`, { align: d.AlignmentType.LEFT, after: 0 }),
  line("Signature: ___________________", { align: d.AlignmentType.LEFT, after: 0 }),
];

const abstract = [
  center("ABSTRACT", 30, { bold: true, before: 200, after: 300 }),
  p(`Diffie–Hellman key agreement lets two parties who have never met compute a shared secret over a public channel, but on its own it does not tell either party *who* is on the other end. An active attacker who can rewrite traffic can therefore run a separate key exchange with each victim and read or modify every message. This is the man-in-the-middle (MITM) attack. This project designs, implements and evaluates **SecureChat**, a two-party end-to-end encrypted messaging protocol written in Python, together with **Mallory**, a configurable attacker proxy that performs passive eavesdropping, Diffie–Hellman key substitution, ciphertext tampering, message replay and protocol downgrade.`, { line: 360 }),
  p(`SecureChat combines ephemeral X25519 key agreement (forward secrecy), Ed25519 signatures over a SHA-256 hash of the full handshake transcript (mutual authentication against pinned identity keys), HKDF-SHA256 key derivation of two independent directional keys, and AES-256-GCM authenticated encryption with sequence-number nonces (confidentiality, integrity and replay protection). The protocol runs in three modes (plaintext, unauthenticated DH, and authenticated DH) so the contribution of each security layer can be measured.`, { line: 360 }),
  p(`In ${D.scen.length} automated attack scenarios over real TCP sockets, plaintext mode leaked every message, unauthenticated DH defeated the passive eavesdropper but fell completely to the key-swap MITM (all ${D.scen.find((s) => s.scenario === 3).mallory_read.length} messages decrypted and a bank-account number silently rewritten), and authenticated DH detected and aborted every one of the five attacks. ${passed}/${D.scen.length} scenarios matched their expected outcome and all ${D.nTests} unit and integration tests passed. Benchmarks show that X25519 key agreement (${f(ke["X25519 ECDH"].median_ms)} ms) is about ${Math.round(ke["RSA-2048 transport"].median_ms / ke["X25519 ECDH"].median_ms)}× cheaper than RSA-2048 key transport and avoids RSA key generation altogether (${f(ke["RSA-2048 keygen"].median_ms, 1)} ms). The complete authenticated handshake takes a median ${f(hs.authdh.median_ms, 2)} ms over loopback TCP, and AES-256-GCM reaches ${Math.round(aead("AES-256-GCM", 1048576).MBps)} MB/s. An avalanche analysis confirms that a 1-bit key change flips ${f(av.key_flip_ciphertext_bits_changed_pct.mean, 2)}% of ciphertext bits, while a 1-bit plaintext change flips exactly one ciphertext bit. GCM's counter mode is malleable, so integrity depends entirely on the authentication tag.`, { line: 360 }),
  p("**Keywords:** Diffie–Hellman, man-in-the-middle attack, X25519, Ed25519, AES-GCM, HKDF, authenticated key exchange, end-to-end encryption, replay attack, downgrade attack.", { line: 360 }),
];

// ------------------------------------------------------------------ TOC (static, page numbers from a render pass)
// Chapter-level entries, as in the DL report. `find` is the text toc_pages.py searches for in the PDF.
function tocEntries() {
  const entries = [{ label: "Abstract", find: "ABSTRACT" }];
  for (const hd of headings.filter((h) => h.level === 1)) {
    if (hd.text.startsWith("Appendix B") || hd.text.startsWith("Appendix C")) continue; // folded into "Appendices"
    const label = hd.text.startsWith("Appendix A") ? "Appendices" : hd.text.replace(/^\d+\.\s*/, "");
    entries.push({ label, find: hd.text });
  }
  return entries;
}
function tocBlock() {
  const rows = tocEntries().map((e, i) => [`${i + 1}.`, e.label, tocPages[e.label] ?? "00-00"]);
  return [
    line("Table of Contents", { bold: true, size: 32, underline: true, after: 240, pageBreakBefore: true }),
    dlTable([1340, 4449, 1448], [["Sl. No.", "Table of Contents", "Page No"], ...rows],
      { header: true, indent: 1457, align: ["c", "l", "l"] }),
  ];
}

// ------------------------------------------------------------------ body
const body = [];
const add = (...xs) => xs.flat().forEach((x) => body.push(x));

// 1 -----------------------------------------------------------------
add(H(1, "1. Introduction"));
add(H(2, "1.1 Background"));
add(p("Almost every modern messaging and web protocol rests on one idea from 1976: two parties can agree on a secret key over a channel that everyone can read [1]. In Diffie–Hellman (DH) key agreement, each side publishes a public value, combines it with its own private value, and both arrive at the same shared secret. An eavesdropper who sees only the public values cannot compute that secret without solving the discrete-logarithm problem."));
add(p("The guarantee only holds against a *passive* eavesdropper. DH says nothing about the identity of the party one is talking to. An *active* attacker who can intercept and replace messages, such as a malicious Wi-Fi access point, a compromised router or an ARP-spoofing host on the same LAN, can run one DH exchange with each victim and relay traffic between them. Each victim then holds a key shared with the attacker, so the attacker can read and modify every message while both victims believe their conversation is private. This is the classic **man-in-the-middle (MITM)** attack, and preventing it is the main job of authentication in protocols such as TLS 1.3 [12], SSH, IPsec/IKE [3] and Signal [14]."));
add(H(2, "1.2 Problem Statement"));
add(p("Course material usually presents encryption, key exchange, digital signatures, message authentication and replay protection as separate topics. The aim of this project is to show, with working code and measurements, *why each mechanism is needed* and *what fails when it is missing*. Specifically:"));
add(bullet("Build a working end-to-end encrypted chat system from standard primitives."));
add(bullet("Build an attacker that can actually break the weaker variants of the protocol: eavesdropping, DH key substitution, tampering, replay and downgrade."));
add(bullet("Show experimentally that the full protocol detects every one of these attacks, and measure the performance cost of each security layer."));
add(H(2, "1.3 Objectives"));
add(numbered("Design a two-party authenticated key-exchange and messaging protocol (SecureChat) using X25519, Ed25519, HKDF-SHA256 and AES-256-GCM.", "numbers"));
add(numbered("Implement the protocol in Python with three security modes (plain, dh, authdh) for controlled comparison.", "numbers"));
add(numbered("Implement an attacker proxy (Mallory) supporting five attacks, and automate eight attack/defence scenarios with pass/fail verdicts.", "numbers"));
add(numbered("Benchmark the cryptographic primitives against classical alternatives (RSA, NIST P-256, ChaCha20-Poly1305) and measure end-to-end handshake latency.", "numbers"));
add(numbered("Collect reproducible evidence of implementation and execution: test results, timestamped logs, wire captures, graphs and an integrity manifest.", "numbers"));
add(H(2, "1.4 Scope"));
add(p("The system covers one-to-one, synchronous chat over TCP between two parties who have exchanged identity public keys in advance (key pinning, the same model as SSH `known_hosts`). Group messaging, offline message delivery, a public-key infrastructure and post-compromise security (Signal's Double Ratchet [15]) are outside the scope and are discussed as future work. All attacks are run on the team's own machines in a closed lab setting."));
add(H(2, "1.5 Organisation of the Report"));
add(p("Chapter 2 surveys related work. Chapter 3 covers the cryptographic background. Chapter 4 gives the threat model and protocol design, and Chapter 5 the implementation. Chapter 6 reports the attack scenarios, tests and benchmarks. Chapter 7 analyses the security properties and limitations, and Chapter 8 concludes. The appendices give reproduction steps, the evidence index and the division of work."));

// 2 -----------------------------------------------------------------
add(H(1, "2. Literature Survey", { pageBreakBefore: true }));
add(p("Diffie and Hellman [1] introduced public-key agreement and noted that it needs an authenticated channel for the public values. Dolev and Yao [17] formalised the network attacker who can read, drop, replay and inject any message, and this attacker model is still the standard for protocol analysis. Diffie, van Oorschot and Wiener [2] showed that authenticating DH needs more than signing one's own key, and proposed the Station-to-Station (STS) protocol, in which each party signs both exponentials. Krawczyk's SIGMA family [3] refined this with the \"sign-and-MAC\" design used in IKE and, in modified form, in TLS 1.3 [12], where the server signs a hash of the whole handshake transcript."));
add(p("Bernstein's Curve25519 [4] (standardised as X25519 in RFC 7748 [6]) gave a fast DH function whose design resists common implementation mistakes: every 32-byte string is a valid public key and the code runs in constant time. The companion signature scheme Ed25519 [5], [7] gives deterministic 64-byte signatures with 32-byte keys. HKDF [8], [9] is the standard way to turn a DH output into uniformly random keys. AES-GCM [10], [11] and ChaCha20-Poly1305 [22] are the two authenticated-encryption (AEAD) schemes allowed in TLS 1.3. Böck et al. [19] showed that reusing a GCM nonce under the same key enables practical forgeries, which is why nonce management is a central design concern."));
add(p("For messaging, the Signal protocol combines X3DH key agreement [14] with the Double Ratchet [15]. Cohn-Gordon et al. [16] analysed it formally, and Unger et al. [21] survey the wider design space for secure messaging. The Noise framework [13] systematises DH-based handshake patterns; SecureChat's handshake is closest to a signature-authenticated version of Noise's NN pattern. Adrian et al. [23] (Logjam) showed that protocol *downgrade* to weaker parameters is a real threat, which motivates binding the negotiated mode into the transcript."));
add(table(["Work", "Contribution", "Relevance to SecureChat"], [
  ["Diffie & Hellman 1976 [1]", "Public-key agreement", "Core key-exchange idea"],
  ["Dolev & Yao 1983 [17]", "Network attacker model", "Threat model for Mallory"],
  ["STS, Diffie et al. 1992 [2]", "Signed DH exchanges", "Signature-based authentication of ephemeral keys"],
  ["SIGMA, Krawczyk 2003 [3]", "Identity-protecting authenticated DH", "Transcript signing, role labels"],
  ["Curve25519 / RFC 7748 [4], [6]", "Fast, safe elliptic-curve DH", "X25519 ephemeral keys"],
  ["Ed25519 / RFC 8032 [5], [7]", "Fast deterministic signatures", "Identity keys, transcript signatures"],
  ["HKDF / RFC 5869 [8], [9]", "Extract-then-expand KDF", "Directional session keys"],
  ["NIST SP 800-38D [10]", "GCM authenticated encryption", "Message confidentiality + integrity"],
  ["TLS 1.3 / RFC 8446 [12]", "Transcript-hash authenticated handshake", "Overall handshake structure"],
  ["Signal X3DH & Double Ratchet [14]–[16]", "Asynchronous E2EE messaging", "Comparison; future work"],
  ["Logjam, Adrian et al. 2015 [23]", "Downgrade attacks on DH", "Mode binding / downgrade check"],
], [3.2, 3.2, 3.6], "Summary of related work"));

// 3 -----------------------------------------------------------------
add(H(1, "3. Cryptographic Background", { pageBreakBefore: true }));
add(H(2, "3.1 Diffie–Hellman and X25519"));
add(p("In elliptic-curve DH, Alice picks a random scalar *a* and publishes *A = a·G*; Bob picks *b* and publishes *B = b·G*, where *G* is a fixed base point. Both compute the shared point *a·B = b·A = ab·G*. (A textbook treatment is in [18].) Recovering *ab·G* from *A* and *B* is the elliptic-curve computational Diffie–Hellman problem, believed to need about 2^128 operations on Curve25519. X25519 [6] works on the Montgomery form of Curve25519 using only *x*-coordinates. Private keys are 32 random bytes with fixed bits ('clamping'), and public keys and shared secrets are 32 bytes. SecureChat uses a **fresh (ephemeral) X25519 key pair for every session** and throws it away afterwards, which gives **forward secrecy**: stealing a long-term identity key later does not reveal past session keys."));
add(H(2, "3.2 The Man-in-the-Middle Attack on DH"));
add(p("Unauthenticated DH lets Mallory, who controls the channel, swap both public values for her own. Alice computes *K1 = DH(a, M2)* and Bob computes *K2 = DH(b, M1)*. Mallory knows both, so she can decrypt every message from Alice with *K1*, read or change it, and re-encrypt it to Bob with *K2*. Neither victim notices, because each one's protocol run completes normally. Encryption alone does not help: the problem is that the keys are not tied to identities. Figure " + K.nextFig() + " illustrates the attack and how SecureChat stops it."));
add(figure("figures/diagram_mitm.png", "Key-substitution MITM against DH, and how signature verification against a pinned key defeats it.", 0.95));
add(H(2, "3.3 Digital Signatures and Ed25519"));
add(p("A digital signature scheme lets the holder of a private key *sk* produce a signature σ on a message *m* that anyone holding the public key *pk* can check. Without *sk* it is computationally infeasible to produce a valid σ for a new message (existential unforgeability). Ed25519 [5] is a Schnorr-type signature on the twisted Edwards form of Curve25519. It derives its per-signature nonce deterministically, so a bad random-number generator cannot leak the private key, as happened with ECDSA in the 2010 Sony PS3 break. If each party signs the DH public values, and the other side checks the signature against a public key it already trusts, Mallory can no longer substitute keys."));
add(H(2, "3.4 Key Derivation with HKDF"));
add(p("A raw DH output is a curve point, not a uniformly random bit string, so it should not be used directly as a cipher key. HKDF [8] first *extracts* a pseudorandom key PRK = HMAC-SHA256(salt, secret) and then *expands* it to as many bytes as needed: T(i) = HMAC(PRK, T(i−1) || info || i). SecureChat uses the handshake transcript hash as the salt, so the keys depend on everything both parties saw, and derives 64 bytes split into two independent 256-bit keys, one per direction."));
add(H(2, "3.5 Authenticated Encryption: AES-256-GCM"));
add(p("AES [11] is a 128-bit block cipher; SecureChat uses 256-bit keys. Galois/Counter Mode [10] encrypts in counter (CTR) mode, C = P ⊕ AES_K(nonce || counter), and computes a 128-bit authentication tag with the GHASH polynomial hash over the associated data (AAD) and the ciphertext. Decryption recomputes the tag and refuses to release any plaintext if it does not match. GCM's security requires that **a (key, nonce) pair is never reused**; nonce reuse leaks the XOR of the plaintexts and allows tag forgery [19]. CTR mode is also *malleable*: flipping a ciphertext bit flips the matching plaintext bit, so without the tag an attacker could make targeted changes. Section 6.4 measures both effects."));
add(H(2, "3.6 Replay and Downgrade Attacks"));
add(p("A **replay** attack re-sends a valid old message (for example, \"transfer Rs 5000\") so that it is processed twice. Its integrity check still passes because the message was genuine, so replay protection needs state: a sequence number or timestamp that the receiver checks. A **downgrade** attack changes the negotiation so that both parties settle for a weaker protocol (Logjam [23], FREAK, POODLE). The usual defence is to authenticate the negotiation itself, by including it in the signed transcript, and to refuse modes below a configured minimum."));

// 4 -----------------------------------------------------------------
add(H(1, "4. System Design", { pageBreakBefore: true }));
add(H(2, "4.1 Threat Model"));
add(p("We assume a Dolev–Yao network attacker [17] (Mallory) who can read, drop, delay, reorder, replay, modify and inject any bytes between Alice and Bob, and can open her own connections to either party. Mallory does **not** know Alice's or Bob's long-term Ed25519 private keys and cannot break the underlying primitives. Alice and Bob have exchanged identity public keys once over an authenticated channel (in person, QR code, or by reading the fingerprint aloud) and *pin* them. The endpoints themselves are trusted. Denial of service is out of scope, since an on-path attacker can always drop traffic."));
add(table(["Security goal", "Threat", "SecureChat mechanism"], [
  ["Confidentiality", "Eavesdropping", "AES-256-GCM with keys from ephemeral X25519"],
  ["Entity authentication", "Key-substitution MITM, impersonation", "Ed25519 signatures over the transcript, verified against pinned keys"],
  ["Message integrity", "Bit-flipping, injection", "128-bit GCM tag; AAD binds direction and sequence number"],
  ["Freshness / ordering", "Replay, reordering, deletion", "Strictly increasing per-direction sequence number"],
  ["Negotiation integrity", "Downgrade to weaker mode", "Mode in signed transcript; receiver enforces configured mode"],
  ["Forward secrecy", "Later theft of identity key", "Ephemeral X25519 keys discarded after handshake"],
  ["Key separation", "Reflection, nonce reuse across directions", "Independent HKDF keys per direction"],
], [2.4, 3.0, 4.6], "Security goals, threats and mechanisms"));
add(H(2, "4.2 Architecture"));
add(p("Figure " + K.nextFig() + " shows the layered architecture. Each endpoint runs the same code stack. The chat UI calls the session layer, which runs the handshake and numbers messages. The session layer uses the crypto core for all primitives and the wire layer for framing. Mallory sits on the network path as a TCP proxy: Alice connects to Mallory, believing it is Bob, and Mallory connects onward to Bob."));
add(figure("figures/diagram_architecture.png", "SecureChat architecture and the position of the attacker.", 0.95));
add(H(2, "4.3 Protocol Modes"));
add(table(["Mode", "Key agreement", "Authentication", "Encryption", "Purpose"], [
  ["plain", "none", "none", "none", "Baseline showing what an attacker sees"],
  ["dh", "ephemeral X25519", "none", "AES-256-GCM", "Shows encryption without authentication"],
  ["authdh", "ephemeral X25519", "Ed25519 over transcript, pinned keys", "AES-256-GCM", "The full secure protocol"],
], [1.1, 1.8, 2.6, 1.6, 2.9], "SecureChat protocol modes"));
add(H(2, "4.4 Handshake"));
add(p("Figure " + K.nextFig() + " shows the authenticated handshake. Alice sends HELLO with the mode, her name, a fresh X25519 public key *eph_A* and a 32-byte random nonce. Bob makes his own ephemeral key and nonce, computes the transcript hash TH over the protocol identifier, the mode and every HELLO/HELLO_ACK field (each length-prefixed, so fields cannot be ambiguously re-split), and returns HELLO_ACK with his signature over \"responder\" || TH. Alice checks this signature against Bob's **pinned** key, aborting with a security alert if it fails, and replies with FINISH carrying her own signature over \"initiator\" || TH. The role labels prevent a signature from one role being reflected back as the other. Both sides then compute the X25519 shared secret and derive keys with HKDF using TH as the salt."));
add(figure("figures/diagram_handshake.png", "The SecureChat authenticated handshake (authdh mode) and message phase.", 1.0));
add(H(2, "4.5 Key Schedule and Message Protection"));
add(code(`ss          = X25519(eph_self_private, eph_peer_public)                 (32 bytes)
TH          = SHA-256( len||"CNS-SecureChat-v1" || len||mode || len||name_A ||
                       len||eph_A || len||nonce_A || len||name_B || len||eph_B || len||nonce_B )
k_A2B||k_B2A = HKDF-SHA256(IKM = ss, salt = TH, info = "CNS-SecureChat-v1 session keys", L = 64)
nonce(seq)  = 0x00000000 || uint64_be(seq)                               (96 bits)
AAD(seq)    = "CNS-SecureChat-v1|" || direction || "|" || uint64_be(seq)
MSG         = { seq, AES-256-GCM-Encrypt(k_dir, nonce(seq), plaintext, AAD(seq)) }`));
add(p("Because each direction has its own key and the sequence number strictly increases, a (key, nonce) pair is never reused. The receiver accepts a message only if *seq* equals the last accepted value plus one. A lower value is reported as a **replay**, and a higher value as a **gap** (possible deletion). Binding the direction label into the AAD stops a message from being reflected back to its sender."));
add(H(2, "4.6 Wire Format"));
add(p(`Each frame is a 4-byte big-endian length followed by a UTF-8 JSON object with a \`type\` field (hello, hello_ack, finish, msg, bye, error). Binary values are base64-encoded. Frames larger than 64 KiB are rejected. JSON was chosen so that the wire captures in the evidence folder can be read by a human. Its cost is measured in Section 6.5: an encrypted 64-byte message occupies ${ov.find((r) => r.plaintext_bytes === 64).encrypted_frame} bytes on the wire, against ${ov.find((r) => r.plaintext_bytes === 64).plain_frame} bytes for the plaintext frame.`));

// 5 -----------------------------------------------------------------
add(H(1, "5. Implementation", { pageBreakBefore: true }));
add(H(2, "5.1 Environment"));
const ENV_TAB = K.nextTab();
add(table(["Item", "Value"], [
  ["Language", D.info.python || "Python 3"],
  ["Cryptography library", `pyca/cryptography ${D.info.pkgs.cryptography || ""} [20]`],
  ["Crypto backend", D.info.openssl || "OpenSSL"],
  ["Plotting / testing", `matplotlib ${D.info.pkgs.matplotlib || ""}, pytest ${D.info.pkgs.pytest || ""}`],
  ["Operating system", `${D.info.os || ""} (${D.info.kernel || ""})`],
  ["Processor", D.info.cpu || ""],
], [3, 7], "Implementation and test environment"));
add(p("All primitives come from the `cryptography` package, which wraps OpenSSL. We deliberately did **not** implement AES, X25519 or Ed25519 ourselves: hand-written implementations are easy to get subtly wrong (timing side channels, missing point validation), and the learning goal of this project is protocol design and attack analysis. Every protocol step above the primitives, including transcript hashing, key schedule, nonce construction, sequence checking, mode enforcement and every attack, is our own code."));
add(H(2, "5.2 Module Structure"));
const loc = (fn) => fs.readFileSync(path.join(ROOT, fn), "utf8").split("\n").length;
add(table(["Module", "Lines", "Responsibility"], [
  ["securechat/crypto_core.py", loc("securechat/crypto_core.py"), "Identity (Ed25519), EphemeralKey (X25519), transcript hash, HKDF, DirectionalCipher (AES-256-GCM)"],
  ["securechat/wire.py", loc("securechat/wire.py"), "Length-prefixed JSON framing, size limit, hexdump"],
  ["securechat/session.py", loc("securechat/session.py"), "Handshake (initiate/respond), send/recv, replay & downgrade checks"],
  ["securechat/attacker.py", loc("securechat/attacker.py"), "Mallory: passive, keyswap, tamper, replay, downgrade"],
  ["securechat/chat.py", loc("securechat/chat.py"), "Interactive two-terminal chat client"],
  ["securechat/keygen.py", loc("securechat/keygen.py"), "Generate and store identity keys (private key mode 600)"],
  ["securechat/scenarios.py", loc("securechat/scenarios.py"), "Eight automated attack/defence scenarios with verdicts"],
  ["benchmarks/run_benchmarks.py", loc("benchmarks/run_benchmarks.py"), "Experiments B1–B6 and graphs"],
  ["tests/ (3 files)", loc("tests/test_crypto_core.py") + loc("tests/test_session.py") + loc("tests/test_attacks.py"), `${D.nTests} pytest unit, protocol and end-to-end tests`],
  ["run_all.sh", loc("run_all.sh"), "One-command reproduction of all evidence"],
], [3.3, 0.9, 5.8], "Source modules", { alignCols: ["l", "r", "l"] }));
add(H(2, "5.3 Message Encryption"));
add(p("The `DirectionalCipher` class implements the nonce and AAD construction from Section 4.5:"));
add(code(excerpt("securechat/crypto_core.py", /^class DirectionalCipher/, /^\s*def decrypt/) + "\n    def decrypt(self, seq: int, ciphertext: bytes) -> bytes:\n        return self._aead.decrypt(self.nonce(seq), ciphertext, self._aad(seq))"));
add(H(2, "5.4 Signature Verification in the Handshake"));
add(p("The initiator's check of the responder's signature is the single step that defeats the MITM:"));
add(code(excerpt("securechat/session.py", /^\s+resp_eph = b64d/, /^\s+finish = \{"type": "finish"\}/)));
add(H(2, "5.5 Receiving Messages: Replay and Tamper Detection"));
add(code(excerpt("securechat/session.py", /^\s+seq = int\(frame\["seq"\]\)/, /^\s+self\._recv_seq = seq/) + "\n        self._recv_seq = seq"));
add(H(2, "5.6 The Attacker: Key-Swap MITM"));
add(p("Mallory's `keyswap` attack replaces both ephemeral keys, derives one session key set with each victim, and then bridges the two sessions, decrypting, logging, optionally rewriting the account number, and re-encrypting. In `authdh` mode she cannot produce Bob's signature over the altered transcript, so she signs it with her own key, which Alice rejects."));
add(code(excerpt("securechat/attacker.py", /^\s+m_eph_for_bob, m_eph_for_alice = /, /^\s+alice_i2r, alice_r2i = /)));
add(H(2, "5.7 Running the System"));
add(p("Two people can run a live chat in two terminals, or on two laptops on the same network, with Mallory optionally in between (full instructions in Appendix A):"));
add(code(`python -m securechat.keygen alice ; python -m securechat.keygen bob
python -m securechat.chat listen  --port 9000 --name bob   --mode authdh --key keys/bob.key   --peer keys/alice.pub
python -m securechat.attacker --listen 9001 --target 127.0.0.1:9000 --attack keyswap
python -m securechat.chat connect --port 9001 --name alice --mode authdh --key keys/alice.key --peer keys/bob.pub`));

// 6 -----------------------------------------------------------------
add(H(1, "6. Results and Analysis", { pageBreakBefore: true }));
add(H(2, "6.1 Functional Testing"));
const testsByFile = {};
for (const m of fs.readFileSync(path.join(ROOT, "evidence/tests/pytest_output.txt"), "utf8").matchAll(/tests\/(\w+)\.py::\S+ PASSED/g)) testsByFile[m[1]] = (testsByFile[m[1]] || 0) + 1;
add(p(`The test suite has ${D.nTests} automated tests (pytest). All ${D.nTests} passed and ${D.nFailed} failed in the recorded run (\`evidence/tests/pytest_output.txt\`, \`junit.xml\`).`));
add(table(["Test file", "Tests", "What is verified"], [
  ["test_crypto_core.py", testsByFile.test_crypto_core || 0, "X25519 agreement, low-order point rejection, Ed25519 sign/verify/reject, key save/load and file permissions, unambiguous transcript hash, distinct directional keys, GCM round-trip, tamper detection, sequence/direction binding, nonce uniqueness"],
  ["test_session.py", testsByFile.test_session || 0, "Handshake + bidirectional messaging in all 3 modes, matching session fingerprints, wrong pinned key, unknown initiator, mode mismatch, ciphertext contains no plaintext, replay and gap rejection"],
  ["test_attacks.py", testsByFile.test_attacks || 0, "All eight end-to-end attack scenarios over real TCP sockets"],
], [2.4, 0.8, 6.8], "Test suite summary", { alignCols: ["l", "r", "l"] }));
add(figure("figures/fig_tests.png", "Console output of the recorded pytest run (rendered from evidence/tests/pytest_output.txt)."));
add(H(2, "6.2 Attack and Defence Scenarios"));
add(p(`Each scenario starts Bob, Mallory and Alice as separate threads with real TCP sockets on localhost. Alice sends three scripted messages, including \"Please transfer Rs 5000 to account 1234-5678.\", and Bob acknowledges each one. Everything is logged with millisecond timestamps, Mallory hexdumps every frame she relays, and the observed outcome is checked automatically against the expected one. Table ${K.nextTab()} summarises the recorded run; ${passed} of ${D.scen.length} scenarios behaved exactly as expected.`));
add(table(["#", "Mode", "Attack", "Read", "Mod.", "Alert", "Observed outcome", "Verdict"],
  D.scen.map((s) => [s.scenario, s.mode, s.attack, s.mallory_read.length, s.mallory_modified,
    [s.bob_alert && "Bob", s.alice_alert && "Alice"].filter(Boolean).join(", ") || "none", s.expected, s.passed ? "PASS" : "FAIL"]),
  [0.35, 0.95, 1.3, 0.85, 0.85, 0.95, 3.45, 1.05], "Attack scenario results (Read = plaintext messages Mallory obtained; Mod. = messages altered)", { alignCols: ["r", "l", "l", "r", "r", "l", "l", "l"] }));
add(H(3, "Scenario 1: no encryption"));
add(p("With `plain` mode, Mallory reads all six messages (three each way), including the account number. This baseline shows why confidentiality is needed: on the wire (`scenario1_plain_passive_wire.txt`) the text `Please transfer Rs 5000 to account 1234-5678` appears byte for byte."));
add(figure("figures/fig_s1_plain.png", "Scenario 1: a passive eavesdropper reads every plaintext message."));
add(H(3, "Scenario 2: encryption stops the passive eavesdropper"));
add(p("In `dh` mode the same passive Mallory sees only base64 AES-GCM ciphertext and reads nothing."));
add(figure("figures/fig_s2_dh_passive.png", "Scenario 2: with X25519 + AES-256-GCM the eavesdropper sees only ciphertext."));
add(H(3, "Scenario 3: unauthenticated DH falls to the MITM"));
add(p("This is the central result. Against `dh` mode, Mallory swaps both ephemeral keys, ends up with a separate key with each victim, decrypts all six messages, and changes the account number to 9999-0000 before re-encrypting it for Bob. Neither Alice nor Bob gets any warning: every GCM tag verifies, because Mallory computed the tags with keys she legitimately shares with each of them. The only visible trace is that the two victims' session fingerprints differ, which they would notice only if they compared them out-of-band."));
add(figure("figures/fig_s3_mitm.png", "Scenario 3: Mallory decrypts the 'encrypted' conversation and rewrites the account number."));
add(H(3, "Scenario 4: authentication defeats the MITM"));
add(p("Against `authdh` mode the same attack fails at the first signature check. Mallory cannot sign the altered transcript with Bob's private key, and her own signature does not verify against Bob's pinned key. Alice aborts the handshake **before sending any message**, and Mallory reads nothing."));
add(figure("figures/fig_s4_mitm_blocked.png", "Scenario 4: Alice detects the forged signature and aborts the handshake."));
add(H(3, "Scenarios 5–7: tampering, replay and downgrade"));
add(p("In Scenario 5 Mallory flips one bit of Alice's first ciphertext. Bob's GCM tag check fails, he drops the message, sends an error and closes the session, so the modified message is never delivered. In Scenario 6 Mallory delivers Alice's first message twice. Bob accepts the first copy (seq 1), and when seq 1 arrives again it is rejected as a replay, so the transfer request is processed only once. In Scenario 7 Mallory rewrites the HELLO to ask for `plain` mode and strips the key. Bob, configured for `authdh`, refuses the mismatched mode before any message is sent."));
add(figure("figures/fig_s5_tamper.png", "Scenario 5: a single flipped ciphertext bit is detected by the AES-GCM tag."));
add(figure("figures/fig_s6_replay.png", "Scenario 6: the replayed message is rejected by the sequence-number check."));
add(figure("figures/fig_s7_downgrade.png", "Scenario 7: the downgrade attempt is refused."));
add(H(3, "Scenario 8: normal operation"));
add(p("With `authdh` and a passive Mallory, all three messages and replies are delivered, Mallory reads nothing, and Alice and Bob compute the **same** session fingerprint, unlike Scenario 3."));
add(figure("figures/fig_s8_normal.png", "Scenario 8: normal authenticated session; both sides show the same session fingerprint."));

add(H(2, "6.3 Performance of Cryptographic Primitives"));
add(p(`All timings are medians over many repetitions (n in each table), measured with \`time.perf_counter\` on the machine in Table ${ENV_TAB}. Python call overhead is included, so absolute numbers are higher than in C benchmarks, but the comparisons between algorithms are meaningful because every call goes through the same library and OpenSSL backend.`));
add(table(["Method (both parties)", "Median (ms)", "p95 (ms)", "n"],
  Object.entries(ke).map(([k, v]) => [k, f(v.median_ms, 4), f(v.p95_ms, 4), v.n]), [4.4, 2, 2, 1.2], "B1: key establishment cost", { alignCols: ["l", "r", "r", "r"] }));
add(figure("benchmarks/b1_key_establishment.png", "Key establishment cost (excluding RSA key generation).", 0.85));
add(p(`A complete X25519 exchange (two key generations and two DH computations) costs ${f(ke["X25519 ECDH"].median_ms)} ms, slightly cheaper than NIST P-256 ECDH (${f(ke["ECDH P-256"].median_ms)} ms) and about ${Math.round(ke["RSA-2048 transport"].median_ms / ke["X25519 ECDH"].median_ms)}× cheaper than RSA-2048 OAEP key transport (${f(ke["RSA-2048 transport"].median_ms)} ms), or ${Math.round(ke["RSA-3072 transport"].median_ms / ke["X25519 ECDH"].median_ms)}× cheaper than RSA-3072, which has comparable security to X25519. The bigger difference is forward secrecy. To get it with RSA, a fresh RSA key would have to be generated for every session, at ${f(ke["RSA-2048 keygen"].median_ms, 1)} ms (2048-bit) or ${f(ke["RSA-3072 keygen"].median_ms, 1)} ms (3072-bit) with high variance, which is why TLS 1.3 dropped RSA key transport altogether.`));
add(table(["Algorithm", "Sign (ms)", "Verify (ms)", "Public key (B)", "Signature (B)"],
  Object.entries(sg).map(([k, v]) => [k, f(v.sign.median_ms, 4), f(v.verify.median_ms, 4), v.pub_bytes, k.startsWith("ECDSA") ? "70–72 (DER)" : v.sig_bytes]),
  [2.6, 1.7, 1.7, 2, 2], "B2: digital signatures", { alignCols: ["l", "r", "r", "r", "r"] }));
add(figure("benchmarks/b2_signatures.png", "Signature generation and verification cost.", 0.85));
add(p(`Ed25519 signs in ${f(sg.Ed25519.sign.median_ms, 4)} ms, about ${Math.round(sg["RSA-2048 PSS"].sign.median_ms / sg.Ed25519.sign.median_ms)}× faster than RSA-2048, with a 32-byte public key and 64-byte signature compared with ${sg["RSA-2048 PSS"].pub_bytes} and ${sg["RSA-2048 PSS"].sig_bytes} bytes. RSA verification is faster (small public exponent 65537), but in SecureChat each party signs once and verifies once per handshake, so the total is what matters, and Ed25519 wins. Ed25519 was chosen over ECDSA P-256, which is about as fast, because its signatures are deterministic and need no per-signature random nonce.`));
add(figure("benchmarks/b3_aead_throughput.png", "AEAD throughput as a function of message size.", 0.85));
add(table(["Message size", "AES-256-GCM (MB/s)", "ChaCha20-Poly1305 (MB/s)"],
  [64, 1024, 16384, 1048576].map((s) => [s >= 1048576 ? "1 MiB" : s >= 1024 ? `${s / 1024} KiB` : `${s} B`, f(aead("AES-256-GCM", s).MBps, 1), f(aead("ChaCha20-Poly1305", s).MBps, 1)]),
  [3, 3.5, 3.5], "B3: AEAD throughput", { alignCols: ["l", "r", "r"] }));
add(p(`For small messages, typical of chat, throughput is dominated by per-call overhead (${f(aead("AES-256-GCM", 64).MBps, 0)} MB/s at 64 B). For large buffers AES-256-GCM reaches ${f(aead("AES-256-GCM", 1048576).MBps, 0)} MB/s thanks to the processor's AES-NI and carry-less multiply (PCLMULQDQ) instructions, ${f(aead("AES-256-GCM", 1048576).MBps / aead("ChaCha20-Poly1305", 1048576).MBps, 1)}× faster than ChaCha20-Poly1305. On hardware without AES acceleration (many phones and microcontrollers), ChaCha20-Poly1305 is usually the faster and safer choice, which is why both are standard in TLS 1.3. Encryption cost is negligible next to network latency for a chat application.`));

add(H(2, "6.4 Avalanche and Malleability Analysis"));
add(figure("benchmarks/b5_avalanche.png", `Avalanche analysis over ${av.trials} trials: key change vs. ciphertext (left), plaintext change vs. GCM tag (right).`, 0.9));
add(p(`Over ${av.trials} random trials, flipping one bit of the AES-256 key changed on average **${f(av.key_flip_ciphertext_bits_changed_pct.mean, 2)}%** of the ciphertext bits (σ = ${f(av.key_flip_ciphertext_bits_changed_pct.stdev, 2)}), matching the ideal of 50% for a pseudorandom permutation. Flipping one *plaintext* bit, however, changed exactly **${f(av.plaintext_flip_ciphertext_bits_changed.mean, 0)} ciphertext bit** (maximum ${av.plaintext_flip_ciphertext_bits_changed.max}), because GCM encrypts in counter mode and C = P ⊕ keystream. This is the malleability that would let an attacker turn \"1234\" into \"9234\" without knowing the key. The same change altered **${f(av.plaintext_flip_tag_bits_changed_pct.mean, 2)}%** of the 128 tag bits, so the modification is detected with overwhelming probability, as Scenario 5 showed in practice. The conclusion: **encryption without authentication does not protect integrity**.`));

add(H(2, "6.5 Protocol-Level Cost"));
add(table(["Mode", "Median (ms)", "p95 (ms)", "n"], ["plain", "dh", "authdh"].map((m) => [m, f(hs[m].median_ms), f(hs[m].p95_ms), hs[m].n]),
  [3, 2.4, 2.4, 1.2], "B4: end-to-end handshake latency over loopback TCP", { alignCols: ["l", "r", "r", "r"] }));
add(figure("benchmarks/b4_handshake_latency.png", "Handshake latency per protocol mode (modes interleaved round-robin to cancel CPU frequency drift).", 0.85));
add(p(`The three modes were measured round-robin, ${hs.authdh.n} handshakes each after a warm-up, so that CPU frequency changes affect all modes equally. Key agreement adds ${f(hs.dh.median_ms - hs.plain.median_ms)} ms to the median handshake, and authentication adds a further ${f(hs.authdh.median_ms - hs.dh.median_ms)} ms, for a complete authenticated handshake of ${f(hs.authdh.median_ms)} ms. This is far below a typical Internet round-trip time (20–200 ms), so full security costs nothing the user would notice.`));
add(table(["Plaintext (B)", "Plain frame (B)", "Encrypted frame (B)", "Overhead (B)"], ov.map((r) => [r.plaintext_bytes, r.plain_frame, r.encrypted_frame, r.overhead_bytes]),
  [2.5, 2.5, 2.5, 2.5], "B6: per-message wire overhead", { alignCols: ["r", "r", "r", "r"] }));
add(p("The encrypted frame carries a 16-byte GCM tag plus the 4/3 expansion of base64 encoding. A binary framing would reduce the overhead to a fixed 16 bytes plus header. We kept JSON so that the evidence captures are easy to read."));

// 7 -----------------------------------------------------------------
add(H(1, "7. Security Analysis and Discussion", { pageBreakBefore: true }));
add(H(2, "7.1 Security Properties Achieved"));
add(bullet("**Mutual authentication.** Each party's signature covers the full transcript, including both ephemeral keys, both nonces, both names and the mode. A MITM must either forge an Ed25519 signature or know a pinned private key. Fresh nonces stop old signed transcripts from being replayed into a new session."));
add(bullet("**Key secrecy and forward secrecy.** Session keys depend on an ephemeral X25519 secret that is never stored. Compromising an identity key later lets an attacker impersonate that party in *future* sessions but does not decrypt *past* ones."));
add(bullet("**Confidentiality and integrity of messages.** AES-256-GCM with unique nonces; the AAD binds direction and sequence number, so reflection, reordering and splicing are detected."));
add(bullet("**Replay and deletion detection** through strict per-direction sequence numbers."));
add(bullet("**Downgrade resistance.** The mode is in the signed transcript, and each endpoint enforces its configured mode."));
add(bullet("**Key confirmation.** Both parties display the same session fingerprint (a hash of TH), which users can compare out-of-band as an extra check."));
add(H(2, "7.2 Comparison with Deployed Protocols"));
add(table(["Property", "SecureChat (authdh)", "TLS 1.3", "Signal"], [
  ["Key agreement", "X25519 ephemeral", "(EC)DHE", "X3DH + Double Ratchet"],
  ["Authentication", "Ed25519, pinned keys", "Certificates (PKI)", "Identity keys, safety numbers"],
  ["Forward secrecy", "Yes (per session)", "Yes (per connection)", "Yes (per message)"],
  ["Post-compromise security", "No", "No", "Yes"],
  ["Asynchronous / offline", "No", "No", "Yes (prekeys)"],
  ["Transcript binding", "SHA-256 transcript hash", "Transcript hash + Finished MAC", "Via X3DH inputs"],
  ["Formal verification", "No", "Yes (Tamarin, ProVerif)", "Yes [16]"],
], [2.5, 2.5, 2.5, 2.5], "Comparison with TLS 1.3 and Signal"));
add(H(2, "7.3 Limitations"));
add(bullet("**Key distribution.** Security depends on the initial exchange of public keys being authentic. If Mallory substitutes the `.pub` file the first time, she wins. Real systems use a PKI (TLS), trust-on-first-use with change warnings (SSH), or out-of-band fingerprint comparison (Signal safety numbers)."));
add(bullet("**No post-compromise security.** If a session key leaks during a session, the rest of that session is exposed. Signal's Double Ratchet re-keys after every message to recover from this."));
add(bullet("**Metadata.** Names are sent in clear in HELLO, and message lengths and timing are visible. Identity hiding (SIGMA-I [3], TLS 1.3 encrypted handshake) and padding would reduce this leakage."));
add(bullet("**Identity misbinding.** The signed transcript includes names, but the names are not cryptographically tied to the pinned keys. A complete design would include each public key's fingerprint in the transcript, or MAC the identities as SIGMA does."));
add(bullet("**Denial of service.** Any on-path attacker can drop traffic, and the protocol only *detects* attacks; it cannot stop them. This is inherent to the threat model."));
add(bullet("**Assurance.** The protocol has not been formally verified or independently audited and must not be used to protect real data. Its purpose is teaching."));
add(H(2, "7.4 Ethical Considerations"));
add(p("The attacker tool was run only on loopback interfaces and on machines owned by the team. MITM interception of other people's traffic without authorisation is illegal under the Information Technology Act, 2000 (India) and comparable laws elsewhere. The README states that Mallory is for lab use only."));

// 8 -----------------------------------------------------------------
add(H(1, "8. Conclusion and Future Work", { pageBreakBefore: true }));
add(p(`This project built SecureChat, an authenticated end-to-end encrypted messaging protocol, and Mallory, an attacker that tests it. The experiments support the main lesson of authenticated key exchange: **encryption without authentication is not security**. Unauthenticated Diffie–Hellman with AES-256-GCM fully defeated a passive eavesdropper, yet an active attacker read every message and silently changed a bank-account number, and every integrity check passed. Adding Ed25519 signatures over the handshake transcript, verified against pinned keys, turned that attack into an immediate, visible failure. Sequence numbers, authenticated mode negotiation and GCM tags stopped the replay, downgrade and tampering attacks. ${passed}/${D.scen.length} scenarios and ${D.nTests}/${D.nTests} tests behaved as expected, and the full authenticated handshake costs only ${f(hs.authdh.median_ms, 2)} ms.`));
add(p("Possible extensions are:"));
add(bullet("Signal-style Double Ratchet for per-message forward secrecy and post-compromise security."));
add(bullet("Trust-on-first-use with key-change warnings, and QR-code fingerprint verification."));
add(bullet("Hybrid post-quantum key agreement (X25519 + ML-KEM-768, as deployed in TLS 1.3 by major browsers in 2024)."));
add(bullet("Identity hiding by encrypting the authentication messages under a preliminary handshake key."));
add(bullet("Formal verification of the handshake with Tamarin or ProVerif."));
add(bullet("Group chat with sender keys, and a graphical interface."));

// References --------------------------------------------------------
add(H(1, "References", { pageBreakBefore: true }));
REFS.forEach((r, i) => add(new d.Paragraph({ spacing: { after: 80 }, indent: { left: 560, hanging: 560 },
  children: [new d.TextRun({ text: `[${i + 1}]`, size: 22 }), new d.TextRun({ text: `\t${r}`, size: 22 })],
  tabStops: [{ type: d.TabStopType.LEFT, position: 560 }] })));

// Appendices ---------------------------------------------------------
add(H(1, "Appendix A: Reproducing the Results", { pageBreakBefore: true }));
add(code(`# 1. set up (Python 3.10+)
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

# 2. regenerate ALL evidence: tests, 8 scenarios, benchmarks, figures, manifest
./run_all.sh

# 3. run a single scenario with live console output
.venv/bin/python -m securechat.scenarios --only 3 4

# 4. live demonstration, three terminals (see README.md)`));
add(p("**Live demonstration plan (about 8 minutes):** (1) start Bob, Mallory (`--attack keyswap`) and Alice in `dh` mode, type the transfer message, and show Mallory reading and rewriting it; (2) restart in `authdh` mode and show Alice's security alert; (3) run `--attack tamper` and `--attack replay` to show Bob's alerts; (4) open Wireshark on the loopback interface with filter `tcp.port == 9001` and use *Follow TCP Stream* to compare plaintext and ciphertext; (5) run `./run_all.sh` to show the tests and scenario summary."));
add(H(1, "Appendix B: Evidence Index"));
add(p("All files below are produced by `run_all.sh`. `evidence/MANIFEST.sha256` records a SHA-256 hash of each one, so `sha256sum -c MANIFEST.sha256` (run inside `evidence/`) shows that none was edited after the run."));
add(table(["Path (under evidence/)", "Content"], [
  ["system_info.txt", "Date, host, OS, CPU, Python, library and OpenSSL versions"],
  ["run_console.log", "Complete console transcript of the evidence run"],
  ["tests/pytest_output.txt, junit.xml", `Verbose results of the ${D.nTests} tests`],
  ["scenarios/scenarioN_*.log", "Timestamped logs of Alice, Bob and Mallory for each scenario"],
  ["scenarios/scenarioN_*_wire.txt", "Hexdump of every frame Mallory relayed (wire capture)"],
  ["scenarios/summary.md, summary.json", "Scenario table with automatic verdicts"],
  ["benchmarks/results.md, results.json, *.csv", "Raw benchmark data B1–B6"],
  ["benchmarks/*.png, figures/*.png", "Graphs, console figures and diagrams used in this report"],
  ["MANIFEST.sha256", "Integrity hashes of all the above"],
], [4, 6], "Evidence files"));
add(H(1, "Appendix C: Division of Work"));
add(table(["Member", "Primary responsibility"], [
  ["[Member 1 Name]", "Protocol design; crypto_core.py and session.py"],
  ["[Member 2 Name]", "Attacker (attacker.py) and attack scenarios"],
  ["[Member 3 Name]", "Testing, benchmarks and evidence pipeline"],
  ["[Member 4 Name]", "Report, technical paper and demonstration"],
], [3, 7], "Division of work (edit to reflect actual contributions)"));

// ------------------------------------------------------------------ assemble
const footer = (fmt) => new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.CENTER,
  children: [new d.TextRun({ children: [d.PageNumber.CURRENT], size: 20 })] })] });
const header = new d.Header({ children: [new d.Paragraph({ alignment: d.AlignmentType.RIGHT,
  border: { bottom: { style: d.BorderStyle.SINGLE, size: 4, color: "999999", space: 2 } },
  children: [new d.TextRun({ text: "SecureChat: CNS Project Report", italics: true, size: 18, color: "666666" })] })] });
const page = { size: { width: PAGE_W, height: PAGE_H }, margin: M };

const doc = new d.Document({
  creator: "CNS Project Team", title: "SecureChat: CNS Project Report",
  description: "Authenticated end-to-end encrypted messaging and MITM analysis",
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { line: 312 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 32, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 240, after: 200 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 27, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true, italics: true }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: numberingConfig(360),
  // As in the DL report: pages are numbered continuously from the cover; the cover, certificate,
  // evaluation sheet and contents carry no footer, and numbering becomes visible from the Abstract.
  sections: [
    { properties: { page: { ...page, pageNumbers: { start: 1, formatType: d.NumberFormat.DECIMAL } } },
      children: [...cover, ...certificate, ...evaluation, ...tocBlock()] },
    { properties: { type: d.SectionType.NEXT_PAGE, page },
      headers: { default: header }, footers: { default: footer() }, children: [...abstract, pb(), ...body] },
  ],
});

const out = path.join(ROOT, "docs", "CNS_Project_Report.docx");
d.Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(out, buf);
  fs.writeFileSync(path.join(__dirname, "report_headings.json"), JSON.stringify(tocEntries()));
  console.log("wrote", out, `(${headings.length} headings)`);
});
