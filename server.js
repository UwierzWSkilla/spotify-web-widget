const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();

const PORT = Number(process.env.PORT || 43123);
const HOST = process.env.HOST || '127.0.0.1';
const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || '';
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || `http://${HOST}:${PORT}/auth/callback`;
const TOKEN_FILE = path.join(__dirname, '.spotify-auth.json');
const STATE_FILE = path.join(__dirname, '.spotify-auth-state.json');
const SCOPES = [
  'user-read-playback-state',
  'user-read-currently-playing',
  'user-modify-playback-state'
].join(' ');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function base64Url(buffer) {
  return buffer
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(64));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

function hasAuth() {
  const auth = readJson(TOKEN_FILE);
  return Boolean(auth && auth.refresh_token);
}

async function spotifyFetch(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;

  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const error = new Error(`Spotify API error ${response.status}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }

  return body;
}

async function refreshAccessToken() {
  const auth = readJson(TOKEN_FILE);

  if (!auth || !auth.refresh_token) {
    const error = new Error('Spotify is not authenticated yet.');
    error.status = 401;
    throw error;
  }

  const now = Date.now();
  if (auth.access_token && auth.expires_at && now < auth.expires_at - 60_000) {
    return auth.access_token;
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: auth.refresh_token
    })
  });

  const body = await response.json();

  if (!response.ok) {
    const error = new Error('Unable to refresh Spotify access token.');
    error.status = response.status;
    error.body = body;
    throw error;
  }

  const nextAuth = {
    ...auth,
    access_token: body.access_token,
    expires_at: Date.now() + body.expires_in * 1000,
    token_type: body.token_type || 'Bearer'
  };

  if (body.refresh_token) {
    nextAuth.refresh_token = body.refresh_token;
  }

  writeJson(TOKEN_FILE, nextAuth);
  return nextAuth.access_token;
}

async function callSpotifyApi(endpoint, options = {}) {
  const accessToken = await refreshAccessToken();
  return spotifyFetch(`https://api.spotify.com/v1${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {})
    }
  });
}

async function getNowPlayingState() {
  try {
    const current = await callSpotifyApi('/me/player/currently-playing');
    if (current && current.item) {
      return current;
    }
  } catch (error) {
    if (error.status !== 204) {
      throw error;
    }
  }

  try {
    const player = await callSpotifyApi('/me/player');
    if (player && player.item) {
      return player;
    }
  } catch (error) {
    if (error.status !== 204) {
      throw error;
    }
  }

  return null;
}

function mapPlayerState(player) {
  if (!player || !player.item) {
    return {
      visible: false,
      isAuthenticated: hasAuth(),
      isPlaying: false,
      title: '',
      artist: '',
      album: '',
      cover: '',
      progressMs: 0,
      durationMs: 0,
      progressPercent: 0
    };
  }

  const durationMs = player.item.duration_ms || 0;
  const progressMs = player.progress_ms || 0;
  const image = player.item.album && player.item.album.images && player.item.album.images[0];

  return {
    visible: Boolean(player.is_playing),
    isAuthenticated: true,
    isPlaying: Boolean(player.is_playing),
    title: player.item.name || '',
    artist: (player.item.artists || []).map((artist) => artist.name).join(', '),
    album: player.item.album ? player.item.album.name : '',
    cover: image ? image.url : '',
    progressMs,
    durationMs,
    progressPercent: durationMs > 0 ? Math.min(100, (progressMs / durationMs) * 100) : 0
  };
}

app.get('/auth/login', (req, res) => {
  if (!CLIENT_ID) {
    res.status(500).send('Set SPOTIFY_CLIENT_ID before starting the server.');
    return;
  }

  const state = base64Url(crypto.randomBytes(16));
  const pkce = createPkcePair();

  writeJson(STATE_FILE, {
    state,
    verifier: pkce.verifier,
    created_at: Date.now()
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    scope: SCOPES,
    redirect_uri: REDIRECT_URI,
    state,
    code_challenge_method: 'S256',
    code_challenge: pkce.challenge
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
});

app.get('/auth/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const authState = readJson(STATE_FILE);

  if (error) {
    res.status(400).send(`Spotify authorization failed: ${error}`);
    return;
  }

  if (!code || !state || !authState || authState.state !== state) {
    res.status(400).send('Invalid Spotify authorization state.');
    return;
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: REDIRECT_URI,
      code_verifier: authState.verifier
    })
  });

  const body = await response.json();

  if (!response.ok) {
    res.status(response.status).send(`Token exchange failed: ${JSON.stringify(body)}`);
    return;
  }

  writeJson(TOKEN_FILE, {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: Date.now() + body.expires_in * 1000,
    token_type: body.token_type || 'Bearer'
  });

  try {
    fs.unlinkSync(STATE_FILE);
  } catch {
    // Ignore cleanup failures.
  }

  res.send(`
    <html>
      <body style="font-family: Segoe UI, sans-serif; background: #0b1117; color: #f5f7fa; display: grid; place-items: center; min-height: 100vh; margin: 0;">
        <div style="max-width: 480px; text-align: center; padding: 32px; background: rgba(255,255,255,0.06); border-radius: 24px;">
          <h1 style="margin-top: 0;">Spotify connected</h1>
          <p>You can close this tab and open the OBS widget now.</p>
          <p><a href="/" style="color: #1ed760;">Open widget</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', (req, res) => {
  res.json({
    isConfigured: Boolean(CLIENT_ID),
    isAuthenticated: hasAuth(),
    redirectUri: REDIRECT_URI
  });
});

app.get('/api/now-playing', async (req, res) => {
  if (!CLIENT_ID) {
    res.status(500).json({ error: 'Missing SPOTIFY_CLIENT_ID.' });
    return;
  }

  try {
    const player = await getNowPlayingState();
    res.json(mapPlayerState(player));
  } catch (error) {
    if (error.status === 401) {
      res.status(401).json({
        visible: false,
        isAuthenticated: false,
        error: 'Spotify authorization required.'
      });
      return;
    }

    res.status(error.status || 500).json({
      visible: false,
      isAuthenticated: hasAuth(),
      error: error.body || error.message
    });
  }
});

app.post('/api/player/:action', async (req, res) => {
  const actionMap = {
    previous: { endpoint: '/me/player/previous', method: 'POST' },
    next: { endpoint: '/me/player/next', method: 'POST' },
    play: { endpoint: '/me/player/play', method: 'PUT' },
    pause: { endpoint: '/me/player/pause', method: 'PUT' }
  };

  const action = actionMap[req.params.action];
  if (!action) {
    res.status(404).json({ error: 'Unknown action.' });
    return;
  }

  if (!CLIENT_ID) {
    res.status(500).json({ error: 'Missing SPOTIFY_CLIENT_ID.' });
    return;
  }

  try {
    await callSpotifyApi(action.endpoint, { method: action.method });
    res.status(204).end();
  } catch (error) {
    res.status(error.status || 500).json({ error: error.body || error.message });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`Spotify OBS widget running at http://${HOST}:${PORT}`);
});