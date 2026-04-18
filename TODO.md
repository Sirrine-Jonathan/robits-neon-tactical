# TODO

- [ ] Remove all emojis from Readme.md
- [ ] Ensure all players render with ship. Only first 6 or so are rendering with a ship, need to prevent hazards from being added where players already are.
- [ ] Add more tests for hazard edge cases
- [ ] Remove placeholder profile image thing from player profile page
- [ ] Add admin page to view and manage all users
- [ ] Improve text visual contrast. Gray text against dark background should changed from gray to white.
- [ ] Need script to convert TODO items to project tasks on GitHub, MCP to interface with GitHub project, Chron job script to run locally to set up chron job to prompt agent to use MCP to complete tasks and open PRs.


- [x] Hide "Tactical Planning" section under these conditions:

1. On mobile
2. Game phase is 'execution', meaning, the locked in moves are all being played out on the board visually.
   It would be great if it slide out of view nicely rather than just disappearing and letting the other content snap into its place. It should be a smooth transition that will give more room for the board and ensure a better viewing experience as player moves are animated.

- [x] The spawners are a mess.
  - [x] Their interval starts need to be staggered
  - [x] there is currently a defect where the number being displayed (turns left until coin spawns) can say 0. If it's zero turns, it should show a coin next to the empty spawner circle.
  - [x] The spawn countdown for that tile should only restart once the coin has been collected and the player collecting it moves away from that tile.
  - [x] This needs to be reflected in documentation as well (home page (or guide page), hazard intel, etc).
  - [x] If a player is on a tile when the coin spawns, they should get that coin automatically (this means that coin collection can't just happen on player move... there needs to be a check for player on tile at spawn time).
- [x] Below the coin count for each player, we are displaying the players moves (prev, current, next) while their moves are being played during the execution phase. We need to make this display more visible. Currently, the font color is of low contrast. It could just be #FFFFFF and that would solve it mostly. We should be aware of this site wide, actually.
- [x] When a player joins a game from the lobby, they are taken to a sort of waiting room where they see who else has joined, who is host, etc. There is a button for 'Leave room' which presents ambiguity. Are they unjoining themselves from the game or just leaving that screen? There should ideally be controls for both actions and they should be visually distinct on many levels (text content, color, etc). (NOTE: viewing before joining is already implemented via the public game info screen).
- [x] When viewing games in the lobby, players will want to see how many players of the allotted amount have joined the game.
- [x] Let's get at least 4 warps spawning for every board. There are definately enough empty tiles that we can fit some more warps, no more than 6, though.
- [x] use useTransition to animate the hiding of the 'Tactical Planning' section during the execution phase.
- [x] The notifications dropdown appears below the cards in the "Stats & Details" section when on the profile page. The notification dropdown should appear above all elements
- [x] Search the project for usages of the native javascript functions alert, and confirm. We should be using a custom modal for these so that they match the look and feel of the game/app (see src\components\common\Modal.tsx).
- [ ] There looks to be a placeholder for a user profile pic or something by "Active Operator" in the profile section. I'd like to update that to be a custimization section for the player's ship/robot that would be used in the game. They should be able to choose options for 3 attributes, color, shape, and symbol. The section they choose should be used within the game AND throughout the UI wherever this player is displayed. This will require changes to the database. This is a large task so, it should be done an a feature branch off of 'dev'.
- [x] The toasts that say when a player has locked in their moves should use a background color that matches the player's color.
- [ ] Notifications for turns finishing should not be sent to players that are currently viewing the game when the turn happens. Notification should only be sent to those players that are not there to witness the playback. Maybe it could work like... when showing playback (phase execution for the latest turn), record who all is online AND in the current game (might be hard to track, but not impossible). For those players that were not marked as IN the game when the final players moves become locked and the phase turned to the 'execution' phase, send a notification... otherwise, don't. Implement a presence system to prevent sending "turn finished" notifications to any player currently viewing the game. (Partial fix implemented to not notify the player who submits the last move).
- [x] Oil spills should execute when a player is pushed onto them either by a pusher at end of turn or conveyor belt. In other words, ANY time a player lands on an oil slick tile, they should continue on to the next tile in the same direction they are going. The ONLY exception is when that would move them onto a wall tile (impossible) or off the map (impossible).
