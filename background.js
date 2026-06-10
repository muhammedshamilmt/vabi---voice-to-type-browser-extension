let creatingOffscreenPromise = null;
let activeSessionTabId = null;

// Ensure the offscreen document is created
async function setupOffscreenDocument() {
  const hasDocument = await chrome.offscreen.hasDocument();
  if (hasDocument) {
    return;
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }

  creatingOffscreenPromise = chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Access microphone for speech-to-text transcription.'
  });

  await creatingOffscreenPromise;
  creatingOffscreenPromise = null;
}

// Handle messages from content script or popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // If the message is from our offscreen document, relay it to the content script of the active session tab
  if (sender.url && sender.url.includes('offscreen.html')) {
    handleOffscreenMessage(message);
    return;
  }

  // Handle control messages from the page or popup
  switch (message.action) {
    case 'start-listening':
      activeSessionTabId = sender.tab ? sender.tab.id : null;
      // If triggered from popup, we try to target the active tab in current window
      if (!activeSessionTabId) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]) {
            activeSessionTabId = tabs[0].id;
            startListening(message.lang);
          }
        });
      } else {
        startListening(message.lang);
      }
      sendResponse({ status: 'starting' });
      break;

    case 'stop-listening':
      stopListening();
      sendResponse({ status: 'stopping' });
      break;

    case 'open-setup-page':
      chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') });
      sendResponse({ status: 'opening' });
      break;
  }

  return true;
});

async function startListening(lang) {
  try {
    await setupOffscreenDocument();
    
    // Send start message to offscreen
    chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'start-recognition',
      lang: lang
    });
  } catch (error) {
    console.error('Failed to start listening:', error);
    if (activeSessionTabId) {
      chrome.tabs.sendMessage(activeSessionTabId, {
        target: 'content',
        action: 'error',
        error: 'start-failed'
      });
    }
  }
}

async function stopListening() {
  try {
    const hasDocument = await chrome.offscreen.hasDocument();
    if (hasDocument) {
      chrome.runtime.sendMessage({
        target: 'offscreen',
        action: 'stop-recognition'
      });
    }
  } catch (error) {
    console.error('Failed to stop listening:', error);
  }
}

// Relays speech recognition results/status back to the content script
function handleOffscreenMessage(message) {
  if (!activeSessionTabId) {
    // Fallback: send to the currently active tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        relayToTab(tabs[0].id, message);
      }
    });
  } else {
    relayToTab(activeSessionTabId, message);
  }
}

function relayToTab(tabId, message) {
  // If it's a permission error, we should auto-open setup.html as a fallback
  if (message.action === 'recognition-error' && message.error === 'permission-denied') {
    chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') });
  }

  chrome.tabs.sendMessage(tabId, {
    target: 'content',
    action: message.action === 'recognition-result' ? 'transcript-update' : 
            message.action === 'recognition-status' ? 'status-update' : 
            message.action === 'recognition-error' ? 'error' : message.action,
    ...message
  }, (response) => {
    // Suppress console error if the tab was closed
    const err = chrome.runtime.lastError;
    if (err) {
      // Tab might have been closed, clear activeSessionTabId
      if (tabId === activeSessionTabId) {
        activeSessionTabId = null;
      }
    }
  });
}
