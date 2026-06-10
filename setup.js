document.getElementById('grant-btn').addEventListener('click', async () => {
  const statusDiv = document.getElementById('status');
  statusDiv.textContent = '';
  statusDiv.style.color = '#a0a0a0';
  statusDiv.textContent = 'Requesting access...';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Permission granted! Stop the audio stream immediately to release the microphone.
    stream.getTracks().forEach(track => track.stop());
    
    // Save permission status to chrome storage
    await chrome.storage.local.set({
      micPermissionGranted: true,
      micPermissionStatus: {
        state: 'granted',
        source: 'setup-page',
        updatedAt: Date.now()
      }
    });
    
    statusDiv.style.color = '#ffffff';
    statusDiv.textContent = 'Access granted successfully! Auto-closing window...';
    
    setTimeout(() => {
      window.close();
    }, 1500);
  } catch (error) {
    console.error('Microphone permission request failed:', error);
    await chrome.storage.local.set({
      micPermissionGranted: false,
      micPermissionStatus: {
        state: error && error.name === 'NotAllowedError' ? 'denied' : 'prompt',
        source: 'setup-page',
        updatedAt: Date.now()
      }
    });
    statusDiv.style.color = '#ff4444';
    statusDiv.textContent = 'Microphone permission denied. Please allow camera/microphone permissions for the extension in your browser settings (chrome://extensions).';
  }
});
