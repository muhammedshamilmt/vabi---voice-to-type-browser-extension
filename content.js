(function() {
  // Prevent duplicate initialization on the same page
  if (window.VoiceFlowInitialized) return;
  window.VoiceFlowInitialized = true;

  let ui = null;
  let activeInput = null;
  let activeInputSelection = null;
  let activeContentEditableRange = null;
  let speechIframe = null;
  
  // Settings cache
  let settings = {
    lang: 'auto',
    autoPunctuation: true,
    autoStart: true
  };

  // Keep track of accumulated session transcripts to handle display
  let accumulatedTranscript = '';

  // Initialize UI and settings
  async function init() {
    // Wait for document body to exist
    if (!document.body) {
      setTimeout(init, 50);
      return;
    }

    // Inject speech iframe for speech recognition
    speechIframe = document.createElement('iframe');
    speechIframe.src = chrome.runtime.getURL('speech-iframe.html');
    speechIframe.allow = "microphone";
    speechIframe.style.cssText = 'position: fixed; width: 10px; height: 10px; bottom: 0; right: 0; opacity: 0.01; border: none; pointer-events: none; z-index: 2147483647;';
    document.body.appendChild(speechIframe);

    ui = new VoiceFlowUI();
    
    // Bind UI actions to our logic
    ui.bindRecordToggle((isCurrentlyListening) => {
      if (isCurrentlyListening) {
        chrome.runtime.sendMessage({ action: 'stop-listening' });
      } else {
        // Restore focus to input to make sure we type in the correct spot
        restoreSelection();
        chrome.runtime.sendMessage({ 
          action: 'start-listening', 
          lang: settings.lang 
        });
      }
    });

    ui.bindClear(() => {
      accumulatedTranscript = '';
      ui.updateTranscript('', '');
    });

    ui.bindSettingsChange((newSettings) => {
      settings = newSettings;
    });

    // Load initial settings
    try {
      const data = await chrome.storage.local.get({
        voiceflowSettings: {
          lang: 'auto',
          autoPunctuation: true,
          autoStart: true
        }
      });
      settings = data.voiceflowSettings;
    } catch (e) {
      console.warn('VoiceFlow Content: Failed to fetch settings.', e);
    }

    // Dynamic storage listener to sync settings in real time (e.g. from popup or other tabs)
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes.voiceflowSettings) {
        settings = changes.voiceflowSettings.newValue;
        if (ui) {
          ui.loadSettings();
          if (settings.extensionEnabled === false) {
            ui.hide();
          } else if (settings.autoStart && getInputableElement(document.activeElement)) {
            ui.show();
          }
        }
      }
    });

    setupEventListeners();
  }

  // Resolve clicks/focus from nested editor children to the actual editable host.
  function getInputableElement(el, allowSelectionFallback = true) {
    if (!el || el === document || el === window) return null;

    if (isInputable(el)) return el;

    if (el.closest) {
      const closestEditable = el.closest('textarea, input, [contenteditable]:not([contenteditable="false"]), [role="textbox"]');
      if (closestEditable && isInputable(closestEditable)) {
        return closestEditable;
      }
    }

    const activeEl = document.activeElement;
    if (activeEl && activeEl !== document.body && isInputable(activeEl)) {
      return activeEl;
    }

    const selectionInput = allowSelectionFallback ? getSelectionInputableElement() : null;
    if (selectionInput) return selectionInput;

    return null;
  }

  function getSelectionInputableElement() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;

    const node = selection.getRangeAt(0).commonAncestorContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return getInputableElement(element, false);
  }

  function activateInput(inputEl) {
    if (!inputEl) return false;

    activeInput = inputEl;
    saveSelection();

    if (settings.extensionEnabled !== false && settings.autoStart) {
      ui.show();
    }

    return true;
  }

  function setNativeValue(el, value) {
    const valueSetter = Object.getOwnPropertyDescriptor(el, 'value')?.set;
    const prototype = Object.getPrototypeOf(el);
    const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

    if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
      prototypeValueSetter.call(el, value);
    } else if (valueSetter) {
      valueSetter.call(el, value);
    } else {
      el.value = value;
    }
  }

  function getEditableHost(el) {
    if (!el) return null;
    if (isContentEditableElement(el)) return el;

    if (el.querySelector) {
      const editableChild = el.querySelector('[contenteditable]:not([contenteditable="false"])');
      if (editableChild) return editableChild;
    }

    return null;
  }

  function isContentEditableElement(el) {
    if (!el || !el.getAttribute) return false;
    const contentEditable = (el.getAttribute('contenteditable') || '').toLowerCase();
    return el.isContentEditable || (contentEditable && contentEditable !== 'false');
  }

  // Check if an element is a valid text input field
  function isInputable(el) {
    if (!el) return false;
    const tagName = el.tagName.toUpperCase();
    const isTextRawInput = tagName === 'INPUT' || tagName === 'TEXTAREA';
    const isContentEditable = isContentEditableElement(el);
    const isTextboxRole = el.getAttribute('role') === 'textbox';
    
    if (isTextRawInput) {
      // Exclude system/unsupported types like file, radio, checkbox, range
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      const excludedTypes = ['checkbox', 'radio', 'file', 'range', 'image', 'submit', 'button', 'reset', 'color'];
      return !excludedTypes.includes(type);
    }
    
    return isContentEditable || isTextboxRole;
  }

  // Save cursor/selection position for insertion
  function saveSelection() {
    if (!activeInput) return;

    if (activeInput.tagName === 'INPUT' || activeInput.tagName === 'TEXTAREA') {
      try {
        activeInputSelection = {
          start: activeInput.selectionStart,
          end: activeInput.selectionEnd
        };
      } catch (e) {
        // Some input types do not support selectionStart/selectionEnd (e.g. email, number)
        activeInputSelection = null;
      }
    } else {
      const editableHost = getEditableHost(activeInput);
      if (!editableHost) return;

      const selection = window.getSelection();
      if (selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        // Ensure range is inside the active editable container
        if (editableHost.contains(range.commonAncestorContainer)) {
          activeContentEditableRange = range.cloneRange();
        }
      }
    }
  }

  // Restore cursor/selection position right before inserting text
  function restoreSelection() {
    if (!activeInput) return;
    activeInput.focus();

    if (activeInput.tagName === 'INPUT' || activeInput.tagName === 'TEXTAREA') {
      if (activeInputSelection) {
        try {
          activeInput.setSelectionRange(activeInputSelection.start, activeInputSelection.end);
        } catch (e) {
          // Ignore unsupported selection types
        }
      }
    } else if (activeContentEditableRange) {
      const editableHost = getEditableHost(activeInput);
      if (editableHost && document.activeElement !== editableHost) {
        editableHost.focus();
      }
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(activeContentEditableRange);
    }
  }

  // Format transcript using punctuation, capitalization, and formatting rules
  function formatTranscript(text, enableAutoPunct) {
    let formatted = text.trim();
    if (!formatted) return '';

    if (enableAutoPunct) {
      // 1. Case-insensitive replacement of spoken punctuation words
      formatted = formatted
        .replace(/\bcomma\b/gi, ',')
        .replace(/\bperiod\b/gi, '.')
        .replace(/\bfull stop\b/gi, '.')
        .replace(/\bquestion mark\b/gi, '?')
        .replace(/\bexclamation mark\b/gi, '!')
        .replace(/\bexclamation point\b/gi, '!')
        .replace(/\bnew line\b/gi, '\n')
        .replace(/\bnew paragraph\b/gi, '\n\n')
        .replace(/\benter\b/gi, '\n');

      // 2. Clean spacing around punctuation (remove spaces before, ensure space after)
      formatted = formatted.replace(/\s+([.,!?])/g, '$1');
      formatted = formatted.replace(/([.,!?])(?=[a-zA-Z0-9])/g, '$1 ');

      // 3. Capitalize first letter of sentences
      formatted = formatted.replace(/(^\s*|[.!?]\s+|\n\s*)([a-z])/g, (match, separator, letter) => {
        return separator + letter.toUpperCase();
      });
    }

    return formatted;
  }

  // Inserts text dynamically at caret position
  function insertTextAtCaret(rawText) {
    if (!activeInput) return;

    // Apply auto punctuation and formatting
    const formattedText = formatTranscript(rawText, settings.autoPunctuation);
    if (!formattedText) return;

    restoreSelection();

    if (activeInput.tagName === 'INPUT' || activeInput.tagName === 'TEXTAREA') {
      const val = activeInput.value;
      let start = val.length;
      let end = val.length;

      if (activeInputSelection) {
        start = activeInputSelection.start;
        end = activeInputSelection.end;
      }

      const before = val.substring(0, start);
      const after = val.substring(end);

      // Smart Spacing: Add space if we are inserting next to text
      let textToInsert = formattedText;
      if (start > 0 && !before.endsWith(' ') && !before.endsWith('\n') && !textToInsert.startsWith(' ') && !textToInsert.startsWith('\n')) {
        textToInsert = ' ' + textToInsert;
      }

      setNativeValue(activeInput, before + textToInsert + after);

      // Update cursor position to be after inserted text
      const newPos = start + textToInsert.length;
      try {
        activeInput.setSelectionRange(newPos, newPos);
      } catch (e) {}
      
      activeInputSelection = { start: newPos, end: newPos };

      // Dispatch React/Vue compatible inputs events
      activeInput.dispatchEvent(new Event('input', { bubbles: true }));
      activeInput.dispatchEvent(new Event('change', { bubbles: true }));
    } 
    else {
      const editableHost = getEditableHost(activeInput);
      if (!editableHost) return;

      const selection = window.getSelection();
      
      if (activeContentEditableRange) {
        selection.removeAllRanges();
        selection.addRange(activeContentEditableRange);

        // Smart Spacing: Check text node preceding caret
        let textToInsert = formattedText;
        const container = activeContentEditableRange.startContainer;
        const offset = activeContentEditableRange.startOffset;
        
        if (container && container.nodeType === Node.TEXT_NODE) {
          const beforeVal = container.nodeValue.substring(0, offset);
          if (offset > 0 && !beforeVal.endsWith(' ') && !beforeVal.endsWith('\u00A0') && !beforeVal.endsWith('\n') && !textToInsert.startsWith(' ') && !textToInsert.startsWith('\n')) {
            textToInsert = ' ' + textToInsert;
          }
        }

        editableHost.dispatchEvent(new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: textToInsert
        }));

        const inserted = document.execCommand('insertText', false, textToInsert);
        if (!inserted) {
          activeContentEditableRange.deleteContents();
          const textNode = document.createTextNode(textToInsert);
          activeContentEditableRange.insertNode(textNode);
          activeContentEditableRange.setStartAfter(textNode);
          activeContentEditableRange.setEndAfter(textNode);
          selection.removeAllRanges();
          selection.addRange(activeContentEditableRange);
        }

        if (selection.rangeCount > 0) {
          activeContentEditableRange = selection.getRangeAt(0).cloneRange();
        }
      } 
      else {
        // Fallback: append inside contenteditable
        editableHost.focus();
        document.execCommand('insertText', false, formattedText);
      }
      
      editableHost.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        inputType: 'insertText',
        data: formattedText
      }));
    }
  }

  // Manage DOM and message event listeners
  function setupEventListeners() {
    // Track focus
    document.addEventListener('focus', (e) => {
      activateInput(getInputableElement(e.target));
    }, true);

    document.addEventListener('focusin', (e) => {
      activateInput(getInputableElement(e.target));
    }, true);

    document.addEventListener('pointerdown', (e) => {
      const path = e.composedPath();
      const isVoiceFlowClick = path.some(el => el.id === 'voiceflow-extension-root');
      if (!isVoiceFlowClick) {
        activateInput(getInputableElement(e.target));
      }
    }, true);

    // Track selection changes and cursor movement
    document.addEventListener('keyup', (e) => {
      if (activeInput && getInputableElement(e.target)) {
        saveSelection();
      }
    });

    document.addEventListener('mouseup', (e) => {
      if (activeInput && getInputableElement(e.target)) {
        saveSelection();
      }
    });

    document.addEventListener('input', (e) => {
      const inputEl = getInputableElement(e.target);
      if (inputEl) {
        activeInput = inputEl;
        saveSelection();
      }
    }, true);

    document.addEventListener('selectionchange', () => {
      const inputEl = getInputableElement(document.activeElement);
      if (inputEl) {
        activeInput = inputEl;
        saveSelection();
      }
    });

    // Show/hide based on clicks
    document.addEventListener('click', (e) => {
      const path = e.composedPath();
      const isVoiceFlowClick = path.some(el => el.id === 'voiceflow-extension-root');
      
      if (isVoiceFlowClick) {
        // Keep focus on the active input when clicking buttons inside VoiceFlow panel
        return;
      }

      const inputEl = getInputableElement(e.target);
      if (inputEl) {
        activateInput(inputEl);
      } else {
        // Only hide panel if user is not currently voice typing
        if (!ui.isListening) {
          ui.hide();
        }
      }
    });

    // Listen to iframe messages
    window.addEventListener('message', (event) => {
      if (!event.data || event.data.target !== 'content') return;
      const message = event.data;

      switch (message.action) {
        case 'status-update':
          ui.updateStatus(message.status);
          if (message.status === 'listening') {
            chrome.storage.local.set({
              micPermissionGranted: true,
              micPermissionStatus: {
                state: 'granted',
                source: 'recognition-runtime',
                updatedAt: Date.now()
              }
            });
          }
          if (message.status === 'idle' && !ui.isListening) {
            accumulatedTranscript = '';
          }
          break;

        case 'transcript-update':
          const currentFinal = message.finalTranscript || '';
          const currentInterim = message.interimTranscript || '';

          // Stream final text pieces as they complete
          if (currentFinal) {
            insertTextAtCaret(currentFinal);
            accumulatedTranscript += (accumulatedTranscript ? ' ' : '') + currentFinal;
          }

          // Render cumulative final text along with active interim text
          const displayFinal = formatTranscript(accumulatedTranscript, settings.autoPunctuation);
          const displayInterim = formatTranscript(currentInterim, settings.autoPunctuation);
          ui.updateTranscript(displayFinal, displayInterim);
          break;

        case 'error':
          console.error('VoiceFlow Speech Recognition Error:', message.error);
          if (message.error === 'permission-denied') {
            chrome.storage.local.set({
              micPermissionGranted: false,
              micPermissionStatus: {
                state: 'denied',
                source: 'recognition-runtime',
                updatedAt: Date.now()
              }
            });
            ui.updateStatus('permission-denied');
            ui.updateTranscript('Permission denied.', 'Click "Start Listening" to open setup instructions.');
            // Automatically prompt for permission if it failed
            chrome.runtime.sendMessage({ action: 'open-setup-page' });
          } else {
            ui.updateStatus('network-error');
          }
          break;
      }
    });

    // Handle record toggle button clicks
    ui.bindRecordToggle((isCurrentlyListening) => {
      if (isCurrentlyListening) {
        if (speechIframe && speechIframe.contentWindow) {
          speechIframe.contentWindow.postMessage({ target: 'speech-iframe', action: 'stop-recognition' }, '*');
        }
      } else {
        // If it was in an error state, clear the error visually before retrying
        const descText = ui.descLabel ? ui.descLabel.textContent : '';
        if (descText.includes('Error') || descText.includes('Required') || descText.includes('denied')) {
          ui.clearTranscript();
          ui.updateStatus('idle'); 
        }

        // Standard start
        restoreSelection();
        if (speechIframe && speechIframe.contentWindow) {
          speechIframe.contentWindow.postMessage({ 
            target: 'speech-iframe', 
            action: 'start-recognition', 
            lang: settings.lang 
          }, '*');
        }
      }
    });
  }

  // Start initialization
  init();
})();
