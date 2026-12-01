// Builds docs/CNS_Technical_Paper_IEEE.docx: IEEE conference-style, two-column.
const fs = require("fs");
const path = require("path");
const { d, data, f, makeKit, numberingConfig, ROOT, roman } = require("./common");
const REFS = require("./references");

const PAGE_W = 12240, PAGE_H = 15840; // US Letter (IEEE template)
const M = { top: 1080, bottom: 1440, left: 900, right: 900 };
const GAP = 360;
const COL_W = (PAGE_W - M.left - M.right - GAP) / 2;
const FONT = "Times New Roman";

const D = data();
const B = D.bench;
const ke = B.key_establishment, sg = B.signatures, hs = B.handshake, av = B.avalanche;
const aead = (c, s) => B.aead.find((r) => r.cipher === c && r.size === s);
const passed = D.scen.filter((s) => s.passed).length;
const s3 = D.scen.find((s) => s.scenario === 3);

const K = makeKit({ bodySize: 20, font: FONT, contentWidth: COL_W, codeSize: 13, captionSize: 16, tableSize: 15 });
const { p, bullet, figure, code } = K;
const table = (h, r, w, c, o = {}) => K.table(h, r, w, c, { ...o, romanCaption: true });
let secNo = 0;
const S = (text) => { secNo += 1; return new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, alignment: d.AlignmentType.CENTER,
  children: [new d.TextRun({ text: `${roman(secNo)}. ${text}`, smallCaps: true })] }); };
let subNo = 0;
const SS = (text) => { subNo += 1; return new d.Paragraph({ heading: d.HeadingLevel.HEADING_2,
  children: [new d.TextRun({ text: `${String.fromCharCode(64 + subNo)}. ${text}`, italics: true })] }); };
const newSec = (text) => { subNo = 0; return S(text); };
const P = (t) => p(t, { indent: { firstLine: 202 }, after: 40 });

// ---------------------------------------------------------------- title block (single column)
const title = [
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 200 }, children: [new d.TextRun({ text:
    "Why Encryption Is Not Enough: Design, Implementation and Attack Analysis of an Authenticated End-to-End Encrypted Messaging Protocol", size: 44 })] }),
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 40 }, children: [new d.TextRun({ text: "[Member 1 Name], [Member 2 Name], [Member 3 Name], [Member 4 Name]", size: 22 })] }),
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 40 }, children: [new d.TextRun({ text: "[Department of Computer Science and Engineering], [College / University Name], [City, Country]", size: 20, italics: true })] }),
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 300 }, children: [new d.TextRun({ text: "{[email1], [email2], [email3], [email4]}@[domain]", size: 20 })] }),
];

// ---------------------------------------------------------------- body (two columns)
const body = [];
const add = (...xs) => xs.flat().forEach((x) => body.push(x));
const absRun = (t) => new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, spacing: { after: 100 },
  children: [new d.TextRun({ text: t[0], bold: true, italics: true, size: 18 }), new d.TextRun({ text: t[1], bold: true, size: 18 })] });

add(absRun(["Abstract", `—Diffie–Hellman (DH) key agreement protects against passive eavesdroppers but, unless it is authenticated, not against an active man-in-the-middle (MITM). We present SecureChat, a two-party end-to-end encrypted messaging protocol built from ephemeral X25519, Ed25519 transcript signatures, HKDF-SHA256 and AES-256-GCM, implemented in Python with three security modes, together with Mallory, an attacker proxy that performs eavesdropping, DH key substitution, ciphertext tampering, replay and downgrade attacks. In ${D.scen.length} automated scenarios over real TCP connections, unauthenticated DH with AES-GCM leaked all ${s3.mallory_read.length} messages to the key-substitution attacker, who also silently rewrote a payment instruction while every integrity check passed. The authenticated protocol detected all five attacks. ${passed}/${D.scen.length} scenarios and ${D.nTests}/${D.nTests} tests matched expectations. The full authenticated handshake costs a median ${f(hs.authdh.median_ms, 2)} ms, X25519 is ${Math.round(ke["RSA-2048 transport"].median_ms / ke["X25519 ECDH"].median_ms)}× cheaper than RSA-2048 key transport, and an avalanche study shows quantitatively that GCM's counter mode is malleable, so integrity rests entirely on its tag.`]));
add(new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, spacing: { after: 160 }, children: [
  new d.TextRun({ text: "Index Terms", bold: true, italics: true, size: 18 }),
  new d.TextRun({ text: "—authenticated key exchange, man-in-the-middle, X25519, Ed25519, AES-GCM, end-to-end encryption, replay attack, downgrade attack.", bold: true, size: 18 })] }));

add(newSec("Introduction"));
add(P("Since Diffie and Hellman's 1976 paper [1], two parties can agree on a secret over a public channel. The secret is safe from anyone who only *watches* the channel, but DH alone gives no assurance about *who* computed it. An adversary who can modify traffic, the Dolev–Yao attacker [17], can run one DH exchange with each victim and relay between them, reading and changing everything. Deployed protocols such as TLS 1.3 [12], IKE [3] and Signal [14] therefore authenticate the key exchange, usually by signing a hash of the handshake transcript."));
add(P("Textbooks [18] explain this argument in prose. We demonstrate it *operationally*. Our contributions are: (i) SecureChat, a compact authenticated key-exchange and messaging protocol with switchable security layers; (ii) Mallory, an attacker proxy implementing five network attacks; (iii) eight automated, self-checking attack/defence scenarios with reproducible logs and wire captures; and (iv) a performance and avalanche evaluation that quantifies the cost of each layer."));

add(newSec("Background and Related Work"));
add(P("Diffie, van Oorschot and Wiener's Station-to-Station protocol [2] introduced signing both DH values. SIGMA [3] refined this into the sign-and-MAC design used by IKE and, in adapted form, TLS 1.3 [12]. X25519 [4], [6] gives fast, misuse-resistant elliptic-curve DH, and Ed25519 [5], [7] gives deterministic Schnorr-type signatures. HKDF [8], [9] turns the DH output into uniform keys. AES-GCM [10], [11] and ChaCha20-Poly1305 [22] are the AEAD schemes of TLS 1.3. GCM fails catastrophically under nonce reuse [19]. Signal's X3DH and Double Ratchet [14], [15], analysed formally in [16], add asynchronous operation and post-compromise security; Unger et al. [21] survey the design space. Logjam [23] showed that downgrade attacks against DH are practical. SecureChat's handshake corresponds to a signature-authenticated Noise NN pattern [13]."));

add(newSec("Protocol Design"));
add(SS("Threat Model and Goals"));
add(P("The attacker controls the network: she can read, drop, replay, modify and inject frames and open her own connections, but does not know the parties' Ed25519 private keys. Identity public keys are exchanged once out-of-band and *pinned*. Goals are mutual authentication, key secrecy with forward secrecy, message confidentiality and integrity, replay detection and downgrade resistance. Denial of service is out of scope."));
add(SS("Handshake"));
add(P("The initiator A sends HELLO = (mode, name_A, eph_A, n_A) with a fresh X25519 key and a 32-byte nonce. The responder B replies HELLO_ACK = (mode, name_B, eph_B, n_B, σ_B), where σ_B = Sign(sk_B, \"responder\" ‖ TH) and TH is SHA-256 over the protocol identifier, the mode and all handshake fields, each length-prefixed. A verifies σ_B against the pinned pk_B, aborting on failure, and sends FINISH = (σ_A) with σ_A = Sign(sk_A, \"initiator\" ‖ TH). Both derive k_AB ‖ k_BA = HKDF(X25519(eph, eph′), salt = TH). Role labels prevent signature reflection, and putting the mode in TH binds the negotiation (Fig. 1)."));
add(figure("figures/diagram_handshake.png", "SecureChat authenticated handshake and message phase."));
add(SS("Record Protection"));
add(P("Message *i* in a given direction is AES-256-GCM(k_dir, N = 0^32 ‖ i, AAD = id ‖ dir ‖ i). Separate directional keys plus a strictly increasing counter guarantee that a (key, nonce) pair is never reused. The receiver accepts only *i* = last + 1, so a smaller value is flagged as a replay and a larger one as a deletion. Including the direction in the AAD defeats reflection."));
add(SS("Modes"));
add(P("`plain` sends JSON plaintext; `dh` performs X25519 + HKDF + AES-GCM without signatures; `authdh` is the full protocol. Each endpoint enforces its configured mode, so a downgraded HELLO is rejected."));

add(newSec("Implementation"));
add(P(`SecureChat is written in ${D.info.python || "Python 3"} on top of pyca/cryptography ${D.info.pkgs.cryptography || ""} [20] (${D.info.openssl || "OpenSSL"}). Only the primitives come from the library; transcript hashing, key schedule, nonce and AAD construction, sequence checks, mode enforcement and all attacks are our own code. Frames are length-prefixed JSON (64 KiB limit). Mallory is a TCP proxy: Alice connects to Mallory, believing it is Bob. In *keyswap* mode she replaces both ephemeral keys, derives a key set with each victim, and bridges the two sessions, decrypting, rewriting the account number \"1234-5678\" to \"9999-0000\" and re-encrypting. Against \`authdh\` she must forward a signature over the altered transcript, which she can only make with her own key. The other attacks flip one ciphertext bit (*tamper*), re-deliver a message (*replay*) or rewrite HELLO to \`plain\` (*downgrade*). A ${D.nTests}-test pytest suite and a single script (\`run_all.sh\`) regenerate all logs, hexdumps, graphs and a SHA-256 manifest of the evidence.`));

add(newSec("Experimental Evaluation"));
add(SS("Attack Scenarios"));
add(P(`Each scenario runs Bob, Mallory and Alice concurrently on loopback TCP. Alice sends three messages, including a payment instruction, and the outcome is checked automatically (Table ${roman(K.nextTab())}).`));
add(table(["#", "Mode", "Attack", "Read", "Detected by", "Result"],
  D.scen.map((s) => [s.scenario, s.mode, s.attack, s.mallory_read.length,
    [s.bob_alert && "Bob", s.alice_alert && "Alice"].filter(Boolean).join("+") || "—",
    ({ 1: "all read", 2: "ciphertext only", 3: "read + modified", 4: "MITM aborted", 5: "tamper rejected", 6: "replay rejected", 7: "downgrade refused", 8: "normal session" })[s.scenario] + (s.passed ? " ✓" : " ✗")]),
  [0.3, 0.8, 1.0, 0.55, 0.95, 1.6], "Attack scenario outcomes", { alignCols: ["r", "l", "l", "r", "l", "l"] }));
add(P(`The key result is Scenario 3 against Scenario 4. Against unauthenticated DH, Mallory decrypted all ${s3.mallory_read.length} messages and Bob received the rewritten account number. No alert was raised, because each GCM tag was computed by Mallory under a key she legitimately shared with that victim (Fig. 2). The only trace was that the two victims' session fingerprints differed. Against \`authdh\`, Alice rejected the forged signature and aborted before sending anything. Tampering was caught by the GCM tag, the replay by the sequence check, and the downgrade by mode enforcement.`));
add(figure("figures/fig_s3_mitm.png", "Mallory's log in Scenario 3: decryption and modification of an ‘encrypted’ conversation."));
add(SS("Performance"));
add(P(`Medians are from \`time.perf_counter\` on an ${D.info.cpu || "x86-64 CPU"} and include Python call overhead (Table ${roman(K.nextTab())}).`));
add(table(["Operation", "Median (ms)"], [
  ["X25519 exchange (both sides)", f(ke["X25519 ECDH"].median_ms, 4)],
  ["ECDH P-256 exchange", f(ke["ECDH P-256"].median_ms, 4)],
  ["RSA-2048 OAEP transport", f(ke["RSA-2048 transport"].median_ms, 4)],
  ["RSA-2048 key generation", f(ke["RSA-2048 keygen"].median_ms, 2)],
  ["Ed25519 sign / verify", `${f(sg.Ed25519.sign.median_ms, 4)} / ${f(sg.Ed25519.verify.median_ms, 4)}`],
  ["RSA-2048-PSS sign / verify", `${f(sg["RSA-2048 PSS"].sign.median_ms, 4)} / ${f(sg["RSA-2048 PSS"].verify.median_ms, 4)}`],
  ["Handshake: plain", f(hs.plain.median_ms, 3)],
  ["Handshake: dh", f(hs.dh.median_ms, 3)],
  ["Handshake: authdh", f(hs.authdh.median_ms, 3)],
], [2.6, 1.4], "Cryptographic and protocol cost", { alignCols: ["l", "r"] }));
add(P(`X25519 is ${Math.round(ke["RSA-2048 transport"].median_ms / ke["X25519 ECDH"].median_ms)}× cheaper than RSA-2048 key transport. Getting forward secrecy with RSA would also require a fresh key pair per session (${f(ke["RSA-2048 keygen"].median_ms, 1)} ms). Ed25519 signs ${Math.round(sg["RSA-2048 PSS"].sign.median_ms / sg.Ed25519.sign.median_ms)}× faster than RSA-2048 with 32-byte keys and 64-byte signatures. Measured round-robin over ${hs.authdh.n} handshakes per mode, key agreement adds ${f(hs.dh.median_ms - hs.plain.median_ms)} ms and authentication ${f(hs.authdh.median_ms - hs.dh.median_ms)} ms, both negligible next to Internet round-trip times. AES-256-GCM reaches ${f(aead("AES-256-GCM", 1048576).MBps, 0)} MB/s on 1 MiB buffers with AES-NI, ${f(aead("AES-256-GCM", 1048576).MBps / aead("ChaCha20-Poly1305", 1048576).MBps, 1)}× ChaCha20-Poly1305 (Fig. 3).`));
add(figure("benchmarks/b3_aead_throughput.png", "AEAD encryption throughput versus message size.", 0.82));
add(SS("Avalanche and Malleability"));
add(P(`Over ${av.trials} trials, a 1-bit key change flipped ${f(av.key_flip_ciphertext_bits_changed_pct.mean, 2)}% of ciphertext bits (σ = ${f(av.key_flip_ciphertext_bits_changed_pct.stdev, 2)}), as expected of a pseudorandom permutation. A 1-bit *plaintext* change, however, flipped exactly ${f(av.plaintext_flip_ciphertext_bits_changed.mean, 0)} ciphertext bit: GCM's CTR layer is malleable, which allows targeted edits without the key. The same change flipped ${f(av.plaintext_flip_tag_bits_changed_pct.mean, 2)}% of tag bits, so integrity depends entirely on verifying the tag (Fig. 4), and Scenario 5 confirms the tag check catches such edits.`));
add(figure("benchmarks/b5_avalanche.png", "Avalanche: key change vs. ciphertext (left), plaintext change vs. GCM tag (right).", 0.88));

add(newSec("Security Analysis and Limitations"));
add(P("Because each signature covers both ephemeral keys, both fresh nonces, the names and the mode, a successful MITM would need an Ed25519 forgery or a pinned private key. Old transcripts cannot be replayed because the nonces are fresh. Ephemeral keys give forward secrecy. The design has known limitations. Security depends on authentic initial key distribution (cf. SSH trust-on-first-use, Signal safety numbers). There is no post-compromise security, which a Double Ratchet [15] would provide. Names and message lengths leak, since there is no identity hiding [3] or padding. Names are not cryptographically bound to the pinned keys, so a production design should put key fingerprints in TH. Finally, the protocol has not been formally verified; Tamarin or ProVerif models are left as future work."));

add(newSec("Conclusion"));
add(P(`Our experiments show that encryption without authentication is not security: unauthenticated DH with AES-256-GCM stopped an eavesdropper but let an active attacker read and change a payment instruction with no alert. Signing the handshake transcript against pinned keys, together with sequence numbers, mode binding and AEAD tags, defeated all five attacks for about ${f(hs.authdh.median_ms - hs.plain.median_ms, 1)} ms of extra handshake time. Future work covers ratcheting, hybrid post-quantum key agreement (X25519 + ML-KEM) and formal verification.`));

add(new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, alignment: d.AlignmentType.CENTER, children: [new d.TextRun({ text: "References", smallCaps: true })] }));
REFS.forEach((r, i) => {
  add(new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, spacing: { after: 10 }, indent: { left: 400, hanging: 400 },
    tabStops: [{ type: d.TabStopType.LEFT, position: 400 }],
    children: [new d.TextRun({ text: `[${i + 1}]\t${r}`, size: 16 })] }));
});

const page = { size: { width: PAGE_W, height: PAGE_H }, margin: M };
const doc = new d.Document({
  creator: "CNS Project Team", title: "SecureChat IEEE paper",
  styles: {
    default: { document: { run: { font: FONT, size: 20 }, paragraph: { spacing: { line: 240 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 20 }, paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 200, after: 100 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 20, italics: true }, paragraph: { spacing: { before: 120, after: 60 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: numberingConfig(200),
  sections: [
    { properties: { page }, children: title },
    { properties: { type: d.SectionType.CONTINUOUS, page, column: { count: 2, space: GAP, equalWidth: true } }, children: body },
  ],
});

const out = path.join(ROOT, "docs", "CNS_Technical_Paper_IEEE.docx");
d.Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log("wrote", out); });
