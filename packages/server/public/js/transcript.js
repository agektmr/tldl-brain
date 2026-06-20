/**
 * Transcript page script.
 * Depends on: common.js (syncExtension, logout, toggleFavoriteArticle,
 *   toggleFavoriteEpisode, readdArticle)
 */

syncExtension();

// Floating podcast player
(function () {
  const audio = document.getElementById('podcast-audio');
  const playBtn = document.getElementById('player-play');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const backBtn = document.getElementById('player-back');
  const forwardBtn = document.getElementById('player-forward');
  const speedBtn = document.getElementById('player-speed');
  const seekBar = document.getElementById('player-seek');
  const timeDisplay = document.getElementById('player-time');

  const speeds = [0.8, 1.0, 1.2, 1.5, 2.0];
  const savedSpeed = parseFloat(localStorage.getItem('playbackSpeed'));
  let speedIndex = savedSpeed ? speeds.indexOf(savedSpeed) : -1;
  if (speedIndex < 0) speedIndex = 1;
  audio.playbackRate = speeds[speedIndex];
  speedBtn.textContent = speeds[speedIndex].toFixed(1) + 'x';

  function formatTime(sec) {
    if (!isFinite(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateTimeDisplay() {
    timeDisplay.textContent =
      formatTime(audio.currentTime) + ' / ' + formatTime(audio.duration);
  }

  playBtn.addEventListener('click', function () {
    if (audio.paused) {
      audio.play();
    } else {
      audio.pause();
    }
  });

  audio.addEventListener('play', function () {
    iconPlay.style.display = 'none';
    iconPause.style.display = '';
  });

  audio.addEventListener('pause', function () {
    iconPlay.style.display = '';
    iconPause.style.display = 'none';
  });

  backBtn.addEventListener('click', function () {
    audio.currentTime = Math.max(0, audio.currentTime - 10);
  });

  forwardBtn.addEventListener('click', function () {
    audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 30);
  });

  speedBtn.addEventListener('click', function () {
    speedIndex = (speedIndex + 1) % speeds.length;
    audio.playbackRate = speeds[speedIndex];
    speedBtn.textContent = speeds[speedIndex].toFixed(1) + 'x';
    localStorage.setItem('playbackSpeed', speeds[speedIndex]);
  });

  audio.addEventListener('timeupdate', function () {
    if (audio.duration) {
      seekBar.value = (audio.currentTime / audio.duration) * 100;
    }
    updateTimeDisplay();
    updateActivePararaph();
  });

  audio.addEventListener('loadedmetadata', updateTimeDisplay);

  seekBar.addEventListener('input', function () {
    if (audio.duration) {
      audio.currentTime = (seekBar.value / 100) * audio.duration;
    }
  });

  // LRC paragraph sync
  var lrcData = JSON.parse(
    (document.getElementById('lrc-data') || {}).textContent || '[]'
  );
  var paragraphs = document.querySelectorAll('.script-para');
  var lastActiveIndex = -1;

  function updateActivePararaph() {
    if (lrcData.length === 0) return;

    var currentTime = audio.currentTime;
    var activeIndex = 0;
    for (var i = lrcData.length - 1; i >= 0; i--) {
      if (currentTime >= lrcData[i]) {
        activeIndex = i;
        break;
      }
    }

    if (activeIndex !== lastActiveIndex) {
      paragraphs.forEach(function (p, i) {
        p.classList.toggle('active', i === activeIndex);
      });
      lastActiveIndex = activeIndex;

      if (paragraphs[activeIndex]) {
        paragraphs[activeIndex].scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    }
  }

  // Click-to-seek on paragraphs
  paragraphs.forEach(function (p, i) {
    if (i < lrcData.length) {
      p.addEventListener('click', function () {
        audio.currentTime = lrcData[i];
        if (audio.paused) audio.play();
      });
    }
  });
})();
