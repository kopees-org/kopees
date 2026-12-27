# Template pictures

The 3D and landscape pictures in `packages/mcp/art` are drawn by code: small scenes in `scenes.js`, lit by a path tracer in `trace.html`. They are our own work, under the same Apache-2.0 license as `packages/mcp`.

To draw one again (macOS, with Playwright's Chromium in its usual cache):

```bash
cd scripts/template-art && mkdir -p out && python3 -m http.server 4599 --bind 127.0.0.1   # leave it running
./render.sh .5 60 home       # a quick look: scale, samples per pixel, scene names
./render.sh 1 200 home       # the real one
node save.mjs                # needs every scene in out/, and writes packages/mcp/art
```

Live flows load these files from `packages/mcp/art` on the `main` branch. Don't rename or remove one that a published template used.
