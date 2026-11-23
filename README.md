# l0rdbarcsacs.github.io

A WebGL visualisation of this GitHub account: the contribution calendar as an
extruded city, the language distribution, and the systems behind the private work.

Static by construction — plain ES modules, no bundler, no framework, no runtime
dependency. `tools/bake.mjs` queries the GitHub API in CI and writes `data/*.json`
next to the page; the page fetches its own files. A browser cannot hold a token,
and the contributions worth showing here are private, so the authenticated query
has to happen at build time.

```
src/scenes/   WebGL2 modules shared with the profile hero (gl, crt, backdrop,
              core particles, rings, palette)
src/city.mjs  the contribution calendar as instanced geometry
src/main.mjs  scroll-driven scene state machine
tools/        data baking and the privacy guard
data/         baked JSON, regenerated on every deploy
cv/           the published current CV — professional export, hidden ATS/LLM
              keyword blocks stripped before publication
```

Degraded paths are first-class, not afterthoughts: `?plain=1`, `prefers-reduced-motion`
and a missing WebGL2 context each render the same complete document.

Source of the profile it belongs to: [l0rdbarcsacs/l0rdbarcsacs](https://github.com/l0rdbarcsacs/l0rdbarcsacs)
