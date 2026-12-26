# Notes for the agent

- This is a client-side-only vanilla JS PWA with no build step, no package.json, no lock file and no CI workflow. `index.html` loads scripts in a fixed order: `js/config.js`, `js/utils.js`, `js/api.js`, `js/settings.js`, `js/app.js`.
- The only automated tests are the Playwright suite in `tests/playthrough.spec.js`. It expects the app served at `http://localhost:8080` and mocks network calls and `MediaRecorder`, so it needs no real API keys. The check installs `@playwright/test` and `http-server` ad hoc because the repo has no manifest.
- `tests/keys.json` is gitignored and must never be committed; `tests/keys.example.json` contains placeholders only. Never hardcode API keys; settings live in `localStorage` via `configManager`.
- `sw.js` caches assets aggressively. When changing core assets, increment `CACHE_NAME` in `sw.js` and use relative paths (`./js/...`).
- `AGENTS.md` describes manual browser checks and a `check.html` validation page, but `check.html` is gitignored and not present in the repo. There is no lint command.
- Keep the Quick Setup presets in `js/settings.js` working.
- Three tests in `tests/playthrough.spec.js` already fail on the untouched base: `stripReasoning removes ...` calls the browser-only `APIHelper` global from Node, `empty recording ...` sets `MediaRecorder` via `page.evaluate` and then `page.reload()` (which re-applies the init-script mock), and `Custom model option ...` expects the custom input hidden after discovery while `discoverModels` keeps `__custom__` selected when it was selected before. The check keeps the full suite unfiltered.
