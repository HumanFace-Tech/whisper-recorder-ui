// tests/playthrough.spec.js
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const keysPath = path.join(__dirname, 'keys.json');
let realKeys = null;
if (fs.existsSync(keysPath)) {
  try {
    realKeys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
  } catch (e) {
    console.warn('Failed to parse keys.json');
  }
}

let forbiddenFontRequests = [];

function isForbiddenFontHost(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com';
  } catch (e) {
    return false;
  }
}

function watchForForbiddenFontRequests(context) {
  context.on('request', request => {
    const url = request.url();
    if (isForbiddenFontHost(url)) {
      forbiddenFontRequests.push(url);
    }
  });
}

test.describe('Whisper Recorder UI Play-through', () => {
  async function spyOnClipboardCopies(page) {
    await page.evaluate(() => {
      window.__copied = [];
      const originalCopy = ClipboardUtils.copy.bind(ClipboardUtils);
      ClipboardUtils.copy = async (text) => {
        window.__copied.push(text);
        return originalCopy(text);
      };
    });
  }

  test.beforeEach(async ({ page }) => {
    forbiddenFontRequests = [];
    watchForForbiddenFontRequests(page.context());

    // Setup Mocks
    await page.addInitScript(() => {
      window.MediaRecorder = class MockMediaRecorder {
        constructor(stream) { this.state = 'inactive'; }
        start() {
          this.state = 'recording';
          setTimeout(() => {
            const audioBytes = new Uint8Array(4096);
            this.ondataavailable({ data: new Blob([audioBytes], { type: 'audio/webm' }) });
          }, 100);
        }
        stop() {
          this.state = 'inactive';
          setTimeout(() => this.onstop(), 100);
        }
        static isTypeSupported() { return true; }
      };

      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop: () => {} }]
      });

      // Only mock if no real keys are provided or if explicitly told to mock
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        // Mock default behavior unless it's a localhost request (likely the dev server)
        const isLocalhost = url.includes('localhost') || url.includes('127.0.0.1');
        const isExternalApi = !isLocalhost;

        if (isExternalApi && !window.__USE_REAL_APIS__) {
          if (url.includes('/asr')) return {
            ok: true,
            text: async () => "Mocked transcription.",
            json: async () => ({ text: "Mocked transcription." })
          };
          if (url.includes('transcriptions')) return { 
            ok: true, 
            text: async () => "Mocked transcription.",
            json: async () => ({ text: "Mocked transcription." })
          };
          if (url.includes('completions') || url.includes('generate') || url.includes('chat')) return { 
            ok: true, 
            json: async () => ({ 
              choices: [{ message: { content: "Mocked AI output." } }],
              response: "Mocked AI output.",
              message: { content: "Mocked AI output." }
            }),
            text: async () => JSON.stringify({ response: "Mocked AI output." })
          };
          if (url.includes('models') || url.includes('tags')) return { ok: true, json: async () => ({ data: [{ id: 'qwen3-asr' }, { id: 'qwen3.5-9b' }] }) };
        }
        return originalFetch(url, options);
      };
    });

    await page.goto('http://localhost:8080');
  });

  test.afterEach(async () => {
    expect(forbiddenFontRequests, `Unexpected requests to Google Fonts hosts: ${forbiddenFontRequests.join(', ')}`).toEqual([]);
  });

  test('full recording and processing flow with Groq preset', async ({ page }) => {
    // 1. Configure
    await page.click('#settingsToggle');
    await page.click('.preset-btn[data-preset="groq-everywhere"]');
    
    if (realKeys?.groq_api_key) {
      await page.click('.settings-tab[data-tab="voice"]');
      await page.fill('#whisper-key', realKeys.groq_api_key);
      await page.click('.settings-tab[data-tab="formatting"]');
      await page.fill('#llm-key', realKeys.groq_api_key);
    }

    await page.click('#saveConfig');
    await page.click('#closeSettings');

    // 2. Record
    await page.click('#recordButton');
    await expect(page.locator('#recordButton')).toHaveClass(/recording/);
    
    await page.waitForTimeout(500);
    await page.click('#recordButton', { force: true });

    // 3. Verify Stages (transcribe is demoted to 'clickable' once processing completes)
    await expect(page.locator('#processStatus')).toHaveClass(/completed/, { timeout: 10000 });
    await expect(page.locator('#transcribeStatus')).toHaveClass(/clickable/, { timeout: 10000 });

    // 4. Verify Final Output
    const content = await page.textContent('#contentBox');
    expect(content.length).toBeGreaterThan(0);
    await expect(page.locator('#contentBox')).toHaveClass(/processed/);
  });

  test('Test Connection functionality', async ({ page }) => {
    await page.click('#settingsToggle');

    // Voice tab test connection
    await page.click('.settings-tab[data-tab="voice"]');
    await page.click('#test-whisper-connection');
    // In mock mode, this should succeed
    const whisperToast = page.locator('#toast');
    await expect(whisperToast).toHaveClass(/show success/);

    // Formatting tab test connection
    await page.click('.settings-tab[data-tab="formatting"]');
    await page.click('#test-llm-connection');
    const llmToast = page.locator('#toast');
    await expect(llmToast).toHaveClass(/show success/);
  });

  test('transcribeOpenAI sends configured language and prompt', async ({ page }) => {
    const result = await page.evaluate(async () => {
      let captured = null;
      const originalFetch = window.fetch;
      window.fetch = async (url, opts) => {
        if (typeof opts.body.append === 'function') {
          const fields = {};
          for (const [k, v] of opts.body.entries()) fields[k] = v;
          captured = fields;
        }
        return {
          ok: true,
          text: async () => JSON.stringify({ text: 'transcribed text' })
        };
      };
      try {
        const api = new WhisperAPI({
          whisper: {
            endpoint: 'https://example.com/v1/audio/transcriptions',
            apiFormat: 'openai',
            apiKey: 'k',
            model: 'qwen3-asr',
            prompt: 'Hotword',
            language: 'de'
          }
        });
        await api.transcribe(new Blob(['x'], { type: 'audio/wav' }));
        return captured;
      } finally {
        window.fetch = originalFetch;
      }
    });
    expect(result.model).toBe('qwen3-asr');
    expect(result.language).toBe('de');
    expect(result.prompt).toBe('Hotword');
  });

  test('transcribeOpenAI omits language when empty', async ({ page }) => {
    const result = await page.evaluate(async () => {
      let captured = null;
      const originalFetch = window.fetch;
      window.fetch = async (url, opts) => {
        const fields = {};
        for (const [k, v] of opts.body.entries()) fields[k] = v;
        captured = fields;
        return { ok: true, text: async () => JSON.stringify({ text: 'ok' }) };
      };
      try {
        const api = new WhisperAPI({
          whisper: {
            endpoint: 'https://example.com/v1/audio/transcriptions',
            apiFormat: 'openai',
            apiKey: 'k',
            model: 'whisper-1',
            language: ''
          }
        });
        await api.transcribe(new Blob(['x'], { type: 'audio/wav' }));
        return captured;
      } finally {
        window.fetch = originalFetch;
      }
    });
    expect(result.language).toBeUndefined();
  });

  test('Language field is rendered, defaults to en, and persists', async ({ page }) => {
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    const value = await page.evaluate(() => document.getElementById('whisper-language')?.value);
    expect(value).toBe('en');

    await page.fill('#whisper-language', 'de');
    await page.click('#saveConfig');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('whisper-recorder-config')).whisper);
    expect(saved.language).toBe('de');
  });

  test('LLM is skipped when disabled, even if both texts are available', async ({ page }) => {
    await page.evaluate(() => {
      const config = configManager.config;
      config.llm.enabled = false;
      config.llm.endpoint = 'http://localhost:11434/api/generate';
      configManager.save();
    });
    await page.click('#recordButton');
    await page.waitForTimeout(300);
    await page.click('#recordButton', { force: true });
    await page.waitForTimeout(800);

    const state = await page.evaluate(() => ({
      currentText: window.app.currentText,
      processedText: window.app.processedText,
      processStatusClass: document.getElementById('processStatus').className,
      copyPolishedVisible: !document.getElementById('copyPolishedButton').classList.contains('hidden'),
      copyRawVisible: !document.getElementById('copyRawButton').classList.contains('hidden')
    }));
    expect(state.currentText).toBeTruthy();
    expect(state.processedText).toBeNull();
    expect(state.processStatusClass).not.toMatch(/completed|active|clickable/);
    expect(state.copyPolishedVisible).toBe(false);
    expect(state.copyRawVisible).toBe(true);
  });

  test('raw transcription is auto-copied when LLM is disabled', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: 'http://localhost:8080'
    });
    await page.evaluate(() => {
      const config = configManager.config;
      config.llm.enabled = false;
      configManager.save();
    });
    await spyOnClipboardCopies(page);

    await page.click('#recordButton');
    await page.waitForTimeout(300);
    await page.click('#recordButton', { force: true });

    await page.waitForFunction(() => window.__copied.length > 0, null, { timeout: 10000 });
    await expect(page.locator('#toast')).toHaveText('Copied raw text to clipboard!');

    const state = await page.evaluate(() => ({
      copied: window.__copied,
      currentText: window.app.currentText,
      processedText: window.app.processedText,
      toast: document.getElementById('toast').textContent
    }));

    expect(state.currentText).toBeTruthy();
    expect(state.processedText).toBeNull();
    expect(state.copied).toEqual([state.currentText]);
    expect(state.toast).toBe('Copied raw text to clipboard!');

    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(state.currentText);

    await page.click('#copyRawButton');
    await page.waitForFunction(() => window.__copied.length > 1, null, { timeout: 5000 });
    expect(await page.evaluate(() => window.__copied)).toEqual([
      state.currentText,
      state.currentText
    ]);
  });

  test('raw auto-copy failure remains visible', async ({ page }) => {
    await page.evaluate(() => {
      configManager.config.llm.enabled = false;
      configManager.save();
      ClipboardUtils.copy = async () => false;
    });

    await page.click('#recordButton');
    await page.waitForTimeout(300);
    await page.click('#recordButton', { force: true });

    await expect(page.locator('#toast')).toHaveText('Failed to copy to clipboard');
    await expect(page.locator('#copyRawButton')).toBeVisible();
  });

  test('polished text is auto-copied when LLM is enabled', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: 'http://localhost:8080'
    });
    await page.evaluate(() => {
      const config = configManager.config;
      config.llm.enabled = true;
      config.llm.apiFormat = 'openai';
      config.llm.endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      config.llm.model = 'llama-3.3-70b-versatile';
      config.llm.apiKey = 'test-key';
      configManager.save();
    });
    await spyOnClipboardCopies(page);

    await page.click('#recordButton');
    await page.waitForTimeout(300);
    await page.click('#recordButton', { force: true });

    await page.waitForFunction(() => window.__copied.length > 0, null, { timeout: 10000 });

    const state = await page.evaluate(() => ({
      copied: window.__copied,
      currentText: window.app.currentText,
      processedText: window.app.processedText
    }));

    expect(state.processedText).toBe('Mocked AI output.');
    expect(state.copied).toEqual([state.processedText]);

    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Mocked AI output.');
  });

  test('stripReasoning removes <think> blocks from LLM output', async ({ page }) => {
    const samples = [
      ['<think>\nLet me think...\n</think>\nHello world', 'Hello world'],
      ['<think>step1</think>middle<think>step2</think>end', 'middleend'],
      ['no thinking here', 'no thinking here'],
      ['', ''],
      [null, '']
    ];
    for (const [input, expected] of samples) {
      const result = await page.evaluate(value => APIHelper.stripReasoning(value), input);
      expect(result).toBe(expected);
    }
  });

  test('model discovery populates dropdowns', async ({ page }) => {
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    await page.click('#discover-whisper-models');
    await expect(page.locator('#whisper-model option')).toHaveCount(4, { timeout: 5000 }); // placeholder + 2 discovered + Custom
    const opts = await page.locator('#whisper-model option').allTextContents();
    expect(opts.join(' ')).toContain('qwen3-asr');
    expect(opts.join(' ')).toContain('Custom');
    await page.click('.settings-tab[data-tab="formatting"]');
    await page.selectOption('#llm-format', 'openai');
    await page.fill('#llm-endpoint', 'https://api.groq.com/openai/v1/chat/completions');
    await page.click('#discover-llm-models');
    await expect(page.locator('#llm-model option')).toHaveCount(4, { timeout: 5000 });
  });

  test('empty recording shows friendly microphone error', async ({ page }) => {
    await page.reload();
    await page.waitForTimeout(500);

    // Override MediaRecorder after the reload so the init-script mock does not replace it
    await page.evaluate(() => {
      window.MediaRecorder = class EmptyRecorder {
        constructor() { this.state = 'inactive'; }
        start() {
          this.state = 'recording';
          setTimeout(() => this.ondataavailable({ data: new Blob([], { type: 'audio/webm' }) }), 50);
        }
        stop() {
          this.state = 'inactive';
          setTimeout(() => this.onstop(), 50);
        }
        static isTypeSupported() { return true; }
      };
    });

    await page.click('#recordButton');
    await page.waitForTimeout(300);
    await page.click('#recordButton', { force: true });
    await page.waitForTimeout(500);

    const content = await page.textContent('#contentBox');
    expect(content).toMatch(/No audio captured/i);
  });

  test('Custom model option toggles manual entry input', async ({ page }) => {
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    await page.selectOption('#whisper-format', 'openai');
    await page.fill('#whisper-endpoint', 'https://api.example.com/v1/audio/transcriptions');

    // Discover populates and adds Custom option
    await page.click('#discover-whisper-models');
    await page.waitForTimeout(800);
    const voiceOpts = await page.locator('#whisper-model option').allTextContents();
    expect(voiceOpts.join(' ')).toContain('Custom');
    expect(await page.inputValue('#whisper-model')).not.toBe('__custom__');
    await expect(page.locator('#whisper-model-custom')).toBeHidden();

    // Pick Custom → input appears
    await page.selectOption('#whisper-model', '__custom__');
    await expect(page.locator('#whisper-model-custom')).toBeVisible();

    // Type a custom value and save
    await page.fill('#whisper-model-custom', 'my-finetuned-whisper');
    await page.click('#saveConfig');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('whisper-recorder-config')).whisper);
    expect(saved.model).toBe('my-finetuned-whisper');

    // Reopen settings → custom value is shown selected, Custom option present
    await page.click('#closeSettings');
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    const reopenSelected = await page.evaluate(() => document.getElementById('whisper-model').value);
    expect(reopenSelected).toBe('my-finetuned-whisper');
    await expect(page.locator('#whisper-model-custom')).toBeHidden();

    // Rediscovering keeps the saved non-empty custom model selected
    await page.click('#discover-whisper-models');
    await page.waitForTimeout(800);
    expect(await page.inputValue('#whisper-model')).toBe('my-finetuned-whisper');
    await expect(page.locator('#whisper-model-custom')).toBeHidden();
  });

  test('typed-but-unsaved custom model survives Discover', async ({ page }) => {
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    await page.selectOption('#whisper-format', 'openai');
    await page.fill('#whisper-endpoint', 'https://api.example.com/v1/audio/transcriptions');

    await page.selectOption('#whisper-model', '__custom__');
    await page.fill('#whisper-model-custom', 'pending-custom-model');
    await page.click('#discover-whisper-models');
    await page.waitForTimeout(800);

    await expect(page.locator('#whisper-model')).toHaveValue('__custom__');
    await expect(page.locator('#whisper-model-custom')).toBeVisible();
    await expect(page.locator('#whisper-model-custom')).toHaveValue('pending-custom-model');
  });

  test('reuse API from voice derives LLM endpoint from whisper', async ({ page }) => {
    await page.click('#settingsToggle');
    await page.click('.settings-tab[data-tab="voice"]');
    await page.selectOption('#whisper-format', 'openai');
    await page.fill('#whisper-endpoint', 'https://api.example.com/v1/audio/transcriptions');
    await page.fill('#whisper-key', 'shared-key');

    await page.click('.settings-tab[data-tab="formatting"]');
    await page.check('#llm-reuse-from-whisper');
    await expect(page.locator('#llm-api-fields')).toBeHidden();
    await expect(page.locator('#llm-reuse-info')).toBeVisible();
    await expect(page.locator('#llm-reuse-endpoint')).toHaveText('https://api.example.com/v1/chat/completions');
    await expect(page.locator('#llm-reuse-format')).toHaveText('openai');

    await page.click('#saveConfig');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('whisper-recorder-config')).llm);
    expect(saved.reuseFromWhisper).toBe(true);
    expect(saved.endpoint).toBe('https://api.example.com/v1/chat/completions');
    expect(saved.apiFormat).toBe('openai');
    expect(saved.apiKey).toBe('shared-key');

    await page.uncheck('#llm-reuse-from-whisper');
    await expect(page.locator('#llm-api-fields')).toBeVisible();
    await expect(page.locator('#llm-reuse-info')).toBeHidden();
  });

  test('Material Icons are vendored locally and referenced with relative paths', async () => {
    const root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(css).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(sw).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);

    const faces = [...css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)].map(m => m[1]);
    const materialFace = faces.find(block => /font-family\s*:\s*['"]?Material Icons['"]?/i.test(block));
    expect(materialFace, 'expected an @font-face for Material Icons').toBeTruthy();
    const urlMatch = materialFace.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
    expect(urlMatch, 'expected @font-face src url()').toBeTruthy();
    const fontUrl = urlMatch[2];
    expect(fontUrl).not.toMatch(/^https?:\/\//i);
    expect(fontUrl).toMatch(/\.woff2(?:[?#].*)?$/i);

    const fontPath = path.resolve(root, 'css', fontUrl.replace(/[?#].*$/, ''));
    expect(fs.existsSync(fontPath), `font file missing: ${fontPath}`).toBe(true);
    expect(fs.statSync(fontPath).size).toBeGreaterThan(1000);
    const fontDirFiles = fs.readdirSync(path.dirname(fontPath));
    expect(fontDirFiles.some(name => /licen[cs]e|ofl/i.test(name))).toBe(true);
    expect(fs.existsSync(path.join(root, 'package.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'package-lock.json'))).toBe(false);

    expect(css).toMatch(/\.material-icons\s*\{[^}]*font-family\s*:\s*['"]Material Icons['"]/s);
    expect(css).toMatch(/\.material-icons\s*\{[^}]*font-feature-settings\s*:\s*['"]liga['"]/s);

    const cacheNameMatch = sw.match(/const CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
    expect(cacheNameMatch).toBeTruthy();
    const version = parseFloat(cacheNameMatch[1].replace(/^.*-v/, ''));
    expect(version).toBeGreaterThan(3.23);

    const urlsBlockMatch = sw.match(/const urlsToCache\s*=\s*\[([\s\S]*?)\]/);
    expect(urlsBlockMatch).toBeTruthy();
    const urls = [...urlsBlockMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const entry of urls) {
      expect(entry.startsWith('./'), `cache entry should be relative: ${entry}`).toBe(true);
      expect(entry).not.toMatch(/^https?:\/\//i);
    }
    const relativeFont = './' + path.relative(root, fontPath).split(path.sep).join('/');
    expect(urls).toContain(relativeFont);
    expect(urls).toContain('./css/styles.css');
    expect(sw).toMatch(/cache\s*:\s*['"]reload['"]/);
  });

  test('all icon names used by the app render from the local Material Icons font', async ({ page }) => {
    const iconNames = [
      'auto_fix_high', 'check_circle', 'close', 'cloud_done', 'code', 'content_copy',
      'download', 'edit_note', 'error', 'expand_more', 'help_outline', 'info', 'mic',
      'psychology', 'record_voice_over', 'refresh', 'restore', 'save', 'settings',
      'stop', 'sync', 'tune', 'upload'
    ];
    const results = await page.evaluate(async names => {
      await document.fonts.load('24px "Material Icons"', names.join(' '));
      await document.fonts.ready;
      const container = document.createElement('div');
      container.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;';
      document.body.appendChild(container);
      const measurements = [];
      for (const name of names) {
        const span = document.createElement('span');
        span.className = 'material-icons';
        span.style.fontSize = '24px';
        span.textContent = name;
        container.appendChild(span);
        const rect = span.getBoundingClientRect();
        measurements.push({
          name,
          width: rect.width,
          height: rect.height,
          fontCheck: document.fonts.check('24px "Material Icons"', name),
          family: getComputedStyle(span).fontFamily
        });
      }
      container.remove();
      return measurements;
    }, iconNames);

    for (const item of results) {
      expect(item.family, `icon ${item.name} should use Material Icons`).toContain('Material Icons');
      expect(item.fontCheck, `font check failed for ${item.name}`).toBe(true);
      expect(item.width, `icon ${item.name} should render as one glyph`).toBeGreaterThan(0);
      expect(item.width, `icon ${item.name} should render as one glyph`).toBeLessThanOrEqual(24 * 1.2);
    }
  });

  test('service worker caches the local font and app opens offline with icons', async ({ page }) => {
    const context = page.context();

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => {
          const onChange = () => {
            if (navigator.serviceWorker.controller) {
              navigator.serviceWorker.removeEventListener('controllerchange', onChange);
              resolve();
            }
          };
          navigator.serviceWorker.addEventListener('controllerchange', onChange);
          if (navigator.serviceWorker.controller) onChange();
        });
      }
    });

    const cacheInfo = await page.evaluate(async () => {
      const keys = await caches.keys();
      const oldName = 'whisper-recorder-ui-v3.23';
      const newName = keys.find(key => /^whisper-recorder-ui-v/.test(key) && key !== oldName);
      if (!newName) return { keys, newName: null };
      const cache = await caches.open(newName);
      const toUrl = rel => new URL(rel, document.baseURI).href;
      const [indexResp, cssResp, fontResp] = await Promise.all([
        cache.match(toUrl('./index.html')),
        cache.match(toUrl('./css/styles.css')),
        cache.match(toUrl('./assets/fonts/material-icons/material-icons.woff2'))
      ]);
      const fontBytes = fontResp ? (await fontResp.arrayBuffer()).byteLength : 0;
      return {
        keys,
        newName,
        hasIndex: !!indexResp,
        hasCss: !!cssResp,
        hasFont: !!fontResp,
        fontBytes
      };
    });

    expect(cacheInfo.keys).not.toContain('whisper-recorder-ui-v3.23');
    expect(cacheInfo.newName).toBeTruthy();
    expect(cacheInfo.hasIndex).toBe(true);
    expect(cacheInfo.hasCss).toBe(true);
    expect(cacheInfo.hasFont).toBe(true);
    expect(cacheInfo.fontBytes).toBeGreaterThan(1000);

    // In Chromium, context.setOffline(true) does not block a service worker's own
    // network fetches. Disable fetch inside the active worker as well so the reload
    // can only succeed if the page and its CSS/font come from the service worker cache.
    const swWorker = context.serviceWorkers().find(worker => worker.url().includes('/sw.js'));
    expect(swWorker, 'expected an active service worker').toBeTruthy();
    await swWorker.evaluate(() => {
      self.fetch = () => Promise.reject(new TypeError('Network disabled by test'));
    });

    const client = await context.newCDPSession(page);
    await client.send('Network.clearBrowserCache');
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'load' });
      const fontState = await page.evaluate(async () => {
        await document.fonts.load('24px "Material Icons"', 'mic');
        await document.fonts.ready;
        const faces = Array.from(document.fonts).map(face => ({
          family: String(face.family).replace(/^['"]|['"]$/g, ''),
          status: face.status
        }));
        const span = document.querySelector('#recordButton .material-icons');
        const style = getComputedStyle(span);
        const rect = span.getBoundingClientRect();
        return {
          faces,
          loadedFace: faces.find(face => face.family === 'Material Icons' && face.status === 'loaded') || null,
          check: document.fonts.check('24px "Material Icons"', 'mic'),
          text: span.textContent.trim(),
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize),
          width: rect.width
        };
      });

      expect(fontState.faces.some(face => face.family === 'Material Icons')).toBe(true);
      expect(fontState.loadedFace).toBeTruthy();
      expect(fontState.check).toBe(true);
      expect(fontState.fontFamily).toContain('Material Icons');
      expect(fontState.text).toBe('mic');
      expect(fontState.width).toBeGreaterThan(0);
      expect(fontState.width).toBeLessThanOrEqual(fontState.fontSize * 1.2);
    } finally {
      await context.setOffline(false);
    }
  });

  test('existing installation migrates from the old cache without mixing stale assets', async ({ browser }) => {
    const root = path.join(__dirname, '..');
    const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
    const faceBlock = [...css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)]
      .map(m => m[1])
      .find(block => /font-family\s*:\s*['"]?Material Icons['"]?/i.test(block));
    expect(faceBlock).toBeTruthy();
    const faceUrl = faceBlock.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i)[2];
    const fontRelative = path.posix.normalize(path.posix.join('css', faceUrl.replace(/[?#].*$/, '')));
    const fontPathname = '/' + fontRelative.replace(/^\.\//, '').replace(/^\.\.\//, '');

    const context = await browser.newContext();
    watchForForbiddenFontRequests(context);
    const page = await context.newPage();
    try {
      // Prime the browser HTTP cache with stale index/CSS content if the browser
      // caches fulfilled responses; the worker install must bypass it.
      await context.route('**/index.html', route => route.fulfill({
        status: 200,
        contentType: 'text/html',
        headers: { 'Cache-Control': 'public, max-age=86400' },
        body: '<!doctype html><link rel="stylesheet" href="css/styles.css"><p>OLD-HTTP-INDEX-MARKER</p>'
      }));
      await context.route('**/css/styles.css', route => route.fulfill({
        status: 200,
        contentType: 'text/css',
        headers: { 'Cache-Control': 'public, max-age=86400' },
        body: '/* OLD-HTTP-CSS-MARKER */'
      }));
      await page.goto('http://localhost:8080/index.html');
      expect(await page.textContent('body')).toContain('OLD-HTTP-INDEX-MARKER');
      await context.unroute('**/index.html');
      await context.unroute('**/css/styles.css');

      await page.evaluate(async () => {
        const oldCache = await caches.open('whisper-recorder-ui-v3.23');
        const htmlHeaders = { 'Content-Type': 'text/html' };
        await oldCache.put(
          new Request(new URL('/', location.origin)),
          new Response('<!doctype html>OLD-INDEX-MARKER', { headers: htmlHeaders })
        );
        await oldCache.put(
          new Request(new URL('/index.html', location.origin)),
          new Response('<!doctype html>OLD-INDEX-MARKER', { headers: htmlHeaders })
        );
        await oldCache.put(
          new Request(new URL('/css/styles.css', location.origin)),
          new Response('/* OLD-CSS-MARKER */', { headers: { 'Content-Type': 'text/css' } })
        );
        const otherAppCache = await caches.open('other-app-cache-v1');
        await otherAppCache.put(
          new Request(new URL('/other-app.txt', location.origin)),
          new Response('OTHER-APP-MARKER')
        );
      });

      await page.goto('http://localhost:8080/?migration=1');
      await page.waitForFunction(async () => {
        await navigator.serviceWorker.ready;
        return !!navigator.serviceWorker.controller;
      });
      await page.waitForFunction(async () => {
        const keys = await caches.keys();
        return !keys.includes('whisper-recorder-ui-v3.23') &&
          keys.some(key => /^whisper-recorder-ui-v/.test(key) && key !== 'whisper-recorder-ui-v3.23');
      });

      const state = await page.evaluate(async fontPathname => {
        const keys = await caches.keys();
        const oldName = 'whisper-recorder-ui-v3.23';
        const newName = keys.find(key => /^whisper-recorder-ui-v/.test(key) && key !== oldName);
        const cache = newName ? await caches.open(newName) : null;
        const abs = p => new URL(p, location.origin).href;
        const entries = cache ? (await cache.keys()).map(request => new URL(request.url).pathname) : [];
        const indexResp = cache ? await cache.match(abs('/index.html')) : null;
        const cssResp = cache ? await cache.match(abs('/css/styles.css')) : null;
        const fontResp = cache ? await cache.match(abs(fontPathname)) : null;
        const indexText = indexResp ? await indexResp.text() : '';
        const cssText = cssResp ? await cssResp.text() : '';
        const fontBytes = fontResp ? (await fontResp.arrayBuffer()).byteLength : 0;
        const otherCache = await caches.open('other-app-cache-v1');
        const otherResp = await otherCache.match(abs('/other-app.txt'));
        const otherMarker = otherResp ? await otherResp.text() : null;
        const fetchedCssResp = await fetch('./css/styles.css');
        const fetchedCss = await fetchedCssResp.text();
        return {
          keys,
          newName,
          entries,
          indexText,
          cssText,
          fontBytes,
          otherMarker,
          fetchedCss,
          bodyHtml: document.documentElement.outerHTML
        };
      }, fontPathname);

      expect(state.keys).not.toContain('whisper-recorder-ui-v3.23');
      expect(state.keys).toContain('other-app-cache-v1');
      expect(state.otherMarker).toBe('OTHER-APP-MARKER');
      expect(state.newName).toBeTruthy();
      expect(state.entries).toEqual(expect.arrayContaining([
        '/index.html',
        '/css/styles.css',
        fontPathname
      ]));
      expect(state.indexText).not.toContain('OLD-INDEX-MARKER');
      expect(state.indexText).not.toContain('OLD-HTTP-INDEX-MARKER');
      expect(state.cssText).not.toContain('OLD-CSS-MARKER');
      expect(state.cssText).not.toContain('OLD-HTTP-CSS-MARKER');
      expect(state.cssText).toMatch(/Material Icons/);
      expect(state.fontBytes).toBeGreaterThan(1000);
      expect(state.bodyHtml).not.toContain('OLD-INDEX-MARKER');
      expect(state.bodyHtml).not.toContain('OLD-HTTP-INDEX-MARKER');
      expect(state.fetchedCss).not.toContain('OLD-CSS-MARKER');
      expect(state.fetchedCss).not.toContain('OLD-HTTP-CSS-MARKER');
      expect(state.fetchedCss).toMatch(/Material Icons/);
    } finally {
      await context.close();
    }
  });
});
