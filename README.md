# Chhoo Sabha (Secret Tag)

A 2.5D multiplayer browser game: a childhood game of tag with Among Us style
meetings and voting. Pure static site (HTML, CSS, JavaScript). No build step,
no server, no paid services.

**Current status: Stage 1 (solo movement skeleton).** Rooms and multiplayer arrive in Stage 2.

## Run it on your computer

ES modules do not work when you double-click `index.html`, so use a tiny local server.
From this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000

(`python3 -m http.server 8000` on Mac/Linux. Or `npx serve` if you prefer Node.)

## Try it on your phone

1. Put your phone and computer on the same Wi-Fi.
2. Find your computer's local IP (for example `192.168.1.23`).
3. On the phone open `http://192.168.1.23:8000`.

## Controls

| Device  | How                                   |
|---------|---------------------------------------|
| Desktop | WASD or arrow keys. `Esc` = menu      |
| Phone   | Touch the left half of the screen and drag |
| Debug   | Press `C` (or add `?debug` to the URL) to see collision boxes |

## Deploy to GitHub Pages (free)

1. Create a new GitHub repository and push all these files to the `main` branch.
2. Repository **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
4. After a minute your game is live at `https://<your-username>.github.io/<repo-name>/`.

## Folder map

```
index.html        entry page (loads Phaser from a CDN, pinned to 3.80.1)
style.css         styling for HTML overlays
src/main.js       Phaser config and scene list
src/config.js     every tunable number
src/scenes/       Boot, Menu, Game (Lobby, Meeting, Result come later)
src/game/Map.js   courtyard data and collision (no Phaser code)
src/game/PlaceholderArt.js   code-drawn art, replaced by real sprites in Stage 6
src/ui/Joystick.js   touch joystick
assets/           empty for now
```

## Credits

- [Phaser 3](https://phaser.io) (MIT)
- Font: Baloo 2 by Ek Type (SIL Open Font License), loaded from Google Fonts
- Stage 1 art is drawn in code. Free sprite and sound credits will be listed here in Stage 6.
