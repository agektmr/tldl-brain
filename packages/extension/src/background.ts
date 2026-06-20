// Background service worker for TLDL extension
import config from '../../shared/src/config.json';

// Listen for extension install
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('TLDL extension installed');
  }
});

// Check if origin is allowed based on config
function isOriginAllowed(origin: string): boolean {
  // Check exact matches
  if (config.ALLOWED_ORIGINS.includes(origin)) {
    return true;
  }

  // Check pattern matches
  return config.ALLOWED_ORIGIN_PATTERNS.some(
    (pattern) => new RegExp(pattern).test(origin)
  );
}

// Listen for external messages from the web app (login flow)
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  // Validate sender origin
  const origin = sender.origin || '';

  if (!isOriginAllowed(origin)) {
    console.warn('Message from unauthorized origin:', origin);
    sendResponse({ error: 'Origin not allowed' });
    return false;
  }

  if (message.type === 'TLDL_LOGIN' && message.sessionToken) {
    chrome.storage.local.set({ sessionToken: message.sessionToken })
      .then(() => {
        console.log('Session token stored from web login');
        sendResponse({ success: true });
      })
      .catch((err) => {
        console.error('Failed to store session token:', err);
        sendResponse({ error: err.message });
      });
    return true; // Keep channel open for async response
  }

  if (message.type === 'TLDL_LOGOUT') {
    chrome.storage.local.clear()
      .then(() => {
        console.log('Session cleared from web logout');
        sendResponse({ success: true });
      })
      .catch((err) => {
        console.error('Failed to clear session:', err);
        sendResponse({ error: err.message });
      });
    return true; // Keep channel open for async response
  }

  sendResponse({ error: 'Unknown message type' });
  return false;
});

// Context menu for right-click save (optional enhancement)
// chrome.contextMenus.create({
//   id: 'save-to-tldl',
//   title: 'Save to TLDL Podcast',
//   contexts: ['page', 'link'],
// });

// Handle keyboard shortcut (if configured in manifest)
chrome.commands?.onCommand?.addListener((command) => {
  if (command === 'save-article') {
    // Trigger save from keyboard shortcut
    chrome.action.openPopup();
  }
});

export {};
