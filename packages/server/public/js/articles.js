/**
 * Articles page script.
 * Depends on: common.js (handleAuthError, editTitle, toggleFavoriteArticle,
 *   readdArticle, deleteArticle)
 */

function goToPage(page) {
  const params = new URLSearchParams(window.location.search);
  params.set('page', page);
  window.location.href = '/articles?' + params.toString();
}
