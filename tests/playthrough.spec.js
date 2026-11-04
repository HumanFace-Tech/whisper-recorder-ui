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

  test('stripReasoning removes <think> blocks from LLM output', async () => {
    const samples = [
      ['<think>\nLet me think...\n</think>\nHello world', 'Hello world'],
      ['<think>step1</think>middle<think>step2</think>end', 'middleend'],
      ['no thinking here', 'no thinking here'],
      ['', ''],
      [null, '']
    ];
    for (const [input, expected] of samples) {
      expect(APIHelper.stripReasoning(input)).toBe(expected);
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
    // Override MediaRecorder with one that fires ondataavailable with an empty Blob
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
    await page.reload();
    await page.waitForTimeout(500);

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
});
