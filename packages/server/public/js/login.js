let EXTENSION_ID = null;
let abortController = null;

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    const config = await response.json();
    EXTENSION_ID = config.EXTENSION_ID;
  } catch (e) {
    console.log('Failed to load config:', e.message);
  }
}

async function sendSessionToExtension(sessionToken) {
  if (!EXTENSION_ID || EXTENSION_ID === 'YOUR_EXTENSION_ID') {
    console.log('Extension ID not configured');
    return;
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await chrome.runtime.sendMessage(EXTENSION_ID, {
        type: 'TLDL_LOGIN',
        sessionToken
      });
      console.log('Session sent to extension');
    } catch (e) {
      console.log('Extension not available:', e.message);
    }
  }
}

function showError(message) {
  const errorDiv = document.getElementById('error');
  if (message) {
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';
  } else {
    errorDiv.style.display = 'none';
  }
}

// ── Conditional mediation (passkey autofill in email field) ─────────────

async function startConditionalMediation() {
  if (!window.PublicKeyCredential || !PublicKeyCredential.getClientCapabilities) return;

  const capabilities = await PublicKeyCredential.getClientCapabilities();
  if (!capabilities.conditionalGet) return;

  abortController = new AbortController();

  let optionsData;
  try {
    const optionsRes = await fetch('/api/auth/passkey/login/options', { method: 'POST' });
    optionsData = await optionsRes.json();
    if (!optionsRes.ok) throw new Error(optionsData.error || 'Failed to get options');
  } catch (e) {
    return; // silently ignore — the regular login form is still available
  }

  const { challengeToken, ...options } = optionsData;
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);

  // Phase 1: Wait for the user to select a passkey from the autofill dropdown
  let credential;
  try {
    credential = await navigator.credentials.get({
      publicKey,
      signal: abortController.signal,
      mediation: 'conditional',
    });
  } catch (e) {
    if (e.name === 'AbortError' || e.name === 'NotAllowedError') return;
    return; // other errors — fall through to password form
  }

  const encodedCredential = credential.toJSON();

  // Phase 2: Verify with the server
  try {
    const verifyRes = await fetch('/api/auth/passkey/login/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeToken, response: encodedCredential }),
    });
    const data = await verifyRes.json();
    if (!verifyRes.ok) {
      if (verifyRes.status === 404 && PublicKeyCredential.signalUnknownCredential) {
        await PublicKeyCredential.signalUnknownCredential({
          rpId: window.location.hostname,
          credentialId: encodedCredential.id,
        });
      }
      throw new Error(data.error || 'Authentication failed');
    }
    await sendSessionToExtension(data.sessionToken);
    window.location.href = '/dashboard';
  } catch (e) {
    showError(e.message || 'Authentication failed');
  }
}

// ── Explicit passkey button click ────────────────────────────────────────

async function signInWithPasskey() {
  // Abort any ongoing conditional mediation before starting a modal flow
  if (abortController) {
    abortController.abort();
    abortController = null;
  }

  if (!window.PublicKeyCredential || !PublicKeyCredential.getClientCapabilities) {
    showError('Passkeys are not supported in this browser.');
    return;
  }

  const capabilities = await PublicKeyCredential.getClientCapabilities();
  if (!capabilities.passkeyPlatformAuthenticator) {
    showError('A platform authenticator is not available on this device.');
    return;
  }

  const passkeyBtn = document.getElementById('passkeyBtn');
  passkeyBtn.disabled = true;
  passkeyBtn.textContent = 'Authenticating…';
  showError('');

  let optionsData;
  try {
    const optionsRes = await fetch('/api/auth/passkey/login/options', { method: 'POST' });
    optionsData = await optionsRes.json();
    if (!optionsRes.ok) throw new Error(optionsData.error || 'Failed to get options');
  } catch (e) {
    showError(e.message || 'Failed to get authentication options');
    passkeyBtn.disabled = false;
    passkeyBtn.textContent = 'Sign in with passkey';
    return;
  }

  const { challengeToken, ...options } = optionsData;
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);

  abortController = new AbortController();

  // Phase 1: Get credential from the authenticator
  let credential;
  try {
    credential = await navigator.credentials.get({
      publicKey,
      signal: abortController.signal,
    });
  } catch (e) {
    if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') {
      showError('Authentication failed.');
    }
    // Restart conditional mediation so the autofill hint remains active
    startConditionalMediation();
    passkeyBtn.disabled = false;
    passkeyBtn.textContent = 'Sign in with passkey';
    return;
  }

  const encodedCredential = credential.toJSON();

  // Phase 2: Verify with the server
  try {
    const verifyRes = await fetch('/api/auth/passkey/login/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeToken, response: encodedCredential }),
    });
    const data = await verifyRes.json();
    if (!verifyRes.ok) {
      if (verifyRes.status === 404 && PublicKeyCredential.signalUnknownCredential) {
        await PublicKeyCredential.signalUnknownCredential({
          rpId: window.location.hostname,
          credentialId: encodedCredential.id,
        });
      }
      throw new Error(data.error || 'Authentication failed');
    }
    await sendSessionToExtension(data.sessionToken);
    window.location.href = '/dashboard';
  } catch (e) {
    showError(e.message || 'Authentication failed');
    startConditionalMediation();
  } finally {
    passkeyBtn.disabled = false;
    passkeyBtn.textContent = 'Sign in with passkey';
  }
}

// ── Password login form ──────────────────────────────────────────────────

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('email').value.trim();
  const rssToken = document.getElementById('rssToken').value.trim();
  const submitBtn = document.getElementById('submitBtn');

  showError('');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Logging in…';

  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, rssToken })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Login failed');
    }

    await sendSessionToExtension(data.sessionToken);
    window.location.href = '/dashboard';
  } catch (err) {
    showError(err.message);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Login';
  }
});

// ── Init ─────────────────────────────────────────────────────────────────

loadConfig();
startConditionalMediation();

// Register service worker for PWA
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' })
    .then(() => console.log('Service Worker registered'))
    .catch((err) => console.log('SW registration failed:', err));
}
