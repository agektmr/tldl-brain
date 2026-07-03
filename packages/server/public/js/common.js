/**
 * Shared utilities used across multiple pages.
 */

// Read EXTENSION_ID from meta tag injected by the server.
const EXTENSION_ID = document.querySelector('meta[name="extension-id"]')?.content || '';

function handleAuthError(response) {
  if (response.status === 401) {
    window.location.href = '/';
    return true;
  }
  return false;
}

async function sendSessionToExtension(token) {
  if (!EXTENSION_ID || EXTENSION_ID === 'YOUR_EXTENSION_ID' || !token) {
    return;
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await chrome.runtime.sendMessage(EXTENSION_ID, {
        type: 'TLDL_LOGIN',
        sessionToken: token,
      });
      console.log('Session sent to extension');
    } catch (e) {
      console.log('Extension not available:', e.message);
    }
  }
}

async function syncExtension() {
  try {
    const response = await fetch('/api/auth/me');
    if (response.ok) {
      const data = await response.json();
      if (data.sessionToken) {
        await sendSessionToExtension(data.sessionToken);
      }
    }
  } catch (e) {
    console.error('Failed to sync extension:', e);
  }
}

async function sendLogoutToExtension() {
  if (!EXTENSION_ID || EXTENSION_ID === 'YOUR_EXTENSION_ID') {
    return;
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await chrome.runtime.sendMessage(EXTENSION_ID, {
        type: 'TLDL_LOGOUT',
      });
      console.log('Logout sent to extension');
    } catch (e) {
      console.log('Extension not available:', e.message);
    }
  }
}

async function logout() {
  if (!confirm('Are you sure you want to log off?')) return;
  try {
    await sendLogoutToExtension();
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) {
      window.location.href = '/';
    }
  } catch (e) {
    console.error('Logout failed:', e);
  }
}

async function toggleFavoriteArticle(articleId, button) {
  const isActive = button.classList.contains('active');
  const newState = !isActive;
  button.classList.toggle('active', newState);
  try {
    const response = await fetch('/api/articles/' + articleId + '/favorite', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavorite: newState }),
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed');
  } catch (e) {
    button.classList.toggle('active', isActive);
  }
}

async function toggleFavoriteEpisode(episodeId, button) {
  const isActive = button.classList.contains('active');
  const newState = !isActive;
  button.classList.toggle('active', newState);
  try {
    const response = await fetch('/api/episodes/' + episodeId + '/favorite', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavorite: newState }),
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed');
  } catch (e) {
    button.classList.toggle('active', isActive);
  }
}

async function readdArticle(articleId, button) {
  button.disabled = true;
  button.textContent = '...';
  try {
    const response = await fetch('/api/articles/' + articleId + '/readd', {
      method: 'POST',
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed to re-add');
    button.textContent = '\u2713';
    button.style.color = 'var(--success)';
    button.style.borderColor = 'var(--success)';
  } catch (e) {
    alert('Failed to add article. Please try again.');
    button.disabled = false;
    button.textContent = '\u2795';
  }
}

async function editTitle(articleId, button) {
  const row = document.querySelector('tr[data-article-id="' + articleId + '"]');
  if (!row) return;
  const titleSpan = row.querySelector('.article-title');
  if (!titleSpan) return;

  const link = titleSpan.querySelector('a');
  const currentTitle = link.textContent;
  const href = link.getAttribute('href');

  const input = document.createElement('input');
  input.type = 'text';
  input.value = currentTitle;
  input.className = 'title-edit-input';
  titleSpan.replaceWith(input);
  input.focus();
  input.select();

  async function save() {
    const newTitle = input.value.trim();
    if (!newTitle || newTitle === currentTitle) {
      cancel();
      return;
    }
    input.disabled = true;
    try {
      const response = await fetch('/api/articles/' + articleId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      });
      if (handleAuthError(response)) return;
      if (!response.ok) throw new Error('Failed to update');
      const span = document.createElement('span');
      span.className = 'article-title';
      span.innerHTML =
        '<a href="' +
        href +
        '" target="_blank">' +
        newTitle
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;') +
        '</a>';
      input.replaceWith(span);
    } catch (e) {
      alert('Failed to update title. Please try again.');
      cancel();
    }
  }

  function cancel() {
    const span = document.createElement('span');
    span.className = 'article-title';
    span.innerHTML =
      '<a href="' +
      href +
      '" target="_blank">' +
      currentTitle
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;') +
      '</a>';
    input.replaceWith(span);
  }

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
    if (e.key === 'Escape') {
      cancel();
    }
  });
  input.addEventListener('blur', function () {
    setTimeout(function () {
      if (document.contains(input)) save();
    }, 150);
  });
}

async function deleteArticle(articleId, button) {
  if (!confirm('Remove this article from your list?')) return;
  button.disabled = true;
  button.textContent = '...';
  try {
    const response = await fetch('/api/articles/' + articleId, {
      method: 'DELETE',
    });
    if (handleAuthError(response)) return;
    if (response.ok) {
      document
        .querySelectorAll('tr[data-article-id="' + articleId + '"]')
        .forEach((row) => row.remove());
    } else {
      throw new Error('Failed to delete');
    }
  } catch (e) {
    alert('Failed to remove article. Please try again.');
    button.disabled = false;
    button.textContent = '\u2715';
  }
}

async function approveSocialDraft(articleId, button) {
  button.disabled = true;
  button.textContent = 'Approving\u2026';
  try {
    const response = await fetch('/api/articles/' + articleId + '/social-status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved' }),
    });
    if (handleAuthError(response)) return;
    if (response.ok) {
      button.textContent = 'Approved \u2714';
      button.disabled = true;
    } else {
      throw new Error('Failed');
    }
  } catch (e) {
    alert('Failed to approve. Please try again.');
    button.disabled = false;
    button.textContent = 'Approve';
  }
}

async function updateSocialStatus(articleId, select) {
  const status = select.value;
  select.disabled = true;
  try {
    const response = await fetch('/api/articles/' + articleId + '/social-status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (handleAuthError(response)) return;
    if (!response.ok) throw new Error('Failed');
  } catch (e) {
    alert('Failed to update status. Please try again.');
  } finally {
    select.disabled = false;
  }
}
