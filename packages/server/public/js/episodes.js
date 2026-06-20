/**
 * Episodes page script.
 * Depends on: common.js (handleAuthError, toggleFavoriteEpisode)
 */

function goToPage(page) {
  const params = new URLSearchParams(window.location.search);
  params.set('page', page);
  window.location.href = '/episodes?' + params.toString();
}
