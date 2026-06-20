/**
 * Dashboard page script.
 * Depends on: common.js
 */

// --- Sidebar Navigation ---
function initNavigation() {
  const hash = window.location.hash.replace('#', '') || 'episodes';
  switchSection(hash);

  document.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      const section = link.getAttribute('data-section');
      switchSection(section);
      if (window.innerWidth <= 768) {
        closeSidebar();
      }
    });
  });
}

function switchSection(name) {
  document
    .querySelectorAll('.section')
    .forEach((s) => s.classList.remove('active'));
  document
    .querySelectorAll('.nav-link')
    .forEach((l) => l.classList.remove('active'));

  const section = document.getElementById('section-' + name);
  const link = document.querySelector(
    '.nav-link[data-section="' + name + '"]'
  );
  if (section) section.classList.add('active');
  if (link) link.classList.add('active');
  if (name === 'settings') loadPasskeys();
}

function closeNotifPanel() {
  const panel = document.getElementById('notif-panel');
  if (panel) panel.hidden = true;
}

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const willClose = sidebar.classList.contains('open');
  sidebar.classList.toggle('open');
  overlay.classList.toggle('open');
  if (willClose) closeNotifPanel();
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
  closeNotifPanel();
}

// --- Feed Filter ---
function initFeedFilter() {
  const filterContainer = document.getElementById('feedFilter');
  if (!filterContainer) return;

  const STORAGE_KEY = 'tldl_rss_feed_filter';
  const checkboxes = filterContainer.querySelectorAll('.feed-filter-cb');

  let savedState = null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) savedState = JSON.parse(stored);
  } catch (e) {}

  if (savedState && typeof savedState === 'object') {
    checkboxes.forEach(function (cb) {
      if (savedState.hasOwnProperty(cb.value)) {
        cb.checked = savedState[cb.value];
      }
    });
  }

  function applyFilter() {
    const checkedFeeds = new Set();
    checkboxes.forEach(function (cb) {
      if (cb.checked) checkedFeeds.add(cb.value);
    });

    document.querySelectorAll('.feed-entry-row').forEach(function (row) {
      const feedId = row.getAttribute('data-feed-id');
      row.style.display = checkedFeeds.has(feedId) ? '' : 'none';
    });

    const state = {};
    checkboxes.forEach(function (cb) {
      state[cb.value] = cb.checked;
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  applyFilter();

  checkboxes.forEach(function (cb) {
    cb.addEventListener('change', applyFilter);
  });
}

initNavigation();
initFeedFilter();

// --- Extension Sync ---
syncExtension();

// --- Settings ---
function initLocalTime() {
  const utcHour =
    parseInt(document.getElementById('utcHour').value) || 0;
  const now = new Date();
  const utcDate = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), utcHour, 0)
  );
  const localHour = utcDate.getHours();
  document.getElementById('localTimeInput').value =
    String(localHour).padStart(2, '0') + ':00';
}
initLocalTime();

document
  .getElementById('localTimeInput')
  .addEventListener('input', function () {
    const [hours] = this.value.split(':').map(Number);
    if (!isNaN(hours)) {
      const now = new Date();
      const localDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        hours,
        0
      );
      const utcHour = localDate.getUTCHours();
      document.getElementById('utcHour').value = utcHour;
      document.getElementById('utcDisplay').textContent = utcHour;
    }
  });

async function saveSettings() {
  const btn = document.getElementById('saveBtn');
  const status = document.getElementById('saveStatus');
  btn.disabled = true;
  status.textContent = 'Saving...';
  status.style.color = 'var(--text-muted)';
  try {
    const response = await fetch('/dashboard/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        time: parseInt(document.getElementById('utcHour').value) || 0,
        voice: document.getElementById('voice').value,
        language: document.getElementById('language').value,
      }),
    });
    if (handleAuthError(response)) return;
    if (response.ok) {
      status.textContent = '\u2713 Saved!';
      status.style.color = 'var(--success)';
    } else {
      throw new Error('Failed to save');
    }
  } catch (e) {
    status.textContent = '\u2717 Error saving';
    status.style.color = 'var(--error)';
  }
  btn.disabled = false;
  setTimeout(() => {
    status.textContent = '';
  }, 3000);
}

// --- Webhook Providers ---

async function addWebhookProvider() {
  const select = document.getElementById('webhookProviderSelect');
  const provider = select && select.value;
  if (!provider) return;
  try {
    const response = await fetch(`/dashboard/webhook-providers/${encodeURIComponent(provider)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed to add');
    window.location.reload();
  } catch (e) {
    alert('Failed to add provider');
  }
}

async function saveWebhookProvider(provider) {
  const status = document.getElementById(`webhookStatus-${provider}`);
  const secretEl = document.getElementById(`webhookSecret-${provider}`);
  const secret = secretEl ? secretEl.value.trim() : '';

  const config = {};
  document.querySelectorAll(`[id^="webhookField-${provider}-"]`).forEach((el) => {
    const fieldKey = el.id.substring(`webhookField-${provider}-`.length);
    const value = el.value.trim();
    if (value) config[fieldKey] = value;
  });

  status.textContent = 'Saving...';
  status.style.color = 'var(--text-muted)';
  try {
    const response = await fetch(`/dashboard/webhook-providers/${encodeURIComponent(provider)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookSecret: secret || undefined, config }),
    });
    if (handleAuthError(response)) return;
    if (response.ok) {
      status.textContent = '\u2713 Saved!';
      status.style.color = 'var(--success)';
    } else {
      throw new Error('Failed to save');
    }
  } catch (e) {
    status.textContent = '\u2717 Error saving';
    status.style.color = 'var(--error)';
  }
  setTimeout(() => {
    status.textContent = '';
  }, 3000);
}

async function removeWebhookProvider(provider) {
  if (!confirm(`Remove the "${provider}" webhook provider?`)) return;
  try {
    const response = await fetch(`/dashboard/webhook-providers/${encodeURIComponent(provider)}`, {
      method: 'DELETE',
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed to remove');
    window.location.reload();
  } catch (e) {
    alert('Failed to remove provider');
  }
}

// --- Passkey Management ---

let _passkeyUserId = null;
let _userEmail = null;
let _loadedCredentials = [];

async function checkPasskeyCapability() {
  if (
    !window.PublicKeyCredential ||
    !PublicKeyCredential.getClientCapabilities
  )
    return false;
  const caps = await PublicKeyCredential.getClientCapabilities();
  return !!caps.passkeyPlatformAuthenticator;
}

async function loadPasskeys() {
  const listEl = document.getElementById('passkeyList');
  const wrapEl = document.getElementById('passkeyRegisterWrap');
  const msgEl = document.getElementById('passkeyMessage');
  if (!listEl) return;

  if (wrapEl)
    wrapEl.style.display = (await checkPasskeyCapability())
      ? 'block'
      : 'none';
  if (msgEl) msgEl.textContent = '';
  listEl.innerHTML =
    '<p style="color:var(--text-muted);font-size:0.9rem;">Loading\u2026</p>';

  let data;
  try {
    const res = await fetch('/api/auth/passkey/credentials');
    data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load passkeys');
  } catch (e) {
    listEl.innerHTML =
      '<p style="color:var(--error);font-size:0.9rem;">' +
      e.message +
      '</p>';
    return;
  }

  _passkeyUserId = data.passkeyUserId;
  _userEmail = data.email;
  _loadedCredentials = data.credentials;
  renderPasskeyList(listEl, data.credentials);

  if (_passkeyUserId && PublicKeyCredential.signalAllAcceptedCredentials) {
    await PublicKeyCredential.signalAllAcceptedCredentials({
      rpId: window.location.hostname,
      userId: _passkeyUserId,
      allAcceptedCredentialIds: data.credentials.map((c) => c.id),
    });
  }
}

function renderPasskeyList(listEl, credentials) {
  if (!credentials || credentials.length === 0) {
    listEl.innerHTML =
      '<p style="color:var(--text-muted);font-size:0.9rem;padding:0.5rem 0;">No passkeys registered yet.</p>';
    return;
  }

  const items = credentials
    .map((cred) => {
      const regDate = new Date(cred.registeredAt).toLocaleDateString();
      const lastDate = cred.lastUsedAt
        ? new Date(cred.lastUsedAt).toLocaleDateString()
        : 'Never';
      const iconHtml = cred.providerIcon
        ? '<img src="' + cred.providerIcon + '" class="passkey-icon" alt="">'
        : '<div class="passkey-icon passkey-icon-fallback"></div>';
      return (
        '<div class="passkey-item" data-cred-id="' +
        cred.id +
        '">' +
        '<div class="passkey-info">' +
        iconHtml +
        '<div class="passkey-details">' +
        '<span class="passkey-name"></span>' +
        '<span class="passkey-dates">Registered: ' +
        regDate +
        ' \u00b7 Last used: ' +
        lastDate +
        '</span>' +
        '</div>' +
        '</div>' +
        '<div class="passkey-actions">' +
        '<button class="btn-passkey-rename" data-cred-id="' +
        cred.id +
        '">Rename</button>' +
        '<button class="btn-passkey-delete" data-cred-id="' +
        cred.id +
        '">Delete</button>' +
        '</div>' +
        '</div>'
      );
    })
    .join('');

  listEl.innerHTML =
    '<div class="passkey-list" id="passkeyListInner">' + items + '</div>';

  credentials.forEach((cred) => {
    const nameEl = listEl.querySelector(
      '[data-cred-id="' + cred.id + '"] .passkey-name'
    );
    if (nameEl) nameEl.textContent = cred.name || 'Unknown passkey';
  });

  document
    .getElementById('passkeyListInner')
    .addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const credId = btn.dataset.credId;
      if (btn.classList.contains('btn-passkey-rename'))
        await renamePasskey(credId);
      else if (btn.classList.contains('btn-passkey-delete'))
        await deletePasskey(credId);
    });
}

async function renamePasskey(credentialId) {
  const cred = _loadedCredentials.find((c) => c.id === credentialId);
  const newName = prompt(
    'Enter a new name for this passkey:',
    cred ? cred.name : ''
  );
  if (
    !newName ||
    !newName.trim() ||
    newName.trim() === (cred ? cred.name : '')
  )
    return;

  const msgEl = document.getElementById('passkeyMessage');
  try {
    const res = await fetch(
      '/api/auth/passkey/credentials/' + encodeURIComponent(credentialId),
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() }),
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to rename passkey');

    if (_passkeyUserId && PublicKeyCredential.signalCurrentUserDetails) {
      await PublicKeyCredential.signalCurrentUserDetails({
        rpId: window.location.hostname,
        userId: _passkeyUserId,
        name: _userEmail,
        displayName: _userEmail,
      });
    }

    await loadPasskeys();
    if (msgEl) {
      msgEl.textContent = 'Passkey renamed to "' + data.name + '"';
      msgEl.style.color = 'var(--success)';
      setTimeout(() => {
        if (msgEl) msgEl.textContent = '';
      }, 3000);
    }
  } catch (e) {
    if (msgEl) {
      msgEl.textContent = e.message;
      msgEl.style.color = 'var(--error)';
    }
  }
}

async function deletePasskey(credentialId) {
  if (
    !confirm(
      'Remove this passkey? You will no longer be able to sign in with it.'
    )
  )
    return;

  const msgEl = document.getElementById('passkeyMessage');
  try {
    const res = await fetch(
      '/api/auth/passkey/credentials/' + encodeURIComponent(credentialId),
      {
        method: 'DELETE',
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete passkey');

    await loadPasskeys();
  } catch (e) {
    if (msgEl) {
      msgEl.textContent = e.message;
      msgEl.style.color = 'var(--error)';
    }
  }
}

async function registerPasskey() {
  const btn = document.getElementById('passkeyRegisterBtn');
  const msgEl = document.getElementById('passkeyMessage');

  btn.disabled = true;
  btn.textContent = 'Creating passkey\u2026';
  if (msgEl) msgEl.textContent = '';

  let optionsData;
  try {
    const res = await fetch('/api/auth/passkey/register/options', {
      method: 'POST',
    });
    optionsData = await res.json();
    if (!res.ok)
      throw new Error(optionsData.error || 'Failed to get options');
  } catch (e) {
    if (msgEl) {
      msgEl.textContent = e.message;
      msgEl.style.color = 'var(--error)';
    }
    btn.disabled = false;
    btn.textContent = 'Add a passkey';
    return;
  }

  const { challengeToken, ...options } = optionsData;
  const publicKey =
    PublicKeyCredential.parseCreationOptionsFromJSON(options);

  let credential;
  try {
    credential = await navigator.credentials.create({ publicKey });
  } catch (e) {
    if (e.name === 'InvalidStateError') {
      if (msgEl) {
        msgEl.textContent =
          'A passkey already exists for this device.';
        msgEl.style.color = 'var(--error)';
      }
    } else if (
      e.name !== 'NotAllowedError' &&
      e.name !== 'AbortError'
    ) {
      if (msgEl) {
        msgEl.textContent =
          'Failed to create passkey: ' + e.message;
        msgEl.style.color = 'var(--error)';
      }
    }
    btn.disabled = false;
    btn.textContent = 'Add a passkey';
    return;
  }

  const encodedCredential = credential.toJSON();

  try {
    const res = await fetch('/api/auth/passkey/register/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeToken,
        response: encodedCredential,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (PublicKeyCredential.signalUnknownCredential) {
        await PublicKeyCredential.signalUnknownCredential({
          rpId: window.location.hostname,
          credentialId: encodedCredential.id,
        });
      }
      throw new Error(data.error || 'Verification failed');
    }
    await loadPasskeys();
    if (msgEl) {
      msgEl.textContent =
        'Passkey "' + data.name + '" registered successfully!';
      msgEl.style.color = 'var(--success)';
      setTimeout(() => {
        if (msgEl) msgEl.textContent = '';
      }, 4000);
    }
  } catch (e) {
    if (msgEl) {
      msgEl.textContent = e.message;
      msgEl.style.color = 'var(--error)';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add a passkey';
  }
}

// --- RSS Feed Actions ---
async function addRssFeed() {
  const urlInput = document.getElementById('rssUrlInput');
  const statusEl = document.getElementById('rssAddStatus');
  const url = urlInput.value.trim();

  if (!url) {
    statusEl.textContent = 'Please enter an RSS feed URL.';
    statusEl.style.color = 'var(--warning)';
    return;
  }

  statusEl.textContent = 'Validating feed...';
  statusEl.style.color = 'var(--text-muted)';

  try {
    const response = await fetch('/api/rss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    if (handleAuthError(response)) return;
    const data = await response.json();

    if (response.ok) {
      statusEl.textContent = '\u2713 Feed added: ' + (data.title || url);
      statusEl.style.color = 'var(--success)';
      urlInput.value = '';
      setTimeout(() => window.location.reload(), 1000);
    } else {
      statusEl.textContent =
        '\u2717 ' + (data.error || 'Failed to add feed');
      statusEl.style.color = 'var(--error)';
    }
  } catch (e) {
    statusEl.textContent = '\u2717 Network error. Please try again.';
    statusEl.style.color = 'var(--error)';
  }

  setTimeout(() => {
    statusEl.textContent = '';
  }, 5000);
}

async function deleteFeed(feedId, button) {
  if (!confirm('Unsubscribe from this feed?')) return;
  button.disabled = true;
  button.textContent = '...';
  try {
    const response = await fetch('/api/rss/' + feedId, {
      method: 'DELETE',
    });
    if (handleAuthError(response)) return;
    if (response.ok) {
      const row = document.querySelector(
        'tr[data-feed-id="' + feedId + '"]'
      );
      if (row) row.remove();
    } else {
      throw new Error('Failed to delete');
    }
  } catch (e) {
    alert('Failed to unsubscribe. Please try again.');
    button.disabled = false;
    button.textContent = '\u2715';
  }
}

async function addEntryToArticles(entryId, button) {
  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = '...';
  try {
    const response = await fetch('/api/rss/entries/' + entryId + '/add', {
      method: 'POST',
    });
    if (handleAuthError(response)) return;
    const data = await response.json();
    if (response.ok || response.status === 200) {
      button.textContent = '\u2713';
      button.style.color = 'var(--success)';
      button.style.borderColor = 'var(--success)';
    } else {
      throw new Error(data.error || 'Failed');
    }
  } catch (e) {
    alert('Failed to add article. ' + e.message);
    button.disabled = false;
    button.textContent = originalText;
  }
}

(function() {
  const input = document.getElementById('gemini-key-input');
  const save = document.getElementById('gemini-key-save');
  const remove = document.getElementById('gemini-key-remove');
  const toggle = document.getElementById('gemini-key-toggle');
  const feedback = document.getElementById('gemini-key-feedback');
  const status = document.getElementById('gemini-key-status');
  if (!save || !remove) return;

  if (toggle) {
    toggle.addEventListener('click', () => {
      input.type = input.type === 'password' ? 'text' : 'password';
      toggle.textContent = input.type === 'password' ? 'Show' : 'Hide';
    });
  }

  save.addEventListener('click', async () => {
    const value = input.value.trim();
    if (!value) {
      feedback.textContent = 'Enter a key first.';
      feedback.className = 'text-sm status-warn';
      return;
    }
    feedback.textContent = 'Validating\u2026';
    feedback.className = 'text-sm';
    save.disabled = true;
    try {
      const res = await fetch('/api/users/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: value }),
      });
      const body = await res.json();
      if (!res.ok) {
        feedback.textContent = body.message || body.error || 'Invalid key';
        feedback.className = 'text-sm status-warn';
      } else {
        feedback.textContent = 'Saved.';
        feedback.className = 'text-sm status-ok';
        input.value = '';
        if (status) {
          status.innerHTML = '<span class="status-ok">Configured \u2022 validated <span id="gemini-key-validated">' + new Date().toISOString().split('T')[0] + '</span></span>';
        }
      }
    } catch (err) {
      feedback.textContent = String(err);
      feedback.className = 'text-sm status-warn';
    } finally {
      save.disabled = false;
    }
  });

  remove.addEventListener('click', async () => {
    if (!confirm('Remove your Gemini API key? Processing will pause until you add one again.')) return;
    remove.disabled = true;
    try {
      const res = await fetch('/api/users/config/gemini-key', { method: 'DELETE' });
      if (res.ok) {
        feedback.textContent = 'Removed.';
        feedback.className = 'text-sm';
        if (status) status.innerHTML = '<span class="status-warn">Not configured \u2014 processing is paused</span>';
      } else {
        feedback.textContent = 'Failed to remove';
        feedback.className = 'text-sm status-warn';
      }
    } finally {
      remove.disabled = false;
    }
  });
})();

(function() {
  const bell = document.getElementById('notif-bell');
  const panel = document.getElementById('notif-panel');
  const list = document.getElementById('notif-list');
  const badge = document.getElementById('notif-count');
  const markAll = document.getElementById('notif-mark-all');
  if (!bell || !panel || !list) return;

  async function refresh() {
    try {
      const cnt = await (await fetch('/api/notifications/unread-count')).json();
      if (cnt.count > 0) {
        badge.hidden = false;
        badge.textContent = String(cnt.count);
      } else {
        badge.hidden = true;
      }
    } catch {}
  }

  async function loadList() {
    list.innerHTML = '';
    let body;
    try {
      const res = await fetch('/api/notifications?limit=25');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      body = await res.json();
    } catch {
      const li = document.createElement('li');
      li.className = 'notif-empty';
      li.textContent = 'Failed to load notifications.';
      list.appendChild(li);
      return;
    }
    if (!body.notifications.length) {
      list.innerHTML = '<li class="notif-empty">No notifications.</li>';
      return;
    }
    const SEVERITIES = new Set(['info', 'warning', 'error']);
    for (const n of body.notifications) {
      const li = document.createElement('li');
      li.className = 'notif-item' +
        (SEVERITIES.has(n.severity) ? ' notif-' + n.severity : '') +
        (n.readAt ? ' read' : '');

      const msg = document.createElement('div');
      msg.className = 'notif-msg';
      msg.textContent = n.message;
      li.appendChild(msg);

      const meta = document.createElement('div');
      meta.className = 'notif-meta';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = new Date(n.createdAt).toLocaleString();
      meta.appendChild(timeSpan);

      if (!n.readAt) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.read = n.id;
        btn.textContent = 'Mark read';
        btn.addEventListener('click', async () => {
          await fetch('/api/notifications/' + encodeURIComponent(n.id) + '/read', { method: 'POST' });
          await loadList();
          await refresh();
        });
        meta.appendChild(document.createTextNode(' '));
        meta.appendChild(btn);
      }

      li.appendChild(meta);
      list.appendChild(li);
    }
  }

  bell.addEventListener('click', async (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    if (!panel.hidden) await loadList();
  });

  panel.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.addEventListener('click', () => {
    if (!panel.hidden) panel.hidden = true;
  });

  markAll?.addEventListener('click', async () => {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    await loadList();
    await refresh();
  });

  refresh();
  setInterval(refresh, 60_000);
})();

(function() {
  const buttons = Array.from(document.querySelectorAll('button[data-job]'));
  const area = document.getElementById('job-runs-area');
  if (!buttons.length) return;

  const TYPE_LABEL = { summarizer: 'Summarizer', podcaster: 'Podcaster' };
  let pollTimer = null;

  function setButtonState(type, state) {
    const btn = document.getElementById('run-' + type);
    if (!btn) return;
    if (state === 'running') {
      btn.disabled = true;
      btn.textContent = TYPE_LABEL[type] + ' running…';
    } else if (state === 'queued') {
      btn.disabled = true;
      btn.textContent = TYPE_LABEL[type] + ' queued…';
    } else {
      btn.disabled = false;
      btn.textContent = type === 'summarizer' ? 'Summarize new articles' : 'Generate podcast now';
    }
  }

  function renderArea(active, queued) {
    if (!area) return;
    if (!active && (!queued || !queued.length)) {
      area.hidden = true;
      area.innerHTML = '';
      return;
    }
    area.hidden = false;
    const items = [];
    if (active) {
      items.push('<div class="job-run job-run-running"><span class="dot"></span>' +
        TYPE_LABEL[active.type] + ' running…</div>');
    }
    for (const q of (queued || [])) {
      items.push('<div class="job-run job-run-queued">' + TYPE_LABEL[q.type] + ' queued</div>');
    }
    area.innerHTML = items.join('');
  }

  async function refreshStatus() {
    let body;
    try {
      const res = await fetch('/api/jobs/status');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      body = await res.json();
    } catch {
      return;
    }
    const active = body.active;
    const queued = body.queued || [];
    const states = { summarizer: 'idle', podcaster: 'idle' };
    if (active) states[active.type] = 'running';
    for (const q of queued) {
      if (states[q.type] === 'idle') states[q.type] = 'queued';
    }
    setButtonState('summarizer', states.summarizer);
    setButtonState('podcaster', states.podcaster);
    renderArea(active, queued);

    if (active || queued.length) {
      if (!pollTimer) pollTimer = setInterval(refreshStatus, 5000);
    } else {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }
  }

  async function runJob(type) {
    const btn = document.getElementById('run-' + type);
    if (btn) btn.disabled = true;
    try {
      const res = await fetch('/api/jobs/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert('Failed to run ' + type + ': ' + (err.error || res.status));
      }
    } catch (e) {
      alert('Failed to run ' + type + ': ' + e.message);
    }
    await refreshStatus();
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => runJob(btn.dataset.job));
  }
  refreshStatus();
})();
