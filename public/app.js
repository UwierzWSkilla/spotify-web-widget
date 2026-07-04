const widget = document.getElementById('widget');
const authCard = document.getElementById('authCard');
const authMessage = document.getElementById('authMessage');
const authLink = document.getElementById('authLink');
const titleNode = document.getElementById('title');
const artistNode = document.getElementById('artist');
const coverNode = document.getElementById('cover');
const progressBar = document.getElementById('progressBar');
const timeMetaNode = document.getElementById('timeMeta');
const toggleButton = document.getElementById('toggleButton');

let currentPlayerState = null;

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatRemainingTime(progressMs, durationMs) {
  const remainingMs = Math.max(0, durationMs - progressMs);
  return `${formatTime(progressMs)} / -${formatTime(remainingMs)}`;
}

function showAuthCard(message, linkLabel) {
  authMessage.textContent = message;
  authLink.textContent = linkLabel;
  authCard.classList.remove('hidden');
  widget.classList.add('hidden');
}

function showWidget() {
  authCard.classList.add('hidden');
  widget.classList.remove('hidden');
}

function hideAll() {
  authCard.classList.add('hidden');
  widget.classList.add('hidden');
}

function renderPlayerState(player) {
  currentPlayerState = player;

  if (!player.visible) {
    hideAll();
    return;
  }

  titleNode.textContent = player.title || 'Unknown title';
  artistNode.textContent = player.artist || 'Unknown artist';
  progressBar.style.width = `${player.progressPercent || 0}%`;
  timeMetaNode.textContent = formatRemainingTime(player.progressMs, player.durationMs);
  toggleButton.innerHTML = player.isPlaying ? '&#10074;&#10074;' : '&#9654;';

  if (player.cover) {
    coverNode.src = player.cover;
  } else {
    coverNode.removeAttribute('src');
  }

  showWidget();
}

async function fetchStatus() {
  const response = await fetch('/api/status');
  return response.json();
}

async function fetchNowPlaying() {
  const response = await fetch('/api/now-playing', { cache: 'no-store' });
  const data = await response.json();

  if (!response.ok) {
    throw data;
  }

  return data;
}

async function refresh() {
  try {
    const status = await fetchStatus();

    if (!status.isConfigured) {
      showAuthCard('Set SPOTIFY_CLIENT_ID before starting the server.', 'Spotify app setup required');
      authLink.removeAttribute('href');
      return;
    }

    const player = await fetchNowPlaying();

    if (!player.isAuthenticated) {
      showAuthCard('Authorize Spotify once in your browser, then use this page in OBS.', 'Connect Spotify');
      authLink.href = '/auth/login';
      return;
    }

    authLink.href = '/auth/login';
    renderPlayerState(player);
  } catch (error) {
    const message = typeof error.error === 'string' ? error.error : 'Unable to read Spotify playback state.';
    showAuthCard(message, 'Connect Spotify');
    authLink.href = '/auth/login';
  }
}

async function sendAction(action) {
  const response = await fetch(`/api/player/${action}`, { method: 'POST' });
  if (!response.ok) {
    throw new Error('Player control failed.');
  }
}

document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', async () => {
    const action = button.dataset.action;
    const resolvedAction = action === 'toggle'
      ? currentPlayerState && currentPlayerState.isPlaying ? 'pause' : 'play'
      : action;

    if (!resolvedAction) {
      return;
    }

    try {
      await sendAction(resolvedAction);
      window.setTimeout(refresh, 150);
    } catch {
      showAuthCard('Spotify rejected the control request. Make sure an active Spotify device is open.', 'Reconnect Spotify');
    }
  });
});

refresh();
window.setInterval(refresh, 1000);