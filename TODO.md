# TODO - For each task, ensure mobile responsiveness is taken into account and that `npm run check` passes.

# Communication - read each and decide for yourself what needs to be done first as some require the completion of others. Mark each complete as you finish it

- [x] Ensure usernames are unique
- [x] Display profile of current user at `/profile` (already done), and the profile of other users at `/profile/:username`.
- [x] Make a component to search out other players. In the resulting list of players, display username and a dynamic row of quick actions. Clicking their username take you to their profile.
- [x] When creating a game, when returning to the waiting area of a game that has not started, display the user search component and provide a quick action to invite that user to the relevant game.
- [x] Implement notification viewer in header with dropdown that displays notification cards.
- [x] Create notification for player invites
- [x] Create notification for all players in a game when it starts (unless they are already viewing the game)
- [x] Create notification for all players in a game when the a turn is in the execution phase (unless they are already viewing the game)
- [x] Create notification reminding a player that they need to make their move in a game if they haven't made their move and there is only 3 hours left to do so.

# Misc - do these in order, mark each complete as you finish it

- [x] If a player is on a coin spawner when a coin spawns, they immediately collect that tile
- [x] Coin spawners should be on 5 or 7 turn intervals. They should show a count down to the turn they spawn a coin on. At zero, they spawn a coin and display the coin rather than a count down. when the coin is collected, the count down only restarts when the player leaves the coin tile. If there is no coin on the tile, it will show the countdown number, not the countdown slash turn interval, just the turns left.
- [x] When a coin is collected by any player live or during replay, play a chime and show a quick animation of a tile rising and fading up over the player piece.
- [x] Consistent ID for arcade game. Use text for arcade ID, not -1 or whatever is used now.
- [x] Do not include arcade game in lobby list of games.
- [x] Do not include arcade game in games played/lost stats.
- [x] Track and display separate stats for single player.
- [x] Allow users to only submit moves once per turn. lock interface, but show the moves they have locked in. Show toast when they submit the moves.
- [x] If user is viewing the game, show toast whenever someone locks in moves.
- [x] As moves are being played out for a player, show everyone their programmed moves and visually indicate the move that is being shown. Ensure this works with the history viewer
- [x] Show the match name where the match phase is shown

## Invitations & Game

- [x] game urls should use the unique game name but kebab case, not the number. Check feasibility on this first before committing. Confirm with user. Do this last. (Resolved by using 'arcade' for singleplayer, and keeping IDs for multi but hidden in name for invites)
- [x] Show the match name (not number) in invitations. If its for user display, use name. Number should only ever be used internally.
- [x] Invitation link must work like "JOIN" button in the lobby, not a link to the actual game.
- [x] Links to games seem to have a check to ensure only players invited to the game can access it. If a game is public (private not currently implemented), then its page should include game information (name, currently joined players, join link (essentially just like the page you see after joining a game from the lobby... might be reusable)).
- [x] If an invitation link is clicked for a game that has ended or already started, we should handle that gracefully with a page describing the case and link back to the lobby.

## New hazard and hazard & constant/play/replay animations

- [x] Add a hazard for rotators that are always in motion (instant rotators). Always slowly rotate the icon for this hazard to make the visual distinction between turn based rotators and instant rotators. Use two separate icons to further the distinction.
- [x] Update instant conveyors to animate their motion direction.
- [x] Update moves robot/player player/replay movement to animate between the final state of the two moves. Esnure brief pauses at move final states (pause between moves) to mark the distinction visually (the distinction between motion caused by a player programmed move and movement caused by a hazard).
- [x] Ensure hazard animation speeds and player movement animation speeds are consistent and match each other. seeing a player move onto a conveyor belt be moved to the next tile which is a instant rotator and be rotated to face a new direction should all look realistic. It should look like the conveyor belt is moving the player. It should look like the rotator is rotating the player.
- [x] Conveyor belt motion can always animate because any player that moves onto it will always be moved up until they are no longer on the conveyor belt. Instant rotators can animate while no player/robot is on them and they can rotate for the duration of the 90deg turn while a player is on them. Then they must stop as the player will not be rotated more than 90deg as part of the effect. Once the player leaves the tile, the rotator should resume rotating. In other words, the rotator should rotate up until a players last move for a turn ends on that tile. Then it should resume rotating once the player moves off of the tile.
- [x] In general, the instant effect of a tile should only occur once per turn per player per time that they've moved onto the tile. For example, if a player moves onto a shock, their next move is cancelled. If they remain on the shock for the whole duration of the turn. When the next turn starts, they should not get the effects of the shock again. This is most likely already true for our hazards, but its something good to double check and bring up for consideration if you find any situations that this is not true for.
- [x] ensure all instant hazards take effect after moving onto them and when another hazard moves you on to them. recursive until hazard effect doesn't cause a player move.
- [x] Create an install prompt for robits pwa
- [x] Make the pwa install prompt more mobile responsive
- [x] Improve phase execution commands display mobile responsiveness
- [x] Improve Hazard intel font color contrast and size (increase)
- [x] Make notifications display mobile responsive
- [x] Improve PWA offline capabilities by enhancing service worker caching.
- [ ] Without altering how the game works, ensure documentation accurately teaches all aspects of the game. Seems like execution order of turn based hazards is not explained. Also, ensure it's explained that the execution order of each player is in the order of who locked in their turns first. We should clearly indicate who's moves will be executed first by reordering the players in the ScoreDisplay as their moves are locked in. In doing this, we lose the fact that the client user is always on the left, so we need another clear way to indicate to the user which piece is theirs. Currently they rely on knowing their username and connecting that to the player piece icon (also there is a color coordination which helps). We can make it easier for them by further heighlighting their piece. Possibly via a gold border/highlight of some sort.
