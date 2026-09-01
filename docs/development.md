# Entwicklung

Node.js 24, pnpm über Vite+ (`vp`).

```bash
vp install
vp check
vp test
vp run -r pack
vp run -r build
vp run -r --parallel dev
node scripts/e2e-local.mjs
```

Server: `http://127.0.0.1:8787`  
Web-Dev: `http://127.0.0.1:5173` (proxied `/api`, `GIRA_HS_DEV_ORIGIN`)

Der erste Start öffnet `/setup`. Danach Session-Login.

Tests verwenden synthetische Fixtures und den Fake-HomeServer. Kein privater HomeServer.

Kanonische Research-Dokumente: `docs/research/`.
