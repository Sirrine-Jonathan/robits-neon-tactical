# Robits changelog

Player-facing release notes. The app renders the entries in
`src/changelog.ts`; this file mirrors them for anyone reading the
repo. Keep the two in sync: same versions, dates, titles, and
changes, newest first.

## How announcements work

- Each main release that players should hear about adds one entry
  with `version` bumped by 1 and the release date, at the top of
  `CHANGELOG_ENTRIES` in `src/changelog.ts` and at the top of the
  list below.
- On production, a signed-in player whose
  `users.last_seen_changelog_version` is below the newest entry
  sees a What's new modal once. It queues during an active game
  (`/arcade`, `/game/*`), on auth/unlock/challenge paths, and
  appears in the lobby or on another ordinary page. Dismissing
  it marks that version seen in the database.
- New accounts start stamped with the current version, so they
  never see announcements for releases that predate their
  account. Accounts from before this feature (NULL) see only the
  newest entry once, not the whole history.
- Signed-out visitors on production get the same
  once-per-version modal with the same queueing; their seen
  version lives in localStorage on that device
  (`robits_last_seen_changelog_version`), and dismissing records
  it there. No stored version means only the newest entry.
  Everyone, signed in or out, can open past changes from the
  What's new link in the footer; viewing from the footer does
  not mark anything seen. See `docs/DEV_PROCESS.md` for the
  localStorage-vs-cookie decision.
- Dev and deploy previews never show the modal on their own and
  never mark anything seen, because accounts and the database are
  shared with production. To preview on dev, set
  `VITE_CHANGELOG_PREVIEW=true` on the dev/preview Netlify context
  only (never production), or visit with `?changelogPreview=1`
  (sticky for the tab session; `?changelogPreview=0` clears it).
  Preview dismissals write nothing.
- Database: migration `drizzle/0012_changelog.sql` adds
  `users.last_seen_changelog_version`. It is idempotent, and the
  functions also add the column on first use, so code can deploy
  before the migration runs.

## Entries

### Version 4 - 2026-12-26 - Floating registers, circle buttons, and new cards

- A new board layout: your program registers float at the top, the whole grid fills the screen, and Menu, Players, Program, and Cards are circle buttons at the bottom. Panels open as lower sheets, Players shows your position badge, and tapping a player centers them.
- Cards now take a register slot when played, the Cards button shows a New badge for fresh cards, and the host can enable or disable each card type at setup. Coins to win caps at 18.
- Constant moves are now Left, Forward, Right, and Stay. Backward, Shoot, Shield, Blast, Mine, and Laser are cards you play from your hand. Magnet Pull collects every coin next to you.
- Conveyors now carry riders after each register (landing on another belt waits for the next register, and turning belts never rotate your facing). Belts scroll only while carrying, and riders glide along.
- The tutorial is rewritten in short beats, and the final moves always replay before a winner is declared.
- Coin gains and losses animate over your robit, Magnet Pull coins fly in, system shocks stay hidden while you program turn 1, and bots weigh hazards and likely opponent moves more carefully.
- New Verdant and Verdant Light themes join the theme picker, and you can switch any of the 8 themes from the in-game Menu (saved on this device, applies immediately), lightning rerolls after lock-in, and magnets, shocks, and previous moves are clearer during playback.

### Version 3 - 2026-12-23 - Challenge links and a clearer board

- Finished a match you are proud of? Turn it into a challenge link and send it to a friend. They play the same setup and try to beat your score.
- The whole board now fits the screen on desktop, with the game title in the sidebar where it belongs.
- Warp tiles show a corner indicator, and oil slicks are easier to spot in every theme.
- This What's new window: after each update you will see what changed, once. Past changes stay one tap away in the footer.

### Version 2 - 2026-12-22 - Player tags and steadier lobbies

- BOT and HOST tags now sit beside player names, so it is always clear who is who in a match.
- The match room names the real host, and long callsigns no longer squeeze the tags off screen.
- Analytics consent is clearer in Settings, including when your browser asks sites not to track you.

### Version 1 - 2026-12-20 - Multiplayer matches with labeled bots

- Multiplayer is live: create or join a match from the lobby.
- Labeled bots create and join matches so there is always a game to play, and Add Bot fills empty seats in your own match.
