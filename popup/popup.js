document.addEventListener('DOMContentLoaded', async () => {
  const selectLang = document.getElementById('pop-lang');
  const checkPunct = document.getElementById('pop-punct');
  const checkAutostart = document.getElementById('pop-autostart');
  const checkExtensionEnabled = document.getElementById('pop-extension-enabled');
  const masterStatusText = document.getElementById('master-status-text');
  const masterToggleCard = document.getElementById('master-toggle-card');
  
  const statusDot = document.getElementById('status-dot');
  const statusTitle = document.getElementById('status-title');
  const statusDesc = document.getElementById('status-desc');
  const btnFixMic = document.getElementById('btn-fix-mic');

  // Load saved settings and permission state
  const data = await chrome.storage.local.get({
    voiceflowSettings: {
      lang: 'auto',
      autoPunctuation: true,
      autoStart: true,
      extensionEnabled: true
    },
    micPermissionGranted: false,
    micPermissionStatus: null
  });

  const settings = data.voiceflowSettings;
  selectLang.value = settings.lang;
  checkPunct.checked = settings.autoPunctuation;
  checkAutostart.checked = settings.autoStart;
  checkExtensionEnabled.checked = settings.extensionEnabled !== false;

  const storedPermissionStatus = data.micPermissionStatus || {
    state: data.micPermissionGranted ? 'granted' : 'unknown',
    updatedAt: null,
    source: data.micPermissionGranted ? 'legacy-cache' : 'cache'
  };

  // Render initial status states
  updateMasterStatusUI(checkExtensionEnabled.checked);
  updateMicStatus(storedPermissionStatus);
  refreshMicPermissionStatus();

  function updateMasterStatusUI(enabled) {
    if (enabled) {
      masterStatusText.textContent = 'Active';
      masterStatusText.className = 'master-desc active';
      masterToggleCard.classList.remove('disabled');
    } else {
      masterStatusText.textContent = 'Paused';
      masterStatusText.className = 'master-desc paused';
      masterToggleCard.classList.add('disabled');
    }
  }

  function permissionLabel(status) {
    if (!status || !status.updatedAt) return '';
    const date = new Date(status.updatedAt);
    if (Number.isNaN(date.getTime())) return '';
    return ` Last checked ${date.toLocaleString()}.`;
  }

  async function saveMicPermissionStatus(state, source = 'popup') {
    const status = {
      state,
      source,
      updatedAt: Date.now()
    };
    await chrome.storage.local.set({
      micPermissionStatus: status,
      micPermissionGranted: state === 'granted'
    });
    updateMicStatus(status);
    return status;
  }

  async function refreshMicPermissionStatus() {
    if (!navigator.permissions || !navigator.permissions.query) return;

    try {
      const permission = await navigator.permissions.query({ name: 'microphone' });
      await saveMicPermissionStatus(permission.state, 'permissions-api');

      permission.onchange = () => {
        saveMicPermissionStatus(permission.state, 'permissions-api');
      };
    } catch (e) {
      // Some extension contexts may not expose microphone permission querying.
    }
  }

  function updateMicStatus(status) {
    const state = typeof status === 'string' ? status : status?.state;
    const suffix = permissionLabel(status);

    if (state === 'granted') {
      statusDot.className = 'status-indicator active';
      statusTitle.textContent = 'Microphone Enabled';
      statusDesc.textContent = `vabi is ready for typing.${suffix}`;
      btnFixMic.style.display = 'none';
    } else if (state === 'denied') {
      statusDot.className = 'status-indicator error';
      statusTitle.textContent = 'Microphone Blocked';
      statusDesc.textContent = `Microphone access is blocked. Open browser permissions to allow it.${suffix}`;
      btnFixMic.style.display = 'block';
    } else if (state === 'prompt') {
      statusDot.className = 'status-indicator';
      statusTitle.textContent = 'Permission Not Set';
      statusDesc.textContent = `Click Grant when you are ready to enable microphone access.${suffix}`;
      btnFixMic.style.display = 'block';
    } else {
      statusDot.className = 'status-indicator error';
      statusTitle.textContent = 'Permission Required';
      statusDesc.textContent = `Please enable microphone access.${suffix}`;
      btnFixMic.style.display = 'block';
    }
  }

  // Settings modification listeners
  async function saveSettings() {
    const enabled = checkExtensionEnabled.checked;
    updateMasterStatusUI(enabled);

    const updated = {
      lang: selectLang.value,
      autoPunctuation: checkPunct.checked,
      autoStart: checkAutostart.checked,
      extensionEnabled: enabled
    };
    await chrome.storage.local.set({ voiceflowSettings: updated });
  }

  selectLang.addEventListener('change', saveSettings);
  checkPunct.addEventListener('change', saveSettings);
  checkAutostart.addEventListener('change', saveSettings);
  checkExtensionEnabled.addEventListener('change', saveSettings);

  btnFixMic.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'open-setup-page' });
    window.close(); // Close popup
  });
});
