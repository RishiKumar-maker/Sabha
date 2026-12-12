# Chhoo Sabha (Secret Tag)

A 2.5D multiplayer browser game: a childhood game of tag with Among Us style
meetings and voting. Pure static site (HTML, CSS, JavaScript). No build step,
no server, no paid services.

**Current status: Stage 6a (line-of-sight fog, mini-map, sounds, vignette).** v0.1 was Stage 5.

**Tasks and winning.** Each player gets 3 task spots (an It's are fake). Stand on one and hold **Use** (or `E`) for 3 seconds.
Kids win by filling the team bar or voting out every It. It wins when living Kids are no more than living It
(in a 2-player `?test` game, when the Kid is frozen). Then all roles are shown and the host can press **Rematch**.
Practice mode has no winner.

## Run it on your computer

ES modules do not work when you double-click `index.html`, so use a tiny local server.
From this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000

(`python3 -m http.server 8000` on Mac/Linux. Or `npx serve` if you prefer Node.)

## Play with friends

1. One person presses **Create Room** and gets a 4-letter code (for example `KMTR`).
2. Everyone else types the code and presses **Join Room**. Or the host presses **Share link**
   and friends open it: the code is filled in for them.
3. The host presses **Start game** when everyone is in. A real game needs **4 to 8 players**.
   With 7 or 8 players there are two It.

**Testing with fewer players:** the host opens the game with `?test` on the end
(`http://localhost:8000/?test`) and Start works with 2 players.

**Practice alone:** the menu button starts a game where you are It and three dummies stand
still for you to freeze. Good for trying the Tag button.

Open test players in **separate windows** (not tabs of one window) and put them side by side.
A browser pauses tabs you cannot see, and a paused host freezes the game for everybody.
The host must keep its window visible while playing.

Phones: put the phone and computer on the same Wi-Fi and open `http://<computer-IP>:8000`.

## How to play (so far)

- At the start each player secretly sees a role card for 5 seconds: **Bachcha** (Kid) or **Chor** (It).
- The It freezes Kids by touching them: stand within about 40 px and press **Tag**.
  Tag recharges (10 seconds at the start, 20 seconds after each freeze, 15 seconds after a meeting).
- A frozen Kid becomes an ice statue. They can't move, but they can watch anyone with the
  arrow buttons at the bottom. Nobody is told who froze them.
- **Calling a meeting.** Walk up to a frozen statue and press **Report**, or walk to the bell in the
  middle and press **Ring** (once per player, and not in the first 20 seconds). Everyone still in the
  game is moved to the meeting circle. Nobody is told who called it.
- **Discuss (45 s).** Chat with free text (80 letters) or the quick-chat buttons. A speech bubble shows
  above whoever is talking. Frozen and voted-out players use **ghost chat**, which only other ghosts see.
- **Vote (20 s).** Tap who you think is It, or press Skip. You can see who has voted (a tick) but not
  what they chose until everyone is done. The most votes wins. A tie, or Skip matching or beating the
  leader, means nobody is ejected. Not voting counts as nothing.
- **Reveal.** The votes appear one by one, then "X was It." or "X was not It." Only the ejected player's
  role is ever shown. Everyone then goes back to their starting spot.

## Controls

| Device  | How                                   |
|---------|---------------------------------------|
| Desktop | WASD or arrow keys to move. `Space` = Tag (It only). `R` = Report. `B` = Ring the bell. `Esc` = leave |
| Phone   | Touch the left half of the screen and drag. Round buttons on the right: **Tag** (It only), **Report**, **Ring** |
| Frozen or voted out | `Q` / `E` or the left/right arrow keys, or the on-screen arrows, change who you watch |
| Debug   | Press `C` (or add `?debug` to the URL) to see collision boxes |

## How the multiplayer works (short version)

- The **host's browser is the server**. Everyone else connects to it using PeerJS (WebRTC).
  Free, no backend. When the host closes the game, the room is gone.
- Your kid moves instantly on your screen and the host double-checks every move with the same rules.
  Other kids are drawn 100 ms in the past so they glide smoothly.
- **Secrets stay secret.** The host sends each player only their own role, in a private message.
  Players only talk to the host, never to each other, so nobody can read another player's role
  from the network. Snapshots say who is frozen but never who froze them.
- **Votes stay secret until the reveal.** While voting, the host announces who has voted, never what.
  Ghost chat is sent only to ghosts. The host never says who reported.
- The host's id is `chhoosabha-<CODE>` on the free public PeerJS cloud broker.
  Using your own broker later only needs a change to `PEER_OPTIONS` in `src/config.js`.

## Deploy to GitHub Pages (free)

1. Create a new GitHub repository and push all these files to the `main` branch.
2. Repository **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
4. After a minute your game is live at `https://<your-username>.github.io/<repo-name>/`.

## Folder map

```
index.html        entry page (Phaser 3.80.1 and PeerJS 1.5.4 from a CDN, pinned)
style.css         styling for HTML overlays
src/main.js       Phaser config and scene list
src/config.js     every tunable number
src/scenes/       Boot, Menu, Lobby, Game (Meeting, Result come later)
src/net/          Network.js (PeerJS wrapper), Protocol.js (message names, room codes)
src/game/         HostState.js (the referee, host only), Roles.js, Movement.js (shared walking rule),
                  Map.js (courtyard and collision), IceStatue.js and PlaceholderArt.js (code-drawn art,
                  replaced in Stage 6)
src/ui/           Joystick.js, RoleCard.js, ActionButtons.js, MeetingUI.js (circle of avatars, vote, reveal), ChatUI.js
assets/           empty for now
```

## Art direction (applied in Stage 6)

The target look is a pixel-art 2.5D village in the style of the reference screenshot supplied
for this project. We use it for style and proportions only; the game's own art is drawn or sourced
from free, properly licensed packs.

- **One pixel size everywhere.** About 4 to 5 screen pixels per art pixel, roughly 400 x 225 art pixels
  on screen, nearest-neighbour scaling. Characters are about 35 art pixels tall, big heads, with a
  1 px dark outline (only characters are outlined, never terrain).
- **Tilted 3/4 view with raised terrain tiers.** Grass plateaus with a stone retaining wall: pale lip on
  the top edge, darker brick face, wavy overhanging edge. Tiers are visual only (flat gameplay), and
  also act as sight-line blockers.
- **Dithered ground.** Yellow-green speckle instead of flat fill; warm cobbled paths; darker grey plaza.
  Trees have big dithered canopies with a dark indigo underside. Shadows are hue-shifted
  (purple in leaves, brown on stone), not just darker.
- **One light from the upper right.** Soft shadows fall to the lower left; wall tops catch the light.
- **Post-processing.** Warm colour grade, soft vignette, hazy desaturated distance (this doubles as the
  line-of-sight fog), optional tilt-shift blur on high quality only.
- **Palette samples:** grass `#dee682` `#a6c556` `#68a33f` `#444625`, path `#f2c791` `#d7a977`,
  stone `#a18f79` `#8a7356` `#977d65`, wall lip `#eae0ca`, trunk `#ce955b`, haze `#cfbfad`.

## Credits

- [Phaser 3](https://phaser.io) (MIT)
- [PeerJS](https://peerjs.com) (MIT)
- Font: Baloo 2 by Ek Type (SIL Open Font License), loaded from Google Fonts
- Art is drawn in code for now. Free sprite and sound credits will be listed here in Stage 6.
