let recognition = null;
let activeStream = null;
let isListeningActive = false;
let currentLanguage = 'auto';

window.addEventListener('message', (event) => {
  // Only accept messages from the parent window
  if (event.source !== window.parent) return;

  const message = event.data;
  if (!message || message.target !== 'speech-iframe') return;

  switch (message.action) {
    case 'start-recognition':
      startRecognition(message.lang || 'auto');
      break;
    case 'stop-recognition':
      stopRecognition();
      break;
  }
});

function sendToParent(message) {
  window.parent.postMessage({ target: 'content', ...message }, '*');
}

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
    sendToParent({ action: 'error', error: 'unsupported' });
    return;
  }

  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;

  // Web Speech accepts one explicit language at a time. In auto mode,
  // leave lang unset so Chrome can use its default/browser-level detection.
  if (lang && lang !== 'auto') {
    recognition.lang = lang;
  }

  recognition.onstart = () => {
    sendToParent({ action: 'status-update', status: 'listening' });
  };

  recognition.onsoundstart = () => {
    sendToParent({ action: 'status-update', status: 'sound-detected' });
  };

  recognition.onsoundend = () => {
    sendToParent({ action: 'status-update', status: 'sound-ended' });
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
      sendToParent({
        action: 'transcript-update',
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

    sendToParent({ action: 'error', error: errorType });
  };

  recognition.onend = () => {
    sendToParent({ action: 'status-update', status: 'idle' });

    // Auto-restart if we intended to keep listening
    if (isListeningActive) {
      try {
        recognition.start();
      } catch (e) {
        setTimeout(() => {
          if (isListeningActive) {
            startRecognition(currentLanguage);
          }
        }, 1000);
      }
    }
  };

  try {
    recognition.start();
  } catch (error) {
    console.error('Failed to start recognition:', error);
    sendToParent({ action: 'error', error: 'start-failed' });
  }
}

function stopRecognition() {
  isListeningActive = false;

  if (recognition) {
    try {
      recognition.stop();
    } catch (e) {
      console.error('Error stopping recognition:', e);
    }
  }
}
