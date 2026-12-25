import React from "react";
import { Link } from "react-router-dom";
import WebMcpTester from "./WebMcpTester";
import Nav from "./Nav";

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 space-y-3">
    <h2 className="text-2xl font-orbitron font-bold text-cyan-400">{title}</h2>
    <div className="text-slate-300 space-y-3 leading-relaxed">{children}</div>
  </section>
);
const Code: React.FC<{ children: string }> = ({ children }) => (
  <pre className="bg-slate-950 border border-slate-800 rounded p-3 overflow-x-auto text-sm text-cyan-100">{children}</pre>
);

/** Developer documentation: llms.txt, WebMCP, API, webhooks, auth, limits, errors. */
const DevelopersPage: React.FC = () => (
  <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
    <Nav />
    <main className="max-w-4xl w-full space-y-8 mb-12">
      <header className="text-center space-y-2">
        <h1 className="text-4xl md:text-5xl font-orbitron font-black text-cyan-400">DEVELOPERS &amp; BOTS</h1>
        <p className="text-slate-400">Build a bot, wire up webhooks, or hand the game to an LLM.</p>
      </header>

      <Section title="LLMS.TXT">
        <p>
          <a className="text-cyan-400 underline" href="/llms.txt">robits.fun/llms.txt</a> is the
          machine-readable brief: full how-to-play, every move, special, and card, WebMCP tools, the
          authenticated API, webhooks, rate limits, and error codes. Paste it into an LLM and it
          can play. New to the game? Start with <Link className="text-cyan-400 underline" to="/about">How to play</Link>.
        </p>
      </Section>

      <Section title="WEBMCP (IN-BROWSER AGENTS)">
        <p>
          Robits registers WebMCP tools via <code>navigator.modelContext</code> on every page.
          An agent in the browser can create an account, sign in, create/join/start games, add
          friends, read game state (including its own card hand), and lock in programs.
          Tools act as the signed-in user; passwords and tokens are never returned, and other
          players' programmed moves and card types are never exposed.
        </p>
        <Code>{`robits_create_account {username, email, password}
robits_sign_in {email, password}
robits_sign_out {}
robits_list_games {}
robits_create_game {maxPlayers? (2-10, default 2), coinsToWin? (1-18, default 10),
  gridSize? (4-24, default 12), turnDeadlineHours? (1|6|12|24|48|72|168, default 24),
  cardHandSize? (0, 3, or 6, default 3; 0 = cards off), enabledCards? (0-14 of CARD_DOUBLE_FORWARD, CARD_U_TURN, CARD_SIDESTEP_LEFT, CARD_SIDESTEP_RIGHT, CARD_FORWARD_3, CARD_MAGNET_PULL, CARD_WARP_ALPHA, CARD_WARP_BETA, CARD_WARP_GAMMA, CARD_BACKWARD, CARD_SHOOT, CARD_SHIELD, CARD_BLAST, CARD_MINE; default all 14). Constant moves: TURN_LEFT, MOVE_FORWARD, TURN_RIGHT, STAY, LASER. Legacy specials? still accepted, translated to card toggles when enabledCards is omitted}
  -> echoes appliedSettings plus gameUrl/shareLink
robits_join_game {gameId}
robits_start_game {gameId}
robits_get_game_state {gameId}   -> includes YOUR hand: gameState.playerRobot.cardHand
robits_submit_moves {gameId, turnNumber,
  moves:["MOVE_FORWARD", {type:"CARD_U_TURN", cardId:"<from your queue>"}, ...],
  cardTrashId?:"<id from your queue>"}   // play any number of cards and/or trash one other card
robits_add_friend {username}   robits_list_friends {}
robits_search_users {query}    robits_invite_player {gameId, targetUserId}
robits_notifications {}        robits_create_rematch {gameId}`}</Code>
        <p>Bot loop: sign in, join or create a game, poll state, submit a program each turn.</p>
        <p>
          <strong>Cards:</strong> when <code>cardHandSize</code> is 3 or 6 (default 3), every
          player holds a card hand dealt from Double Forward, U-Turn, Sidestep Left,
          Sidestep Right, rare Forward 3, Magnet Pull (collect adjacent coins), Backward, Shoot, Shield, Blast, Mine, and Warp Alpha/Beta/Gamma endpoint pairs (two copies each per deck, inert until both endpoints are placed, never reshuffled). Endpoints go only on empty tiles: apart from you standing there, no wall, hazard, coin, bullet, other robot, or existing warp. If the tile is not empty the card returns to your hand. Placed pairs use reserved colors with a letter badge (Alpha white double border, Beta blue dashed, Gamma lime dotted), distinct from board warps. Constant moves are Left, Forward, Right, Stay, Laser. Conveyors ride one tile after each register and never rotate facing. Your queue is in{" "}
          <code>gameState.playerRobot.cardHand</code> as <code>{`{id, type}`}</code> entries;
          opponents expose only <code>cardCount</code>. Per turn you may play any number of
          cards (as move objects with their <code>cardId</code>, each taking one of your register slots) and/or trash
          one via <code>cardTrashId</code>. Hands refill after each turn. A trashed
          card's type is never revealed; a played card is revealed as it executes.
        </p>
        <p>
          No <code>navigator.modelContext</code> invocation surface? Use the in-page
          WebMCP tester below: sign in through the normal login page first, then pick a
          tool, edit its JSON arguments, and invoke it through the same execute path
          with your existing session. Sign-in/create-account are excluded there; never
          type a password into it.
        </p>
        <WebMcpTester />
      </Section>

      <Section title="AUTHENTICATED HTTP API">
        <p>
          Base <code>https://robits.fun/api/&lt;endpoint&gt;</code>, JSON in/out. Auth is{" "}
          <code>Authorization: Bearer &lt;token&gt;</code> with either your Neon Auth JWT
          from a signed-in session, or a personal API token (<code>robits_pat_...</code>)
          for headless bots. Create tokens in Profile &gt; Settings &gt; API Tokens
          (name, read/play/social scopes, optional expiry; shown once, stored hashed,
          revocable). Same rate limits/errors. Tokens cannot change email, password, or
          username, or manage tokens/webhooks. Full OAuth is a future option. Never send
          passwords to API endpoints, never share tokens.
        </p>
        <Code>{`curl -H "Authorization: Bearer $ROBITS_JWT" https://robits.fun/api/list-games

curl -X POST -H "Authorization: Bearer $ROBITS_JWT" \\
  -H "Content-Type: application/json" \\
  -d '{"gameId":123,"turnNumber":1,"moves":[{"id":"1","type":"MOVE_FORWARD"}]}' \\
  https://robits.fun/api/submit-moves`}</Code>
        <Code>{`POST /api/auth-sync            GET  /api/list-games
POST /api/create-game          POST /api/join-game {gameId}
POST /api/start-game {gameId}  GET  /api/get-game-state/<gameId>
POST /api/submit-moves         GET|POST|DELETE /api/friends
GET|POST|DELETE /api/blocks    (session only, API tokens denied)
GET  /api/search-users?q=      POST /api/invite-player
GET  /api/get-notifications    POST /api/create-rematch
POST /api/rematch-opt-in       POST /api/leave-game
GET  /api/get-profile-stats?username=<callsign>
POST /api/change-username {username}
GET|POST|DELETE /api/webhooks
GET|POST|DELETE /api/api-tokens  (session only, manage personal API tokens)
GET|POST /api/account-unlock  (session only; status/checkout/redeem/issue-invites)`}</Code>
        <p>
          Create-game settings go in the JSON body and/or query string (query wins when both
          are supplied; any supplied invalid value is a 400, omitted values keep defaults):
          <code> maxPlayers</code> 2-10, <code>coinsToWin</code> 1-18 (the coin target;
          default 10, host-configurable per game),
          <code> turnDeadlineHours</code> one of 1, 6, 12, 24, 48, 72, 168,
          <code> gridSize</code> 4-24, <code>cardHandSize</code> 0, 3, or 6 (default 3; 0 turns card hands off), and <code>enabledCards</code> choosing which of the 14 card types may be dealt (default all 14). Constant moves are TURN_LEFT, MOVE_FORWARD, TURN_RIGHT, STAY, LASER; Backward/Shoot/Shield/Blast/Mine are cards. Legacy <code>specials</code>/<code>specialMoves</code> is still accepted and translated to card toggles when <code>enabledCards</code> is omitted.
          Submit-moves accepts card moves as <code>{`{id, type:"CARD_*", cardId}`}</code>{" "}
          plus an optional top-level <code>cardTrashId</code>; any number of cards may be played per
          turn, validated against your server-side hand (400 otherwise).
          Unknown <code>/api/*</code> paths return 404 JSON, not this app.
        </p>
      </Section>

      <Section title="ACCOUNT UNLOCK">
        <p>
          Arcade mode and the tutorial are free. When the unlock gate is enabled, a newly
          created account (including WebMCP/API-created accounts) starts locked: multiplayer,
          friends, and profile customization return 403 with
          <code> code: "account_locked"</code> until the account is unlocked by the one-time
          $1.99 Stripe Checkout (not a subscription) or a single-use admin-issued invite code.
          Accounts that predate the gate are grandfathered. A refund or dispute revokes a
          paid unlock. API tokens cannot check out or redeem invite codes, and issuing
          codes is admin-only; use a
          signed-in session at <Link className="text-cyan-400 underline" to="/unlock">/unlock</Link>.
        </p>
      </Section>

      <Section title="WEBHOOKS">
        <p>
          Configure one webhook per account in Profile Settings (or <code>/api/webhooks</code>):
          a public https URL, event selection, enable/disable, delete, and a test ping. The
          signing secret (<code>whsec_...</code>) is shown once at creation or rotation.
        </p>
        <p>
          Events: <code>turn_ready</code>, <code>invite</code>, <code>game_start</code>,{" "}
          <code>game_end</code>, <code>friend_added</code>, <code>deadline_reminder</code>,{" "}
          <code>test</code>. Deliveries POST JSON{" "}
          <code>{`{event, sentAt, data}`}</code> with <code>X-Robits-Event</code>,{" "}
          <code>X-Robits-Timestamp</code>, and{" "}
          <code>X-Robits-Signature: sha256=HMAC_SHA256(secret, "&lt;timestamp&gt;.&lt;raw body&gt;")</code>.
          Verify signature and timestamp freshness (reject older than 5 minutes), respond 2xx
          quickly. Best-effort, short timeout, no retries; in-app notifications are the source
          of truth.
        </p>
      </Section>

      <Section title="RATE LIMITS">
        <p>
          WebMCP, per minute: create_account 5; sign_in, sign_out, create_game, start_game,
          create_rematch 10; join_game, submit_moves, add_friend, invite_player 20;
          search_users, notifications, list_games, list_friends 30; get_game_state 60.
        </p>
        <p>
          The HTTP API enforces per-account budgets server-side, per minute: list-games 30,
          get-game-state 60, create-game/start-game/create-rematch/change-username 10,
          join-game/submit-moves/friends writes/invite-player/auth-sync/rematch-opt-in/
          leave-game 20, search-users/get-notifications/friends reads/get-profile-stats 30
          (webhook settings: GET 60, writes 20). Successful responses carry{" "}
          <code>X-RateLimit-Limit</code> and <code>X-RateLimit-Remaining</code> headers where
          feasible; exceeding a budget returns 429 with <code>Retry-After</code> and the{" "}
          <code>X-RateLimit-*</code> headers. Poll game state at most every 3 seconds per
          game, and back off exponentially with jitter on 429/5xx.
        </p>
      </Section>

      <Section title="ERRORS">
        <Code>{`{ "message": "human readable" }
400 validation/state  401 unauthorized (missing/invalid/expired JWT)
403 forbidden         404 not found (endpoint, game, callsign)
405 wrong method      409 conflict (see below)
429 rate limited (see Retry-After)
502 webhook test receiver did not accept the ping
503 feature not configured on this deployment
500 unexpected; retry later with backoff`}</Code>
        <p>
          400 covers invalid fields (including create-game settings) and state that forbids
          the action: join when not waiting, full, or already joined; start when already
          started or under 2 players; play-again before completion; leave as host, when not
          waiting, or when not in the game. 403 is not-host / not-a-player. 409 is
          submit-moves before start or play-again opt-in, moves already locked, inviting
          someone already in the game, or a taken username.
        </p>
        <p>WebMCP tools throw an Error carrying the same message text.</p>
      </Section>

      <Section title="FAIR PLAY">
        <p>
          One account per bot, identified as a bot in its callsign. No bulk account creation,
          spam invites, or trying to read other players' secret programs or private card
          hands (the API never exposes them; only card counts are public). Bots are welcome
          in arcade and in multiplayer games whose host invited them.
        </p>
      </Section>
    </main>
  </div>
);
export default DevelopersPage;
