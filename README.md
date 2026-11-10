# OpenCode Bridge

**Scan a QR code and your phone is live on your desktop OpenCode session.**

OpenCode Bridge is a small Electron app that puts a pairing code on your screen. Point the
OpenCode mobile app at it and the session follows you to your phone — no typing a URL, no
copying a token.

![OpenCode Bridge](docs/screenshot.png)

---

## What it does

- **Three ways to reach the desktop**, chosen in the app:
  - **Cloudflare tunnel** — works from anywhere; needs `cloudflared` on the machine.
  - **OpenTunnel remote** — built in, no extra install.
  - **Local network** — same Wi-Fi only; the most private option.
- **A live QR code** with a 5-minute refresh, so a code that expires never strands you.
- **A wire log** in its own tab — every tunnel event, handshake and expiry, timestamped.
- **Two moods** — Graphite (dark) and Paper (light) — one system, different values.

## Run it

```bash
npm install
npm start
```

The app needs the OpenCode background service listening on `127.0.0.1:28894`. If the
service is offline, Bridge says so and offers to start it.

## Build a Windows installer

```bash
npm run dist
```

Produces an NSIS installer in `dist/` with the mascot as the icon.

## How it works

```
┌────────────┐   mint   ┌──────────────┐   5 min   ┌────────────┐
│  Bridge    │ ───────► │ pairing link │ ───────► │  refresh   │
│ (desktop)  │          │ (one-time)   │          │  new link  │
└────────────┘          └──────────────┘          └────────────┘
      ▲                                                   │
      └──────────────── phone scans the QR ───────────────┘
```

- `main.js` — Electron main process: service detection, the three transports, minting the
  pairing link, watching the log for the handshake, and tearing the tunnel down on quit.
- `preload.js` — the narrow `window.bridge` surface the renderer is allowed to use.
- `renderer/` — the view layer. `appearance.js` owns the two moods; `app.js` renders state
  and wires the controls.
- `DESIGN.md` — the design system: tokens, type, motion, and the rules that keep it honest.

## Design

Graphite & Amber: flat warm ground, one amber accent, hairline rules, sharp radii, no
glow and no glass. Type is JetBrains Mono for labels and data, IBM Plex Sans for prose.
Motion is one authored moment — the brackets converge on a live code, and one ring
expands when the phone answers — and everything else is fast, quiet feedback.

Full rationale in [`DESIGN.md`](DESIGN.md).

## License

MIT © WhitneyTheByteWiz
