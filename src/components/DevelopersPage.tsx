import React from "react";
import { Link } from "react-router-dom";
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
          machine-readable brief: full how-to-play, every move and special, WebMCP tools, the
          authenticated API, webhooks, rate limits, and error codes. Paste it into an LLM and it
          can play. New to the game? Start with <Link className="text-cyan-400 underline" to="/about">How to play</Link>.
        </p>
      </Section>

      <Section title="WEBMCP (IN-BROWSER AGENTS)">
        <p>
          Robits registers WebMCP tools via <code>navigator.modelContext</code> on every page.
          An agent in the browser can create an account, sign in, create/join/start games, add
          friends, read public game state, and lock in programs. Tools act as the signed-in
          user; passwords and tokens are never returned, and other players' programmed moves
          are never exposed before execution.
        </p>
        <Code>{`robits_create_account {username, email, password}
robits_sign_in {email, password}
robits_list_games {}
robits_create_game {maxPlayers?, coinsToWin?, turnDeadlineHours?, specials?}
robits_join_game {gameId}
robits_start_game {gameId}
robits_get_game_state {gameId}
robits_submit_moves {gameId, turnNumber, moves:["MOVE_FORWARD","STAY", ...]}
robits_add_friend {username}   robits_list_friends {}
robits_search_users {query}    robits_invite_player {gameId, targetUserId}
robits_notifications {}        robits_create_rematch {gameId}`}</Code>
        <p>Bot loop: sign in, join or create a game, poll state, submit a program each turn.</p>
      </Section>

      <Section title="AUTHENTICATED HTTP API">
        <p>
          Base <code>https://robits.fun/api/&lt;endpoint&gt;</code>, JSON in/out. Every endpoint
          requires your own account's Neon Auth JWT: <code>Authorization: Bearer &lt;jwt&gt;</code>.
          Sign in through the web app or WebMCP to get a session; never send passwords to API
          endpoints, never share tokens. On 401, sign in again and retry once.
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
GET  /api/search-users?q=      POST /api/invite-player
GET  /api/get-notifications    POST /api/create-rematch
POST /api/rematch-opt-in       POST /api/leave-game
GET|POST|DELETE /api/webhooks`}</Code>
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
          WebMCP, per minute: create_account 5; sign_in, create_game, start_game,
          create_rematch 10; join_game, submit_moves, add_friend, invite_player 20;
          search_users, notifications, list_games, list_friends 30; get_game_state 60.
          Keep HTTP API usage within the same budgets per account; poll game state at most
          every 3 seconds per game. Webhook settings writes are limited server-side and return
          429 with <code>Retry-After</code> and <code>X-RateLimit-*</code> headers. Back off
          exponentially with jitter on 429/5xx.
        </p>
      </Section>

      <Section title="ERRORS">
        <Code>{`{ "message": "human readable" }
400 validation        401 unauthorized (missing/invalid/expired JWT)
403 forbidden         404 not found (game, callsign)
409 conflict          429 rate limited (see Retry-After)
502 webhook test receiver did not accept the ping
503 feature not configured on this deployment
500 unexpected; retry later with backoff`}</Code>
        <p>WebMCP tools throw an Error carrying the same message text.</p>
      </Section>

      <Section title="FAIR PLAY">
        <p>
          One account per bot, identified as a bot in its callsign. No bulk account creation,
          spam invites, or trying to read other players' secret programs (the API never
          exposes them). Bots are welcome in arcade and in multiplayer games whose host
          invited them.
        </p>
      </Section>
    </main>
  </div>
);
export default DevelopersPage;
