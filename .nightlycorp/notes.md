# Notes for the agent

- This is a client-side-only PWA with no build step, no CI workflow and no committed `package.json` or lock file. Code is vanilla JS loaded by `<script>` tags in `index.html` in this order: `js/config.js`, `js/utils.js`, `js/api.js`, `js/settings.js`, `js/lib/lamejs.min.js`, `js/app.js`.
- Runtime settings, including API keys, are stored in `localStorage` under `whisper-recorder-config`. Never hardcode API keys or commit `tests/keys.json`.
- The Playwright suite is `tests/playthrough.spec.js`; it expects the app served at `http://localhost:8080` and mocks external API calls. Only `groq_api_key` is read from `tests/keys.json`, and the test suite runs without it.
- Because there is no manifest, the check installs `@playwright/test@1.44.1`, `http-server` and `wait-on` ad hoc without saving. `mcr.microsoft.com/playwright:v1.44.1-jammy` already contains the browsers.
- On the untouched base 4 of the 14 Playwright tests fail: `Test Connection functionality`, the `stripReasoning` test (calls browser-only `APIHelper` from Node), `empty recording shows friendly microphone error`, and `Custom model option toggles manual entry input`. The check excludes those 4 with `--grep-invert` so the suite exits 0; the other 10 tests run normally.
- `sw.js` caches app assets for offline use and currently lists `https://fonts.googleapis.com/icon?family=Material+Icons`; `index.html` loads that font stylesheet. Bump `CACHE_NAME` whenever cached assets change, and keep asset paths relative (`./js/...`) for GitHub Pages.
- `check.html` is mentioned in `AGENTS.md` as automated validation, but it is gitignored and absent from the repository; do not rely on it.
- `generate-icons.sh` regenerates PWA icons from `assets/icon-template.svg` using ImageMagick or Inkscape. It is a maintenance script, not a test.
