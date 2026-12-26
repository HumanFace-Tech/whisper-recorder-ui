// Settings panel management with improved UX

const PRESETS = {
  'groq-everywhere': {
    name: 'Groq Everywhere',
    description: 'Use Groq for both transcription and text processing',
    config: {
      whisper: {
        endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
        apiFormat: 'openai',
        model: 'whisper-large-v3',
        apiKey: '', // User needs to fill this in
        prompt: 'Technical discussion. Use proper punctuation and capitalization.'
      },
      llm: {
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiFormat: 'openai',
        model: 'openai/gpt-oss-20b',
        apiKey: '', // User needs to fill this in
        enabled: true,
        temperature: 0.3,
        systemPrompt: DEFAULT_CONFIG.llm.systemPrompt
      }
    }
  },
  'openai-combo': {
    name: 'OpenAI Combo',
    description: 'Use OpenAI for both transcription and text processing',
    config: {
      whisper: {
        endpoint: 'https://api.openai.com/v1/audio/transcriptions',
        apiFormat: 'openai',
        model: 'whisper-1',
        apiKey: '', // User needs to fill this in
        prompt: 'Technical discussion. Use proper punctuation and capitalization.'
      },
      llm: {
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiFormat: 'openai',
        model: 'gpt-4o-mini',
        apiKey: '', // User needs to fill this in
        enabled: true,
        temperature: 0.5,
        systemPrompt: DEFAULT_CONFIG.llm.systemPrompt
      }
    }
  },
  'local-setup': {
    name: 'Local Setup',
    description: 'Use local Whisper and Ollama for privacy',
    config: {
      whisper: {
        endpoint: '/asr',
        apiFormat: 'local',
        model: 'whisper-large-v3-turbo',
        apiKey: '' // Not needed for local
      },
      llm: {
        endpoint: 'http://localhost:11434/api/generate',
        apiFormat: 'ollama',
        model: 'qwen2.5-coder:14b',
        apiKey: '', // Not needed for local
        enabled: true,
        temperature: 0.3,
        systemPrompt: DEFAULT_CONFIG.llm.systemPrompt
      }
    }
  }
};

class SettingsManager {
  constructor() {
    this.panel = document.getElementById('settingsPanel');
    this.content = document.getElementById('settingsContent');
    this.isOpen = false;
    this.activeTab = 'general';
    
    this.initializeEventListeners();
    this.renderSettings();
  }

  initializeEventListeners() {
    // Toggle settings
    document.getElementById('settingsToggle').addEventListener('click', () => {
      this.toggle();
    });

    // Close settings
    document.getElementById('closeSettings').addEventListener('click', () => {
      this.close();
    });

    // Click outside to close
    this.panel.addEventListener('click', (e) => {
      if (e.target === this.panel) {
        this.close();
      }
    });

    // Escape key to close
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });

    // Save configuration
    document.getElementById('saveConfig').addEventListener('click', () => {
      this.saveConfiguration();
    });

    // Export configuration
    document.getElementById('exportConfig').addEventListener('click', () => {
      this.exportConfiguration();
    });

    // Import configuration
    document.getElementById('importConfig').addEventListener('click', () => {
      this.importConfiguration();
    });

    // Reset configuration
    document.getElementById('resetConfig').addEventListener('click', () => {
      this.resetConfiguration();
    });

    // File input for import
    document.getElementById('configFileInput').addEventListener('change', (e) => {
      this.handleFileImport(e);
    });
  }

  open() {
    this.isOpen = true;
    this.panel.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    
    // Render settings with current config values
    this.renderSettings();
    
    // Focus trap
    const firstInput = this.content.querySelector('input, select, textarea');
    if (firstInput) {
      setTimeout(() => firstInput.focus(), 100);
    }
  }

  close() {
    this.isOpen = false;
    this.panel.classList.add('hidden');
    document.body.style.overflow = '';
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  renderSettings() {
    const config = configManager.config;
    
    this.content.innerHTML = `
      <div class="settings-tabs">
        <button class="settings-tab ${this.activeTab === 'general' ? 'active' : ''}" data-tab="general">
          <span class="material-icons">settings</span>
          General
        </button>
        <button class="settings-tab ${this.activeTab === 'voice' ? 'active' : ''}" data-tab="voice">
          <span class="material-icons">record_voice_over</span>
          Voice
        </button>
        <button class="settings-tab ${this.activeTab === 'formatting' ? 'active' : ''}" data-tab="formatting">
          <span class="material-icons">auto_fix_high</span>
          Formatting
        </button>
        <a href="https://github.com/HumanFace-Tech/whisper-recorder-ui" target="_blank" rel="noopener noreferrer" class="settings-tab-link">
          <span class="material-icons">code</span>
          Source
        </a>
      </div>
      
      <div class="settings-tab-content ${this.activeTab === 'general' ? 'active' : ''}" data-content="general">
        ${this.renderGeneralTab()}
      </div>
      
      <div class="settings-tab-content ${this.activeTab === 'voice' ? 'active' : ''}" data-content="voice">
        ${this.renderVoiceTab(config.whisper)}
      </div>
      
      <div class="settings-tab-content ${this.activeTab === 'formatting' ? 'active' : ''}" data-content="formatting">
        ${this.renderFormattingTab(config.llm, config.whisper)}
      </div>
    `;

    // Add event listeners for dynamic form updates
    this.addFormEventListeners();
  }

  renderGeneralTab() {
    return `
      <div class="settings-group">
        <div class="settings-group-header">
          <h3 class="settings-group-title">
            <span class="material-icons">tune</span>
            Quick Setup Presets
          </h3>
        </div>
        <div class="settings-group-content">
          <p style="margin-bottom: var(--spacing-md); color: var(--text-muted);">
            Choose a preset to quickly configure both voice transcription and text formatting services.
          </p>
          <div class="preset-selector">
            ${Object.entries(PRESETS).map(([key, preset]) => `
              <button class="preset-btn" data-preset="${key}">
                <strong>${preset.name}</strong><br>
                <small style="opacity: 0.8;">${preset.description}</small>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
      
      <div class="settings-group">
        <div class="settings-group-header">
          <h3 class="settings-group-title">
            <span class="material-icons">info</span>
            App Information
          </h3>
        </div>
        <div class="settings-group-content">
          <p><strong>Voice to Text Processor</strong></p>
          <p style="color: var(--text-muted); margin: var(--spacing-sm) 0;">
            A simple, privacy-focused app for recording voice and processing it with AI.
          </p>
          <p style="font-size: 0.9rem; color: var(--text-muted);">
            💡 <strong>Tip:</strong> Use Space bar to start/stop recording<br>
            🔒 <strong>Privacy:</strong> Use local presets to keep your data private<br>
            📱 <strong>PWA:</strong> Install this app on your device for better experience
          </p>
        </div>
      </div>
    `;
  }

  renderVoiceTab(whisper) {
    return `
      <div class="settings-group">
        <div class="settings-group-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <h3 class="settings-group-title">
            <span class="material-icons">record_voice_over</span>
            Whisper Transcription
          </h3>
          <span class="material-icons settings-group-toggle">expand_more</span>
        </div>
        <div class="settings-group-content">
          <div class="form-row">
            <label for="whisper-format">API Format</label>
            <select id="whisper-format">
              <option value="local" ${whisper.apiFormat === 'local' ? 'selected' : ''}>
                Local Whisper (ahmetoner/whisper-asr-webservice)
              </option>
              <option value="openai" ${whisper.apiFormat === 'openai' ? 'selected' : ''}>
                OpenAI/Groq Compatible
              </option>
            </select>
          </div>

          <div class="form-row">
            <label for="whisper-endpoint">API Endpoint</label>
            <input type="text" id="whisper-endpoint" value="${whisper.endpoint}"
                   placeholder="http://localhost:9100/asr">
          </div>

          <div class="form-row">
            <label for="whisper-key">API Key</label>
            <input type="password" id="whisper-key" value="${whisper.apiKey}"
                   placeholder="Leave empty for local services">
          </div>

          <div class="form-row">
            <label for="whisper-model">Model
              <button class="btn btn-secondary btn-sm discover-btn" id="discover-whisper-models" type="button">
                <span class="material-icons">refresh</span> Discover
              </button>
            </label>
            <select id="whisper-model">
              ${whisper.model
                ? `<option value="${whisper.model}" selected>${whisper.model} (current)</option>`
                : '<option value="__custom__" selected>✏️ Custom model…</option>'}
              ${whisper.model ? '<option value="__custom__">✏️ Custom model…</option>' : ''}
            </select>
            <input type="text" id="whisper-model-custom" class="${whisper.model ? 'hidden' : ''}" value="${whisper.model}" placeholder="e.g. whisper-large-v3-turbo">
            <div class="form-hint model-fallback hidden">Discovery failed or empty — enter the model name manually.</div>
            <div class="form-hint">Servers like llama-swap return all model types in one list — pick an ASR/transcription model here.</div>
          </div>

          <div class="form-row">
            <label for="whisper-language">Language
              <span style="font-size: 0.85em; color: var(--text-muted); font-weight: normal;">
                ISO-639-1 code that locks the model to a single language
              </span>
            </label>
            <input type="text" id="whisper-language" value="${whisper.language || 'en'}"
                   placeholder="en" maxlength="10" style="text-transform: lowercase;">
            <div class="form-hint">
              Default <code>en</code>. Leave empty for server-side auto-detect. Works with <strong>Qwen3-ASR</strong> (locks to one language — fixes the bilingual-mixing bug on noisy audio), Whisper, and Groq. Common codes: <code>en</code>, <code>zh</code>, <code>zh_TW</code>, <code>de</code>, <code>es</code>, <code>fr</code>, <code>it</code>, <code>ja</code>, <code>ko</code>, <code>pt</code>, <code>ru</code>, <code>nl</code>, <code>sv</code>, <code>fi</code>, <code>pl</code>, <code>cs</code>, <code>fa</code>, <code>el</code>, <code>hi</code>, <code>ms</code>, <code>tr</code>, <code>th</code>, <code>vi</code>.
            </div>
          </div>

          <div class="form-row">
            <label for="whisper-prompt">
              Transcription Prompt (Optional)
              <span style="font-size: 0.85em; color: var(--text-muted); font-weight: normal;">
                Guide transcription with context, proper nouns, or style
              </span>
            </label>
            <textarea id="whisper-prompt" rows="3"
                      placeholder="Examples:&#10;• Meeting with Sarah Chen about the Kubernetes project.&#10;• Technical discussion. Proper punctuation and capitalization.&#10;• Company names: OpenAI, HumanFace Tech, WhisperBot">${whisper.prompt || ''}</textarea>
            <small style="color: var(--text-muted); font-size: 0.85em; margin-top: 4px; display: block;">
              💡 Tip: Include names, technical terms, or an example sentence with desired punctuation style
            </small>
          </div>

          <div class="form-row">
            <button class="btn btn-secondary btn-sm test-connection-btn" id="test-whisper-connection" type="button">
              <span class="material-icons">cloud_done</span>
              Test Connection
            </button>
          </div>
        </div>
      </div>
      
      <div class="settings-group collapsed">
        <div class="settings-group-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <h3 class="settings-group-title">
            <span class="material-icons">help_outline</span>
            Transcription Help
          </h3>
          <span class="material-icons settings-group-toggle">expand_more</span>
        </div>
        <div class="settings-group-content">
          <div style="font-size: 0.9rem; color: var(--text-muted); line-height: 1.5;">
            <p><strong>Local Whisper:</strong></p>
            <ul style="margin: 8px 0; padding-left: 20px;">
              <li>Use <code>/asr</code> or <code>http://localhost:9100/asr</code></li>
              <li>No API key required</li>
              <li>Complete privacy - data never leaves your device</li>
            </ul>
            
            <p><strong>Cloud Services:</strong></p>
            <ul style="margin: 8px 0; padding-left: 20px;">
              <li><strong>OpenAI:</strong> <code>https://api.openai.com/v1/audio/transcriptions</code></li>
              <li><strong>Groq:</strong> <code>https://api.groq.com/openai/v1/audio/transcriptions</code></li>
              <li>API key required for cloud services</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  deriveLlmFromWhisper(whisper) {
    if (!whisper || !whisper.endpoint) return null;
    let endpoint;
    if (whisper.apiFormat === 'openai') {
      const base = whisper.endpoint.replace(/\/audio\/transcriptions\/?$/, '');
      endpoint = `${base.replace(/\/$/, '')}/chat/completions`;
    } else if (whisper.apiFormat === 'local') {
      const base = whisper.endpoint.replace(/\/asr\/?$/, '');
      endpoint = `${base.replace(/\/$/, '')}/v1/chat/completions`;
    } else {
      endpoint = whisper.endpoint;
    }
    return { endpoint, apiFormat: whisper.apiFormat, apiKey: whisper.apiKey || '' };
  }

  renderFormattingTab(llm, whisper) {
    const reuseOn = !!llm.reuseFromWhisper;
    const derived = this.deriveLlmFromWhisper(whisper);
    return `
      <div class="settings-group">
        <div class="settings-group-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <h3 class="settings-group-title">
            <span class="material-icons">psychology</span>
            LLM Processing
          </h3>
          <span class="material-icons settings-group-toggle">expand_more</span>
        </div>
        <div class="settings-group-content">
          <div class="form-row">
            <label class="checkbox-label">
              <input type="checkbox" id="llm-reuse-from-whisper" ${reuseOn ? 'checked' : ''}>
              <span>Reuse API from VOICE</span>
            </label>
            <div class="form-hint">When enabled, the LLM uses the same backend and credentials as the Voice tab — useful for llama-swap and other unified OpenAI-compatible servers.</div>
          </div>

          <div id="llm-api-fields" ${reuseOn ? 'style="display:none"' : ''}>
            <div class="form-row">
              <label for="llm-format">API Format</label>
              <select id="llm-format">
                <option value="ollama" ${llm.apiFormat === 'ollama' ? 'selected' : ''}>
                  Ollama (Local)
                </option>
                <option value="openai" ${llm.apiFormat === 'openai' ? 'selected' : ''}>
                  OpenAI/Groq Compatible
                </option>
                <option value="custom" ${llm.apiFormat === 'custom' ? 'selected' : ''}>
                  Custom API
                </option>
              </select>
            </div>

            <div class="form-row">
              <label for="llm-endpoint">API Endpoint</label>
              <input type="text" id="llm-endpoint" value="${llm.endpoint}"
                     placeholder="http://localhost:1234/v1/chat/completions">
            </div>

            <div class="form-row">
              <label for="llm-key">API Key</label>
              <input type="password" id="llm-key" value="${llm.apiKey}"
                     placeholder="Leave empty for local services">
            </div>
          </div>

          <div class="form-row llm-reuse-info" id="llm-reuse-info" ${reuseOn ? '' : 'style="display:none"'}>
            <div class="form-hint">
              Using <strong>VOICE</strong> settings →
              <code id="llm-reuse-endpoint">${derived ? derived.endpoint : ''}</code>
              <br>
              <small>Format: <span id="llm-reuse-format">${derived ? derived.apiFormat : ''}</span></small>
            </div>
          </div>

          <div class="form-row">
            <label for="llm-model">Model
              <button class="btn btn-secondary btn-sm discover-btn" id="discover-llm-models" type="button">
                <span class="material-icons">refresh</span> Discover
              </button>
            </label>
            <select id="llm-model">
              ${llm.model
                ? `<option value="${llm.model}" selected>${llm.model} (current)</option>`
                : '<option value="__custom__" selected>✏️ Custom model…</option>'}
              ${llm.model ? '<option value="__custom__">✏️ Custom model…</option>' : ''}
            </select>
            <input type="text" id="llm-model-custom" class="${llm.model ? 'hidden' : ''}" value="${llm.model}" placeholder="e.g. gpt-4o-mini">
            <div class="form-hint model-fallback hidden">Discovery failed or empty — enter the model name manually.</div>
            <div class="form-hint">Servers like llama-swap return all model types in one list — pick a text-generation model here.</div>
          </div>

          <div class="form-row">
            <label for="llm-temperature">Temperature</label>
            <input type="range" id="llm-temperature" min="0" max="2" step="0.1" 
                    value="${llm.temperature || 0.7}">
            <span class="range-value">${llm.temperature || 0.7}</span>
          </div>

          <div class="form-row">
            <label for="llm-max-completion-tokens">Max Completion Tokens</label>
            <input type="range" id="llm-max-completion-tokens" min="256" max="131072" step="256" 
                    value="${llm.maxCompletionTokens || 8192}">
            <span class="range-value">${llm.maxCompletionTokens || 8192}</span>
          </div>

          <div class="form-row">
            <button class="btn btn-secondary btn-sm test-connection-btn" id="test-llm-connection" type="button">
              <span class="material-icons">cloud_done</span>
              Test Connection
            </button>
          </div>
        </div>

      </div>

      <div class="settings-group collapsed">
        <div class="settings-group-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <h3 class="settings-group-title">
            <span class="material-icons">edit_note</span>
            Text Processing
          </h3>
          <span class="material-icons settings-group-toggle">expand_more</span>
        </div>
        <div class="settings-group-content">
          <div class="form-row">
            <label for="llm-prompt">Custom Prompt</label>
            <textarea id="llm-prompt" rows="4" 
                      placeholder="Improve and format the following transcribed text...">${llm.systemPrompt || DEFAULT_CONFIG.llm.systemPrompt}</textarea>
            <div class="form-hint">Instructions for how the LLM should process your transcriptions</div>
          </div>

          <div class="form-row">
            <label class="checkbox-label">
              <input type="checkbox" id="llm-enabled" ${llm.enabled ? 'checked' : ''}>
              <span>Enable LLM text processing</span>
            </label>
            <div class="form-hint">When enabled, transcriptions will be sent to the LLM for improvement</div>
          </div>

          <div class="form-row">
            <label class="checkbox-label">
              <input type="checkbox" id="llm-strip-reasoning" ${llm.stripReasoning !== false ? 'checked' : ''}>
              <span>Strip model reasoning</span>
            </label>
            <div class="form-hint">Remove <code>&lt;think&gt;...&lt;/think&gt;</code> blocks emitted by reasoning models (qwen3, deepseek-r1, o1, etc.)</div>
          </div>
        </div>
      </div>

      <div class="settings-group collapsed">
        <div class="settings-group-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <h3 class="settings-group-title">
            <span class="material-icons">help_outline</span>
            Processing Help
          </h3>
          <span class="material-icons settings-group-toggle">expand_more</span>
        </div>
        <div class="settings-group-content">
          <div style="font-size: 0.9rem; color: var(--text-muted); line-height: 1.5;">
            <p><strong>Local LLM:</strong></p>
            <ul style="margin: 8px 0; padding-left: 20px;">
              <li>Use <code>http://localhost:1234/v1/chat/completions</code></li>
              <li>No API key required</li>
              <li>Complete privacy - data never leaves your device</li>
            </ul>
            
            <p><strong>Cloud Services:</strong></p>
            <ul style="margin: 8px 0; padding-left: 20px;">
              <li><strong>OpenAI:</strong> <code>https://api.openai.com/v1/chat/completions</code></li>
              <li><strong>Groq:</strong> <code>https://api.groq.com/openai/v1/chat/completions</code></li>
              <li>API key required for cloud services</li>
            </ul>
            
            <p><strong>Temperature:</strong> Lower = more focused, Higher = more creative</p>
          </div>
        </div>
      </div>
    `;
  }

  addFormEventListeners() {
    // Tab switching functionality
    const tabs = this.content.querySelectorAll('.settings-tab');
    tabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        const tabName = e.currentTarget.dataset.tab;
        this.switchTab(tabName);
      });
    });

    // Preset selector functionality
    const presetButtons = this.content.querySelectorAll('.preset-btn');
    presetButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        const presetKey = e.currentTarget.dataset.preset;
        this.applyPreset(presetKey);
      });
    });

    // Range input live updates
    const rangeInputs = this.content.querySelectorAll('input[type="range"]');
    rangeInputs.forEach(input => {
      input.addEventListener('input', (e) => {
        const value = e.target.value;
        const display = e.target.nextElementSibling;
        if (display && display.classList.contains('range-value')) {
          display.textContent = value;
        }
      });
    });

    // Auto-save on input changes (debounced)
    const inputs = this.content.querySelectorAll('input, select, textarea');
    const debouncedSave = debounce(() => {
      this.updateConfigFromForm();
    }, 1000);

    inputs.forEach(input => {
      input.addEventListener('input', debouncedSave);
      input.addEventListener('change', debouncedSave);
    });

    // Test connection buttons
    this.content.querySelector('#test-whisper-connection')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await this.testConnection('whisper');
    });

    this.content.querySelector('#test-llm-connection')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await this.testConnection('llm');
    });

    // Model discovery buttons
    this.content.querySelector('#discover-whisper-models')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await this.discoverModels('whisper');
    });

    this.content.querySelector('#discover-llm-models')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await this.discoverModels('llm');
    });

    // Show/hide the Custom manual-entry input based on select value
    this.content.querySelector('#whisper-model')?.addEventListener('change', () => this.syncModelCustomVisibility('whisper'));
    this.content.querySelector('#llm-model')?.addEventListener('change', () => this.syncModelCustomVisibility('llm'));
    this.syncModelCustomVisibility('whisper');
    this.syncModelCustomVisibility('llm');

    // Reuse-from-VOICE toggle: show/hide fields and refresh derived banner.
    const reuseToggle = this.content.querySelector('#llm-reuse-from-whisper');
    if (reuseToggle) {
      reuseToggle.addEventListener('change', (e) => {
        this.updateConfigFromForm();
        this.toggleLlmReuseUI(e.target.checked);
      });
    }
  }

  toggleLlmReuseUI(checked) {
    const fields = document.getElementById('llm-api-fields');
    const info = document.getElementById('llm-reuse-info');
    if (fields) fields.style.display = checked ? 'none' : '';
    if (info) info.style.display = checked ? '' : 'none';

    if (checked) {
      const derived = this.deriveLlmFromWhisper(configManager.config.whisper);
      if (derived) {
        const ep = document.getElementById('llm-reuse-endpoint');
        const fmt = document.getElementById('llm-reuse-format');
        if (ep) ep.textContent = derived.endpoint;
        if (fmt) fmt.textContent = derived.apiFormat;
      }
    }
  }

  syncModelCustomVisibility(type) {
    const select = document.getElementById(`${type}-model`);
    const customInput = document.getElementById(`${type}-model-custom`);
    if (!select || !customInput) return;
    customInput.classList.toggle('hidden', select.value !== '__custom__');
  }

  async testConnection(type) {
    // Save current form values before testing
    this.updateConfigFromForm();
    configManager.save();
    
    const config = configManager.config;
    const btn = document.getElementById(`test-${type}-connection`);
    const originalContent = btn.innerHTML;
    
    try {
      btn.disabled = true;
      btn.innerHTML = '<span class="material-icons rotating">sync</span> Testing...';
      
      const api = type === 'whisper' ? new WhisperAPI(config) : new LLMAPI(config);
      const success = await api.testConnection();
      
      if (success) {
        Toast.success(`${type.toUpperCase()} connection successful!`);
        btn.innerHTML = '<span class="material-icons">check_circle</span> Success';
        btn.classList.add('btn-success');
      } else {
        throw new Error('Connection check failed');
      }
    } catch (error) {
      console.error(`${type} test failed:`, error);
      Toast.error(`${type.toUpperCase()} connection failed: ${error.message}`);
      btn.innerHTML = '<span class="material-icons">error</span> Failed';
      btn.classList.add('btn-danger');
    } finally {
      setTimeout(() => {
        btn.disabled = false;
        btn.innerHTML = originalContent;
        btn.classList.remove('btn-success', 'btn-danger');
      }, 3000);
    }
  }

  async discoverModels(type) {
    this.updateConfigFromForm();
    configManager.save();

    const config = configManager.config;
    const btn = document.getElementById(`discover-${type}-models`);
    const originalContent = btn.innerHTML;

    try {
      btn.disabled = true;
      btn.innerHTML = '<span class="material-icons rotating">sync</span> Discovering...';

      const api = type === 'whisper' ? new WhisperAPI(config) : new LLMAPI(config);
      const models = await api.getAvailableModels();

      if (!models || models.length === 0) {
        throw new Error('No models returned');
      }

      const selectId = `${type}-model`;
      const customId = `${type}-model-custom`;
      const select = document.getElementById(selectId);
      const customInput = document.getElementById(customId);
      const hint = customInput?.nextElementSibling;

      const prevSelected = select?.value;
      const prevWasCustom = prevSelected === '__custom__';

      select.innerHTML = `<option value="">— select a model —</option>`;
      const optgroup = document.createElement('optgroup');
      optgroup.label = 'Discovered Models';

      const currentModel = type === 'whisper' ? config.whisper.model : config.llm.model;
      let currentFound = false;

      models.forEach(id => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = id;
        if (id === currentModel) {
          opt.selected = true;
          currentFound = true;
        }
        optgroup.appendChild(opt);
      });

      select.appendChild(optgroup);

      if (!currentFound && currentModel) {
        const extraOpt = document.createElement('option');
        extraOpt.value = currentModel;
        extraOpt.textContent = `${currentModel} (current)`;
        extraOpt.selected = true;
        select.appendChild(extraOpt);
      }

      const customOpt = document.createElement('option');
      customOpt.value = '__custom__';
      customOpt.textContent = '✏️ Custom model…';
      select.appendChild(customOpt);

      if (prevWasCustom && customInput?.value.trim()) select.value = '__custom__';

      select.classList.remove('hidden');
      hint?.classList.add('hidden');
      this.syncModelCustomVisibility(type);

      Toast.success(`Discovered ${models.length} models`);
    } catch (error) {
      console.error(`Model discovery failed for ${type}:`, error);
      Toast.error(`Model discovery failed: ${error.message}`);

      const selectId = `${type}-model`;
      const customId = `${type}-model-custom`;
      const select = document.getElementById(selectId);
      const customInput = document.getElementById(customId);
      const hint = customInput?.nextElementSibling;

      select?.classList.add('hidden');
      customInput?.classList.remove('hidden');
      hint?.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalContent;
    }
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    
    // Update tab buttons
    const tabs = this.content.querySelectorAll('.settings-tab');
    tabs.forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === tabName);
    });

    // Update tab content
    const contents = this.content.querySelectorAll('.settings-tab-content');
    contents.forEach(content => {
      content.classList.toggle('active', content.dataset.content === tabName);
    });
  }

  applyPreset(presetKey) {
    const preset = PRESETS[presetKey];
    if (!preset) return;

    // Deep merge the preset configuration with existing config
    const currentConfig = configManager.config;
    
    // Apply whisper settings from preset
    if (preset.config.whisper) {
      Object.assign(currentConfig.whisper, preset.config.whisper);
    }
    
    // Apply LLM settings from preset
    if (preset.config.llm) {
      Object.assign(currentConfig.llm, preset.config.llm);
    }
    
    // Save the updated configuration
    configManager.save();
    
    // Re-render settings to show new values in all tabs
    this.renderSettings();
    
    // Highlight the selected preset AFTER re-rendering
    this.highlightActivePreset(presetKey);
    
    // Show success message
    Toast.success(`Applied ${preset.name} preset - check Voice & Formatting tabs`);
  }

  highlightActivePreset(activePresetKey) {
    const presetButtons = this.content.querySelectorAll('.preset-btn');
    presetButtons.forEach(button => {
      const presetKey = button.dataset.preset;
      button.classList.toggle('active', presetKey === activePresetKey);
    });
  }

  updatePlaceholders() {
    const whisperFormat = document.getElementById('whisper-format')?.value;
    const llmFormat = document.getElementById('llm-format')?.value;

    // Update placeholders based on selected formats
    if (whisperFormat === 'openai') {
      document.getElementById('whisper-endpoint').placeholder = 'https://api.openai.com/v1/audio/transcriptions';
    } else {
      document.getElementById('whisper-endpoint').placeholder = 'http://localhost:9100/asr';
    }

    if (llmFormat === 'openai') {
      document.getElementById('llm-endpoint').placeholder = 'https://api.openai.com/v1/chat/completions';
    } else if (llmFormat === 'ollama') {
      document.getElementById('llm-endpoint').placeholder = 'http://localhost:11434/api/generate';
    }
  }

  updateConfigFromForm() {
    const config = configManager.config;

    // Whisper settings
    const whisperEndpoint = document.getElementById('whisper-endpoint');
    const whisperFormat = document.getElementById('whisper-format');
    const whisperKey = document.getElementById('whisper-key');
    const whisperModel = document.getElementById('whisper-model');
    const whisperPrompt = document.getElementById('whisper-prompt');
    const whisperLanguage = document.getElementById('whisper-language');

    if (whisperEndpoint) config.whisper.endpoint = whisperEndpoint.value || '';
    if (whisperFormat) config.whisper.apiFormat = whisperFormat.value || 'local';
    if (whisperKey) config.whisper.apiKey = whisperKey.value || '';
    if (whisperModel) {
      const modelVal = whisperModel.value;
      const customVal = document.getElementById('whisper-model-custom')?.value || '';
      config.whisper.model = (modelVal && modelVal !== '__custom__') ? modelVal : customVal;
    }
    if (whisperPrompt) config.whisper.prompt = whisperPrompt.value || '';
    if (whisperLanguage) config.whisper.language = whisperLanguage.value.trim();

    // LLM settings
    const llmFormat = document.getElementById('llm-format');
    const llmEndpoint = document.getElementById('llm-endpoint');
    const llmKey = document.getElementById('llm-key');
    const llmModel = document.getElementById('llm-model');
    const llmTemperature = document.getElementById('llm-temperature');
    const llmMaxCompletionTokens = document.getElementById('llm-max-completion-tokens');
    const llmPrompt = document.getElementById('llm-prompt');
    const llmEnabled = document.getElementById('llm-enabled');
    const llmStripReasoning = document.getElementById('llm-strip-reasoning');
    const llmReuse = document.getElementById('llm-reuse-from-whisper');

    if (llmReuse) config.llm.reuseFromWhisper = llmReuse.checked;

    if (config.llm.reuseFromWhisper) {
      const derived = this.deriveLlmFromWhisper(config.whisper);
      if (derived) {
        config.llm.endpoint = derived.endpoint;
        config.llm.apiFormat = derived.apiFormat;
        config.llm.apiKey = derived.apiKey;
      }
    } else {
      if (llmFormat) config.llm.apiFormat = llmFormat.value || 'ollama';
      if (llmEndpoint) config.llm.endpoint = llmEndpoint.value || '';
      if (llmKey) config.llm.apiKey = llmKey.value || '';
    }

    if (llmModel) {
      const modelVal = llmModel.value;
      const customVal = document.getElementById('llm-model-custom')?.value || '';
      config.llm.model = (modelVal && modelVal !== '__custom__') ? modelVal : customVal;
    }
    if (llmTemperature) config.llm.temperature = parseFloat(llmTemperature.value) || 0.7;
    if (llmMaxCompletionTokens) config.llm.maxCompletionTokens = parseInt(llmMaxCompletionTokens.value) || 8192;
    if (llmPrompt) config.llm.systemPrompt = llmPrompt.value || '';
    if (llmEnabled) config.llm.enabled = llmEnabled.checked;
    if (llmStripReasoning) config.llm.stripReasoning = llmStripReasoning.checked;

    // Save to localStorage
    configManager.save();
  }

  saveConfiguration() {
    this.updateConfigFromForm();
    
    if (configManager.save()) {
      Toast.success('Configuration saved successfully!');
      eventEmitter.emit('config-saved', configManager.config);
    } else {
      Toast.error('Failed to save configuration');
    }
  }

  exportConfiguration() {
    try {
      this.updateConfigFromForm();
      const configJson = configManager.exportConfig();
      const timestamp = new Date().toISOString().split('T')[0];
      FileUtils.downloadJSON(configJson, `whisper-config-${timestamp}.json`);
      Toast.success('Configuration exported successfully!');
    } catch (error) {
      console.error('Export failed:', error);
      Toast.error('Failed to export configuration');
    }
  }

  importConfiguration() {
    document.getElementById('configFileInput').click();
  }

  async handleFileImport(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
      const content = await FileUtils.readFileAsText(file);
      
      if (configManager.importConfig(content)) {
        this.renderSettings();
        Toast.success('Configuration imported successfully!');
        eventEmitter.emit('config-imported', configManager.config);
      } else {
        Toast.error('Invalid configuration file');
      }
    } catch (error) {
      console.error('Import failed:', error);
      Toast.error('Failed to import configuration');
    }

    // Reset file input
    event.target.value = '';
  }

  resetConfiguration() {
    if (confirm('Are you sure you want to reset all settings to default? This cannot be undone.')) {
      configManager.reset();
      this.renderSettings();
      Toast.success('Configuration reset to defaults');
      eventEmitter.emit('config-reset', configManager.config);
    }
  }
}

// Initialize settings manager when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  try {
    // Ensure config manager is available
    if (!window.configManager) {
      throw new Error('ConfigManager not available for settings');
    }
    
    window.settingsManager = new SettingsManager();
    console.log('⚙️ Settings manager initialized');
    
  } catch (error) {
    console.error('Failed to initialize settings manager:', error);
  }
});
