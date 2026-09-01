# Entwicklung

Node.js 24, pnpm über Vite+ (`vp`).

```bash
vp install
vp check
vp test
vp run -r --filter "./packages/*" pack
vp run -r build
vp run -r --parallel dev
```

Server: `http://127.0.0.1:8787`  
Web-Dev: `http://127.0.0.1:5173` (proxied `/api`)

Tests verwenden synthetische Fixtures und den Fake-HomeServer. Kein privater HomeServer.

Kanonische Research-Dokumente: `docs/research/`.
