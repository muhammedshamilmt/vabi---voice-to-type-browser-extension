const ASSISTANT_PROFILES = {
  'auto': { name: 'vabi', subtitle: 'Auto detect languages' },
  'en-US': { name: 'Brian', subtitle: 'Male - English (US)' },
  'en-GB': { name: 'Emma', subtitle: 'Female - English (UK)' },
  'ml-IN': { name: 'Ameya', subtitle: 'Female - Malayalam' },
  'hi-IN': { name: 'Aarav', subtitle: 'Male - Hindi' },
  'ar-SA': { name: 'Zayd', subtitle: 'Male - Arabic' },
  'ur-PK': { name: 'Zara', subtitle: 'Female - Urdu' }
};

class VoiceFlowUI {
  constructor() {
    this.root = null;
    this.shadow = null;
    this.panel = null;
    
    // UI Elements inside Shadow DOM
    this.bubble = null;
    this.nameLabel = null;
    this.descLabel = null;
    this.transcriptText = null;
    this.placeholderText = null;
    this.btnRecord = null;
    this.btnSettings = null;
    this.settingsDropdown = null;
    this.selectLang = null;
    this.checkboxPunct = null;
    this.checkboxAutostart = null;
    this.checkboxEnabled = null;

    // Callbacks to communicate with coordinator (content.js)
    this.onRecordToggleCallback = null;
    this.onClearCallback = null;
    this.onSettingsChangeCallback = null;

    // State
    this.isListening = false;
    this.bubbleTimeout = null;
    this.settings = {
      lang: 'auto',
      autoPunctuation: true,
      autoStart: true,
      extensionEnabled: true
    };

    this.init();
  }

  init() {
    // 1. Create root container in page DOM
    this.root = document.createElement('div');
    this.root.id = 'voiceflow-extension-root';
    document.body.appendChild(this.root);

    // 2. Attach Shadow DOM
    this.shadow = this.root.attachShadow({ mode: 'open' });

    // 3. Inject CSS Link (Synchronous, immune to CSP fetch restrictions)
    const linkEl = document.createElement('link');
    linkEl.rel = 'stylesheet';
    linkEl.href = chrome.runtime.getURL('styles.css');
    this.shadow.appendChild(linkEl);

    // 4. Construct Capsule HTML
    this.panel = document.createElement('div');
    this.panel.className = 'voiceflow-panel-container';
    this.panel.innerHTML = `
      <!-- Transcript Speech Bubble -->
      <div class="voiceflow-bubble" id="vf-bubble">
        <div class="voiceflow-transcript-placeholder" id="vf-placeholder">Click the soundwave to start speaking...</div>
        <div class="voiceflow-transcript" id="vf-transcript-text"></div>
      </div>

      <!-- Pill Content -->
      <div class="voiceflow-pill-content">
        <!-- Left: Avatar -->
        <div class="voiceflow-avatar-container">
          <img src="${chrome.runtime.getURL('assets/brian.png')}" class="voiceflow-avatar" alt="Assistant">
          <div class="voiceflow-avatar-badge">
            <svg viewBox="0 0 24 24" width="7" height="7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
              <path d="M19 10v1a7 7 0 0 1-14 0v-1"/>
            </svg>
          </div>
        </div>

        <!-- Middle: Info & Hover Actions -->
        <div class="voiceflow-info-section">
          <div class="voiceflow-name-row">
            <span class="voiceflow-name" id="vf-profile-name">Brian</span>
            
            <!-- Dynamic Actions on hover -->
            <div class="voiceflow-hover-actions">
              <button class="vf-action-btn" id="vf-btn-clear" title="Clear Transcript">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
              </button>
              <button class="vf-action-btn" id="vf-btn-settings" title="Quick Settings">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
              </button>
            </div>
          </div>
          <span class="voiceflow-subtitle" id="vf-profile-subtitle">Male - English</span>
        </div>

        <!-- Right: Audio Wave Toggle Button -->
        <div class="voiceflow-wave-btn-wrapper">
          <button class="voiceflow-wave-btn" id="vf-btn-record" aria-label="Toggle Listening">
            <div class="wave-bar"></div>
            <div class="wave-bar"></div>
            <div class="wave-bar"></div>
            <div class="wave-bar"></div>
            <div class="wave-bar"></div>
          </button>
        </div>
      </div>

      <!-- Floating Settings Dropdown -->
      <div class="voiceflow-settings-dropdown" id="vf-settings-panel">
        <div class="setting-item">
          <label for="vf-lang">Language</label>
          <select id="vf-lang">
            <option value="auto">Auto detect languages</option>
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="ml-IN">Malayalam (മലയാളം)</option>
            <option value="hi-IN">Hindi (हिन्दी)</option>
            <option value="ar-SA">Arabic (العربية)</option>
            <option value="ur-PK">Urdu (اردو)</option>
          </select>
        </div>
        <div class="setting-item checkbox">
          <input type="checkbox" id="vf-punct" checked>
          <label for="vf-punct">Enable Auto Punctuation</label>
        </div>
        <div class="setting-item checkbox">
          <input type="checkbox" id="vf-autostart" checked>
          <label for="vf-autostart">Auto Start on Input Focus</label>
        </div>
        <div class="setting-item checkbox">
          <input type="checkbox" id="vf-enabled" checked>
          <label for="vf-enabled">Extension Enabled</label>
        </div>
      </div>
    </div>
  `;
    this.shadow.appendChild(this.panel);

    // 5. Query DOM nodes inside Shadow DOM
    this.bubble = this.shadow.getElementById('vf-bubble');
    this.nameLabel = this.shadow.getElementById('vf-profile-name');
    this.descLabel = this.shadow.getElementById('vf-profile-subtitle');
    this.transcriptText = this.shadow.getElementById('vf-transcript-text');
    this.placeholderText = this.shadow.getElementById('vf-placeholder');
    this.btnRecord = this.shadow.getElementById('vf-btn-record');
    this.btnSettings = this.shadow.getElementById('vf-btn-settings');
    this.settingsDropdown = this.shadow.getElementById('vf-settings-panel');
    this.selectLang = this.shadow.getElementById('vf-lang');
    this.checkboxPunct = this.shadow.getElementById('vf-punct');
    this.checkboxAutostart = this.shadow.getElementById('vf-autostart');
    this.checkboxEnabled = this.shadow.getElementById('vf-enabled');

    // 6. Bind Event Listeners
    this.btnRecord.addEventListener('click', () => this.handleRecordToggle());
    this.shadow.getElementById('vf-btn-clear').addEventListener('click', () => this.handleClear());
    this.btnSettings.addEventListener('click', () => this.toggleSettingsPanel());
    
    this.selectLang.addEventListener('change', () => this.handleSettingsChange());
    this.checkboxPunct.addEventListener('change', () => this.handleSettingsChange());
    this.checkboxAutostart.addEventListener('change', () => this.handleSettingsChange());
    this.checkboxEnabled.addEventListener('change', () => {
      this.handleSettingsChange();
      if (!this.checkboxEnabled.checked) {
        this.hide();
      }
    });

    // 7. Load persisted settings (async fire-and-forget)
    this.loadSettings();
  }

  show() {
    // Show only if extension toggle is enabled
    if (this.panel && this.settings.extensionEnabled !== false) {
      this.panel.classList.add('active');
    }
  }

  hide() {
    if (this.panel && !this.isListening) {
      this.panel.classList.remove('active');
      this.settingsDropdown.classList.remove('active');
      this.btnSettings.classList.remove('active');
      if (this.bubble) this.bubble.classList.remove('active');
    }
  }

  updateStatus(status) {
    if (!this.descLabel) return;

    if (status === 'sound-detected') {
      this.btnRecord.classList.add('speaking');
      return;
    }
    if (status === 'sound-ended') {
      this.btnRecord.classList.remove('speaking');
      return;
    }

    this.descLabel.style.color = '#7a7a7a';
    this.btnRecord.classList.remove('listening');
    this.btnRecord.classList.remove('speaking');
    this.panel.classList.remove('listening-glow');

    switch (status) {
      case 'idle':
        const profile = ASSISTANT_PROFILES[this.settings.lang] || ASSISTANT_PROFILES['en-US'];
        this.descLabel.textContent = profile.subtitle;
        this.isListening = false;

        // Start timeout to fade out transcript bubble after dictation ends
        if (this.bubbleTimeout) clearTimeout(this.bubbleTimeout);
        this.bubbleTimeout = setTimeout(() => {
          if (!this.isListening && this.bubble) {
            this.bubble.classList.remove('active');
          }
        }, 2500);
        break;

      case 'listening':
        if (this.bubbleTimeout) clearTimeout(this.bubbleTimeout);
        this.descLabel.textContent = 'Listening...';
        this.descLabel.style.color = '#ff3b30';
        this.btnRecord.classList.add('listening');
        this.panel.classList.add('listening-glow');
        this.bubble.classList.add('active');
        this.isListening = true;
        break;

      case 'processing':
        if (this.bubbleTimeout) clearTimeout(this.bubbleTimeout);
        this.descLabel.textContent = 'Converting Speech...';
        this.descLabel.style.color = '#1a73e8';
        this.bubble.classList.add('active');
        this.isListening = true;
        break;

      case 'permission-denied':
        this.descLabel.textContent = 'Microphone Error';
        this.descLabel.style.color = '#ff4444';
        this.bubble.classList.add('active');
        this.isListening = false;
        break;

      case 'network-error':
        this.descLabel.textContent = 'Connection Issue';
        this.descLabel.style.color = '#ff4444';
        this.bubble.classList.add('active');
        this.isListening = false;
        break;
        
      default:
        this.descLabel.textContent = status;
        this.isListening = false;
        break;
    }
  }

  updateTranscript(finalText, interimText) {
    if (!this.transcriptText) return;

    if (!finalText && !interimText) {
      this.placeholderText.style.display = 'block';
      this.transcriptText.innerHTML = '';
      return;
    }

    this.placeholderText.style.display = 'none';
    
    let html = '';
    if (finalText) {
      html += `<span class="final-text">${finalText}</span>`;
    }
    if (interimText) {
      html += `<span class="interim-text">${interimText}</span>`;
    }

    this.transcriptText.innerHTML = html;
    
    // Auto-scroll inside speech bubble
    if (this.bubble) {
      this.bubble.scrollTop = this.bubble.scrollHeight;
    }
  }

  clearTranscript() {
    this.updateTranscript('', '');
    if (this.bubble) {
      this.bubble.classList.remove('active');
    }
  }

  toggleSettingsPanel() {
    const isOpening = !this.settingsDropdown.classList.contains('active');
    if (isOpening && this.bubble) {
      this.bubble.classList.remove('active');
    }
    this.settingsDropdown.classList.toggle('active');
    this.btnSettings.classList.toggle('active');
  }

  async loadSettings() {
    try {
      const data = await chrome.storage.local.get({
        voiceflowSettings: {
          lang: 'auto',
          autoPunctuation: true,
          autoStart: true,
          extensionEnabled: true
        }
      });
      
      this.settings = data.voiceflowSettings;
      
      // Update UI Controls
      if (this.selectLang) this.selectLang.value = this.settings.lang;
      if (this.checkboxPunct) this.checkboxPunct.checked = this.settings.autoPunctuation;
      if (this.checkboxAutostart) this.checkboxAutostart.checked = this.settings.autoStart;
      if (this.checkboxEnabled) this.checkboxEnabled.checked = this.settings.extensionEnabled !== false;

      // Update name and subtitle dynamically depending on active language
      const profile = ASSISTANT_PROFILES[this.settings.lang] || ASSISTANT_PROFILES['en-US'];
      if (this.nameLabel) this.nameLabel.textContent = profile.name;
      if (this.descLabel && !this.isListening) {
        this.descLabel.textContent = profile.subtitle;
      }
    } catch (e) {
      console.warn('VoiceFlow: settings retrieval failed, using defaults.', e);
    }
  }

  handleRecordToggle() {
    if (this.onRecordToggleCallback) {
      this.onRecordToggleCallback(this.isListening);
    }
  }

  handleClear() {
    this.clearTranscript();
    if (this.onClearCallback) {
      this.onClearCallback();
    }
  }

  async handleSettingsChange() {
    const masterEnabled = this.checkboxEnabled ? this.checkboxEnabled.checked : (this.settings.extensionEnabled !== false);
    this.settings = {
      lang: this.selectLang.value,
      autoPunctuation: this.checkboxPunct.checked,
      autoStart: this.checkboxAutostart.checked,
      extensionEnabled: masterEnabled
    };

    // Save to storage
    await chrome.storage.local.set({ voiceflowSettings: this.settings });

    this.showToast('Saved');

    if (this.onSettingsChangeCallback) {
      this.onSettingsChangeCallback(this.settings);
    }
  }

  showToast(message) {
    let toast = this.shadow.querySelector('.voiceflow-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'voiceflow-toast';
      this.panel.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 1200);
  }

  bindRecordToggle(callback) { this.onRecordToggleCallback = callback; }
  bindClear(callback) { this.onClearCallback = callback; }
  bindSettingsChange(callback) { this.onSettingsChangeCallback = callback; }
}

window.VoiceFlowUI = VoiceFlowUI;
