// API configuration - injected at build time via Vite define
const API_BASE_URL = import.meta.env.APP_BASE_URL as string;

interface StoredAuth {
  sessionToken: string;
}

interface UserInfo {
  userId: string;
  rssToken: string;
}

interface Article {
  id: string;
  url: string;
  title: string;
  hostname: string;
  status: string;
  userStatus: string;
  addedAt: string;
}

// DOM Elements
const loadingEl = document.getElementById('loading')!;
const onboardingEl = document.getElementById('onboarding')!;
const mainEl = document.getElementById('main')!;
const loginBtn = document.getElementById('loginBtn')!;
const addUrlBtn = document.getElementById('addUrlBtn')!;
const settingsBtn = document.getElementById('settingsBtn')!;
const pageTitleEl = document.getElementById('pageTitle')!;
const pageUrlEl = document.getElementById('pageUrl')!;
const saveBtn = document.getElementById('saveBtn')!;
const successMsgEl = document.getElementById('successMsg')!;
const undoBtn = document.getElementById('undoBtn')!;
const recentListEl = document.getElementById('recentList')!;



let currentAuth: StoredAuth | null = null;
let currentUserInfo: UserInfo | null = null;
let currentTab: chrome.tabs.Tab | null = null;
let lastSavedArticleId: string | null = null;

// Initialize popup
async function init() {
  try {
    // Get current tab info
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tab;

    if (tab.title && tab.url) {
      pageTitleEl.textContent = tab.title;
      pageUrlEl.textContent = new URL(tab.url).hostname;
    }

    // Check if user is authenticated with session token
    const stored = await chrome.storage.local.get(['sessionToken']);

    if (stored.sessionToken) {
      currentAuth = { sessionToken: stored.sessionToken };

      // Validate session and get user info
      const userInfo = await validateSession(stored.sessionToken);
      if (userInfo) {
        currentUserInfo = userInfo;
        showMain();
        await loadRecentArticles();
      } else {
        // Session invalid, clear and show login
        await chrome.storage.local.remove(['sessionToken']);
        showOnboarding();
      }
    } else {
      showOnboarding();
    }
  } catch (error) {
    console.error('Init error:', error);
    showOnboarding();
  }
}

// Validate session token and get user info
async function validateSession(sessionToken: string): Promise<UserInfo | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: {
        'Authorization': `Bearer ${sessionToken}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return {
      userId: data.userId,
      rssToken: data.rssToken,
    };
  } catch (error) {
    console.error('Validate session error:', error);
    return null;
  }
}

function showOnboarding() {
  loadingEl.classList.add('hidden');
  onboardingEl.classList.remove('hidden');
  mainEl.classList.add('hidden');
}

function showMain() {
  loadingEl.classList.add('hidden');
  onboardingEl.classList.add('hidden');
  mainEl.classList.remove('hidden');
}

// Open login page in new tab
function openLoginPage() {
  chrome.tabs.create({ url: API_BASE_URL });
}

// Check if URL is an x.com or twitter.com page
function isXDotCom(url: string): boolean {
  try {
    const hostname = new URL(url).hostname;
    return hostname === 'x.com' || hostname === 'twitter.com' ||
           hostname.endsWith('.x.com') || hostname.endsWith('.twitter.com');
  } catch {
    return false;
  }
}

// Extract content from x.com page using content script
async function extractXContent(tabId: number): Promise<{ content: string | null; title: string | null; error: string | null }> {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        let title: string | null = null;

        // Try to get article title
        const articleTitle = document.querySelector('[data-testid="twitter-article-title"]');
        if (articleTitle) {
          title = articleTitle.textContent?.trim() || null;
        }

        // Try primary selector: Twitter Article view
        const articleView = document.querySelector('[data-testid="twitterArticleReadView"]');
        if (articleView) {
          const text = articleView.textContent?.trim();
          if (text && text.length > 0) {
            return { content: text, title, error: null };
          }
        }

        // Try secondary selector: Tweet text
        const tweetTexts = document.querySelectorAll('[data-testid="tweetText"]');
        if (tweetTexts.length > 0) {
          const texts: string[] = [];
          tweetTexts.forEach((el) => {
            const text = el.textContent?.trim();
            if (text) {
              texts.push(text);
            }
          });

          if (texts.length > 0) {
            return { content: texts.join('\n\n'), title, error: null };
          }
        }

        // Neither selector found content
        return {
          content: null,
          title: null,
          error: 'Could not find article or tweet content on this page.',
        };
      },
    });

    if (results && results[0] && results[0].result) {
      return results[0].result;
    }

    return { content: null, title: null, error: 'Script returned no result' };
  } catch (error) {
    console.error('Content extraction error:', error);
    // Provide more specific error messages
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes('Cannot access')) {
      return { content: null, title: null, error: 'Cannot access page. Try refreshing.' };
    }
    if (errorMessage.includes('No tab')) {
      return { content: null, title: null, error: 'Tab not found. Try again.' };
    }
    return { content: null, title: null, error: `Extraction failed: ${errorMessage.substring(0, 50)}` };
  }
}

// Save current article
async function saveArticle() {
  if (!currentAuth || !currentUserInfo || !currentTab?.url || !currentTab?.title || !currentTab?.id) {
    return;
  }

  try {
    saveBtn.setAttribute('disabled', 'true');
    saveBtn.innerHTML = '<span class="btn-icon">...</span> Saving...';

    let content: string | undefined;
    let articleTitle: string = currentTab.title;

    // For x.com, extract content from the page
    if (isXDotCom(currentTab.url)) {
      saveBtn.innerHTML = '<span class="btn-icon">...</span> Extracting...';

      const extraction = await extractXContent(currentTab.id);

      if (extraction.error || !extraction.content) {
        throw new Error(extraction.error || 'Failed to extract content');
      }

      content = extraction.content;
      // Use extracted title if available, otherwise fall back to tab title
      if (extraction.title) {
        articleTitle = extraction.title;
      }
      saveBtn.innerHTML = '<span class="btn-icon">...</span> Summarizing...';
    }

    const response = await fetch(`${API_BASE_URL}/api/articles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${currentAuth.sessionToken}`,
      },
      body: JSON.stringify({
        url: currentTab.url,
        title: articleTitle,
        ...(content && { content }),
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to save article');
    }

    const article = await response.json();
    lastSavedArticleId = article.id;

    // Show success message
    saveBtn.classList.add('hidden');
    successMsgEl.classList.remove('hidden');

    // Reload recent articles
    await loadRecentArticles();

    // Auto-hide success after 5 seconds
    setTimeout(() => {
      successMsgEl.classList.add('hidden');
      saveBtn.classList.remove('hidden');
      saveBtn.removeAttribute('disabled');
      saveBtn.innerHTML = '<span class="btn-icon">+</span> Save for Podcast';
      lastSavedArticleId = null;
    }, 5000);

  } catch (error) {
    console.error('Save error:', error);
    const errorMsg = error instanceof Error ? error.message : 'Error - Try Again';
    saveBtn.innerHTML = `<span class="btn-icon">X</span> ${errorMsg}`;
    saveBtn.removeAttribute('disabled');
  }
}

// Undo last save
async function undoSave() {
  if (!currentAuth || !lastSavedArticleId) {
    return;
  }

  try {
    await fetch(`${API_BASE_URL}/api/articles/${lastSavedArticleId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${currentAuth.sessionToken}`,
      },
    });

    successMsgEl.classList.add('hidden');
    saveBtn.classList.remove('hidden');
    saveBtn.removeAttribute('disabled');
    saveBtn.innerHTML = '<span class="btn-icon">+</span> Save for Podcast';
    lastSavedArticleId = null;

    await loadRecentArticles();

  } catch (error) {
    console.error('Undo error:', error);
  }
}

// Load recent articles
async function loadRecentArticles() {
  if (!currentAuth) return;

  try {
    const response = await fetch(`${API_BASE_URL}/api/articles`, {
      headers: {
        'Authorization': `Bearer ${currentAuth.sessionToken}`,
      },
    });

    if (!response.ok) {
      throw new Error('Failed to load articles');
    }

    const data = await response.json();
    const articles: Article[] = data.articles.slice(0, 5);

    if (articles.length === 0) {
      recentListEl.innerHTML = '<li class="empty-state">No articles saved yet</li>';
      return;
    }

    recentListEl.innerHTML = articles.map(article => `
      <li>
        <span class="title" title="${escapeHtml(article.title)}">${escapeHtml(article.title)}</span>
        <span class="status status-${article.userStatus}">${article.userStatus}</span>
      </li>
    `).join('');

  } catch (error) {
    console.error('Load articles error:', error);
  }
}

// Open settings/dashboard
function openSettings() {
  if (!currentUserInfo) return;
  chrome.tabs.create({ url: `${API_BASE_URL}/dashboard` });
}

// Open add URL page
function openAddUrl() {
  if (!currentUserInfo) return;
  chrome.tabs.create({ url: `${API_BASE_URL}/add` });
}





function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Event listeners
loginBtn.addEventListener('click', openLoginPage);
saveBtn.addEventListener('click', saveArticle);
undoBtn.addEventListener('click', undoSave);
addUrlBtn.addEventListener('click', openAddUrl);
settingsBtn.addEventListener('click', openSettings);


// Listen for storage changes (for when login happens in web)
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.sessionToken?.newValue) {
    // Session token was updated, re-initialize
    init();
  }
});

// Initialize
init();
