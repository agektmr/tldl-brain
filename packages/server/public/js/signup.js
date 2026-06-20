let EXTENSION_ID = null;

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

// ── Passkey promotion ─────────────────────────────────────────────────────
// Called automatically after a successful signup while the session cookie
// is already set. Never blocks the user — all errors are silently ignored.

async function createPasskeyAfterSignup() {
  if (!window.PublicKeyCredential || !PublicKeyCredential.getClientCapabilities) return;

  const capabilities = await PublicKeyCredential.getClientCapabilities();
  if (!capabilities.passkeyPlatformAuthenticator) return;

  // Phase 1: Get registration options (uses the session cookie set during signup)
  let optionsData;
  try {
    const res = await fetch('/api/auth/passkey/register/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promotion: true }),
    });
    optionsData = await res.json();
    if (!res.ok) return;
  } catch {
    return;
  }

  const { challengeToken, ...options } = optionsData;
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);

  // Phase 2: Create credential on the device
  let credential;
  try {
    credential = await navigator.credentials.create({ publicKey });
  } catch (e) {
    // NotAllowedError/AbortError: user dismissed — that's fine
    // InvalidStateError/SecurityError: configuration issue — silently skip
    return;
  }

  const encodedCredential = credential.toJSON();

  // Phase 3: Verify with server
  try {
    const res = await fetch('/api/auth/passkey/register/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeToken, response: encodedCredential }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (PublicKeyCredential.signalUnknownCredential) {
        await PublicKeyCredential.signalUnknownCredential({
          rpId: window.location.hostname,
          credentialId: encodedCredential.id,
        });
      }
      return;
    }
    const statusEl = document.getElementById('passkeyStatus');
    statusEl.textContent = 'Passkey created with ' + data.name + '. You can sign in with it next time.';
    statusEl.style.display = 'block';
  } catch {
    // Silently ignore — passkey can be added later from Settings
  }
}

// ── Sign-up form ──────────────────────────────────────────────────────────

loadConfig();

let createdUserId = '';
let createdRssToken = '';

document.getElementById('signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('email').value.trim();
  const invitationCode = document.getElementById('invitationCode').value.trim();
  const errorDiv = document.getElementById('error');
  const submitBtn = document.getElementById('submitBtn');

  errorDiv.style.display = 'none';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating account...';

  try {
    const response = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, invitationCode })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Sign up failed');
    }

    // Save credentials for display
    createdUserId = data.userId;
    createdRssToken = data.rssToken;

    if (window.PasswordCredential) {
      const credential = new PasswordCredential({
        id: data.email,
        password: data.rssToken,
      });
      await navigator.credentials.store(credential);
    }

    // Display credentials
    document.getElementById('displayEmail').textContent = data.email;
    document.getElementById('displayRssToken').textContent = data.rssToken;
    document.getElementById('dashboardLink').href = '/dashboard';

    // Show success section, hide signup form
    document.getElementById('signupSection').style.display = 'none';
    document.getElementById('successSection').style.display = 'block';

    // Send session token to extension if installed
    await sendSessionToExtension(data.sessionToken);

    // Passkey promotion: the session cookie is now set, so we can create
    // a passkey immediately. This is fire-and-forget — never blocks the user.
    createPasskeyAfterSignup();

  } catch (err) {
    errorDiv.textContent = err.message;
    errorDiv.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign Up';
  }
});

document.getElementById('copyBtn').addEventListener('click', async () => {
  const credentials = `User ID: ${createdUserId}\nPassword: ${createdRssToken}`;

  try {
    await navigator.clipboard.writeText(credentials);
    document.getElementById('copyBtn').textContent = 'Copied!';
    setTimeout(() => {
      document.getElementById('copyBtn').textContent = 'Copy Credentials';
    }, 2000);
  } catch (err) {
    // Fallback for older browsers
    alert('Please copy these credentials manually:\n\n' + credentials);
  }
});

// Register service worker for PWA
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' })
    .then(() => console.log('Service Worker registered'))
    .catch((err) => console.log('SW registration failed:', err));
}
