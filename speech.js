let recognition = null;
let activeStream = null;
let isListeningActive = false;
let currentLanguage = 'en-US';

// Listen for messages from the service worker (background.js)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'offscreen') return;

  switch (message.action) {
    case 'start-recognition':
      startRecognition(message.lang || 'en-US');
      sendResponse({ status: 'ok' });
      break;
    case 'stop-recognition':
      stopRecognition();
      sendResponse({ status: 'ok' });
      break;
  }
  return true;
});

function startRecognition(lang) {
  currentLanguage = lang;
  isListeningActive = true;

  if (recognition) {
    try {
      recognition.stop();
    } catch (e) {
      console.warn('Error stopping previous recognition instance:', e);
    }
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-error',
      error: 'unsupported'
    });
    return;
  }

  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = lang;

  recognition.onstart = () => {
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-status',
      status: 'listening'
    });
  };

  recognition.onsoundstart = () => {
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-status',
      status: 'sound-detected'
    });
  };

  recognition.onsoundend = () => {
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-status',
      status: 'sound-ended'
    });
  };

  recognition.onresult = (event) => {
    let interimTranscript = '';
    let finalTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; ++i) {
      const result = event.results[i];
      if (result.isFinal) {
        finalTranscript += result[0].transcript;
      } else {
        interimTranscript += result[0].transcript;
      }
    }

    if (finalTranscript || interimTranscript) {
      chrome.runtime.sendMessage({
        target: 'background',
        action: 'recognition-result',
        finalTranscript: finalTranscript,
        interimTranscript: interimTranscript
      });
    }
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error event:', event.error);
    
    let errorType = event.error;
    if (event.error === 'not-allowed') {
      errorType = 'permission-denied';
      isListeningActive = false; // Stop auto-restart on permission denial
    } else if (event.error === 'network') {
      errorType = 'network-error';
    }

    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-error',
      error: errorType
    });
  };

  recognition.onend = () => {
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-status',
      status: 'idle'
    });

    // Auto-restart if we intended to keep listening
    if (isListeningActive) {
      console.log('Speech recognition ended unexpectedly. Restarting...');
      try {
        recognition.start();
      } catch (e) {
        console.error('Failed to restart recognition:', e);
        // Try to restart after a short delay
        setTimeout(() => {
          if (isListeningActive) {
            startRecognition(currentLanguage);
          }
        }, 1000);
      }
    }
  };

  try {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      activeStream = stream;
      recognition.start();
    }).catch(error => {
      console.error('Failed to get user media in offscreen:', error);
      chrome.runtime.sendMessage({
        target: 'background',
        action: 'recognition-error',
        error: 'permission-denied'
      });
    });
  } catch (error) {
    console.error('Failed to start recognition:', error);
    chrome.runtime.sendMessage({
      target: 'background',
      action: 'recognition-error',
      error: 'start-failed'
    });
  }
}

function stopRecognition() {
  isListeningActive = false;
  
  if (activeStream) {
    activeStream.getTracks().forEach(track => track.stop());
    activeStream = null;
  }

  if (recognition) {
    try {
      recognition.stop();
    } catch (e) {
      console.error('Error stopping recognition:', e);
    }
  }
}
