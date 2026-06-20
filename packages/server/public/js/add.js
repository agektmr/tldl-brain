/**
 * Add article page script.
 * Depends on: common.js
 */

syncExtension();

const form = document.getElementById('addForm');
const submitBtn = document.getElementById('submitBtn');
const urlInput = document.getElementById('url');
const alertContainer = document.getElementById('alertContainer');

function showAlert(message, type) {
  alertContainer.innerHTML =
    '<div class="alert alert-' + type + '">' + message + '</div>';
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const url = urlInput.value.trim();
  if (!url) {
    showAlert('\u2717 URL is required', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Adding...';
  alertContainer.innerHTML = '';

  try {
    const response = await fetch('/add', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url }),
    });

    if (handleAuthError(response)) return;

    const data = await response.json();

    if (response.ok && data.success) {
      showAlert(
        '\u2713 ' + (data.message || 'Article added successfully!'),
        'success'
      );
      urlInput.value = '';
    } else {
      showAlert(
        '\u2717 ' + (data.error || 'Failed to add article'),
        'error'
      );
    }
  } catch (error) {
    console.error('Submit error:', error);
    showAlert('\u2717 Network error. Please try again.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add Article';
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then(() => console.log('Service Worker registered'))
    .catch((err) => console.log('SW registration failed:', err));
}
