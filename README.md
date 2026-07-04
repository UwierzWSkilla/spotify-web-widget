# Spotify Web Widget

Windows and OBS-friendly Spotify widget backed by the Spotify Web API.

This folder is standalone and can be pushed to GitHub as its own repository.

This project is a web-based fork of the original Linux Eww music player widget from the parent project.

## What you need

1. Node.js 18 or newer
2. A Spotify account with an active playback device
3. A Spotify application created in the Spotify Developer Dashboard

## Spotify app setup

1. Open https://developer.spotify.com/dashboard
2. Create an app
3. Copy the Client ID
4. Add this Redirect URI in app settings:

```text
http://127.0.0.1:43123/auth/callback
```

`localhost` is not accepted by Spotify here. Use `127.0.0.1` exactly.

## Start on Windows

In PowerShell:

```powershell
.\start-widget.ps1 -SpotifyClientId YOUR_CLIENT_ID
```

Or manually:

```powershell
$env:SPOTIFY_CLIENT_ID="YOUR_CLIENT_ID"
npm install
npm start
```

Then open:

```text
http://127.0.0.1:43123
```

Authorize Spotify once and then add that URL to OBS as a Browser Source.

## OBS

1. Add a `Browser Source`
2. URL: `http://127.0.0.1:43123`
3. Width: `500`
4. Height: `120`

## Notes

- The widget stays hidden until Spotify is actively playing
- Playback controls need an active Spotify device
- Authentication is stored locally in `.spotify-auth.json`

## Publish to GitHub

From inside this folder:

```powershell
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin YOUR_GITHUB_REPO_URL
git push -u origin main
```

The local auth files and `node_modules` are ignored by `.gitignore`.