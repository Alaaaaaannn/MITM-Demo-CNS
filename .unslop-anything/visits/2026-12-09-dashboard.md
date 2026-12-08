# Review: SecureChat MITM Lab dashboard (frontend/src)

Kind: web app shown on a classroom projector. Main task: pick a scenario, run it, and explain the result to the class.
Detector: 26 hits (1 noticeable, 25 minor). Each hit was checked against the code.
Checked: screenshots at 1600x1000 only. Not checked: 375 and 768 widths, 200% zoom, a real projector, profiling.

## Things that slow the task
1. A run takes about 30 s at 1x, and there is no pause or single-step control.
2. Buttons have no visible keyboard focus ring.
3. Some states are shown by colour alone (red vs green beams and dots).
4. Muted text (slate-500 on #070a0f, about 4:1 contrast) and the 11-13 px labels and hex dump will wash out on a projector.
5. The page is long. The verdict, panels and timeline are below the first screen.

## Generated look (the detector agrees)
- Glow shadows: 7 places (scenario chips, Run button, nodes, verdict, alert badge).
- Sky-indigo-fuchsia gradient on the progress bar.
- Tracked capitals in 6 places (Goal, Expected, list labels, stat labels, fingerprint label).
- Icons in tinted tiles: logo, panel headers.
- One accent word in the heading ("MITM Lab").
- Decorative looping motion: ping on the logo, breathe rings, pulsing marks and badges.
- Colour everywhere: sky, emerald, red, amber, fuchsia and indigo all in the chrome.

## Ask first
The user asked for continuous animation. Both skills say to remove looping motion that does not explain something. Proposal: keep the motion that carries meaning (beams = traffic on the link, packets, radar = Mallory listening, progress) and drop the decorative loops.

## Direction (draft)
- Product: a classroom demo that runs a real man-in-the-middle attack on a chat app and shows where it succeeds or is blocked.
- Character: forensic, exact, a little theatrical.
- World: a packet-capture bench, like Wireshark or an oscilloscope on a night shift.
- Moment: the Alice-Mallory-Bob stage. Everything else stays quiet graphite.
- Signature: packets drawn as real frame chips (type, seq, bytes) that match the wire capture.

## Treatment applied (same day)
- Graphite ramp (ink-950..100), one accent (#5ec8e5), toned ok/bad/warn. Glows, the gradient and accent word removed.
- Tracked capitals changed to sentence case. Icon tiles changed to inline icons. Weights capped at 600.
- Kept the motion that means something: beams, packets, Mallory's radar (stops once she is caught), progress. Removed ping, breathe, pulse and shine.
- Pause (Space), step (Right arrow), and keys 1-8 / Enter. Visible focus ring. Scenario chips are a labelled radiogroup.
- Projector type: 18 px base, secondary text #a9b1bb (~8:1). Nothing below 15 px except keycaps.
- Every colour state also has an icon or a word (Match / Different, Caught, Alert, ⚠ on 9999-0000).
- Timeline moved beside the stage, so the stage, verdict and timeline share the first screen at 1600 px wide.
- Packets drawn as frame chips: type, seq, bytes.
- Detector: 26 hits before, 0 after. All 8 scenarios PASS in the browser; pause holds and each Right-arrow press steps one event.
- Not checked: 375 and 768 widths, 200% zoom, a real projector.
