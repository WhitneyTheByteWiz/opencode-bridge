# Contributing to OpenCode Bridge

Electron app that pairs your phone to your desktop OpenCode session via QR code.

## Setup

```bash
git clone https://github.com/WhitneyTheByteWiz/opencode-bridge.git
cd opencode-bridge
npm install
npm start
```

The app needs the OpenCode background service on `127.0.0.1:28894`.

## Build

```bash
npm run dist
```

Produces an NSIS installer in `dist/`.

## Commit style

Use conventional commits:

```
fix(renderer): expose offState for state unsubscribe
feat(main): add reconnect button
docs(readme): document tunnel keep-alive behavior
```

## Design

Graphite & Amber — flat warm ground, one amber accent, hairline rules, sharp radii, no glow/glass/gradient. See `DESIGN.md`.

## License

MIT
