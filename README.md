# Player

An offline music player for Windows. Local files only: no account, no ads, no telemetry, no network access.

## What it does
- Point it at your music folder once; it reads tags and cover art in place and keeps a small index on your machine.
- Albums, artists, tracks, queue. Instant search (ignores case and accents). Handles large libraries (virtualized lists).
- MP3, FLAC, OGG, Opus, WAV, M4A/AAC.
- Near-gapless playback (next track is preloaded), ReplayGain loudness evening, 10-band EQ with presets.
- Synced lyrics from `.lrc` files next to your tracks (same filename), click a line to seek.
- Media keys / OS now-playing controls, remembers your queue, position and settings.
- Shortcuts: Space play/pause, Shift+←/→ prev/next, ←/→ seek 5s, ↑/↓ volume, M mute, L lyrics, / or Ctrl+K search.

## Known limits (v0.1)
- "Near-gapless", not sample-exact: there can be a few ms between tracks.
- Embedded lyrics tags are not read yet; only `.lrc` sidecar files.
- No playlists yet. After a restart, Windows may ask you to re-grant read access to the music folder when you press play.
- Windows only for now. The Tauri shell is untested on other platforms.

## Develop
    npm install
    npm test            # unit tests
    npm run dev         # browser (Chromium) at localhost:1420
    npm run tauri dev   # desktop window (needs Rust + WebView2)
    npm run tauri build # installers in src-tauri/target/release/bundle

Real-file scanner test: `PLAYER_FIXTURES=/path/to/some/music npm test`

## Build installers without installing anything
Push to GitHub; the `build-windows` workflow produces a `.exe` and `.msi` under Actions > Artifacts.
