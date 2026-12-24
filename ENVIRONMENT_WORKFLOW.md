# Environment & Database Workflow

This document outlines the workflow for managing the **Dev** and **Production** environments, specifically focused on database migrations using Drizzle ORM and Neon.

## 🏗️ Environment Structure

| Environment | Branch | URL | Database |
| :--- | :--- | :--- | :--- |
| **Local** | `dev` | `localhost:8888` | Local `.env` (Points to Dev DB) |
| **Development** | `dev` | `dev--robits.netlify.app` | Neon Branch: `robits_dev` |
| **Production** | `main` | `robits.fun` | Neon Branch: `main` |

---

## 🛠️ Local Setup

1.  **Environment Files:**
    *   `.env`: Use this for your active local development.
    *   `.env.dev`: Contains credentials for the Dev Database.
    *   `.env.prod`: Contains credentials for the Production Database.
2.  **Scripts:**
    *   `npm run run`: Starts `netlify dev` (Vite + Functions).

---

## 🗄️ Database Migration Workflow

We use **Drizzle Kit** for migrations. **NEVER** use `db:push` for production; it does not maintain a history and can be destructive.

### 1. Create a Schema Change
Modify `db/schema.ts` with your changes (new tables, columns, etc.).

### 2. Generate Migration Files
This creates a versioned SQL file in the `drizzle/` directory.
```bash
npm run db:generate
```

### 3. Apply to Dev (Local or Remote)
Apply the changes to your development database to test them.
```bash
npm run db:migrate:dev
```

### 4. Promote to Production
Once your code is merged into `main`, you must manually trigger the migration against the production database.
```bash
# Ensure your .env.prod is up to date!
npm run db:migrate:prod
```

---

## 🚀 Deployment (Netlify)

### Branch Deploys
*   Pushing to `dev` triggers a **Branch Deploy**.
*   Pushing to `main` triggers a **Production Deploy**.

### Scoped Environment Variables
Netlify is configured to swap the `NETLIFY_DATABASE_URL` based on the branch:
1.  Go to **Site Configuration > Environment variables**.
2.  `NETLIFY_DATABASE_URL` has two values:
    *   **Production:** Points to Prod DB.
    *   **Branch (dev):** Points to Dev DB.

---

## 🧹 Emergency Tools

*   **Reset Dev Database:** If the dev DB gets into a bad state, run:
    ```bash
    npx cross-env DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/reset-dev-db.ts
    ```
    *Warning: This wipes all data in the dev database.*

*   **Drizzle Studio:** To browse data visually:
    ```bash
    npm run db:studio
    ```

---

## 🎮 Per-Environment Game Isolation

Accounts are shared across production, dev, and deploy previews
(same login, friends, unlock). Games are **not** shared: mechanics
can differ between deploys, so every `games` and `challenges` row
carries an `environment` stamp written server-side at creation
(migration `drizzle/0011_game-environment.sql`,
`netlify/functions/utils/gameEnvironment.ts`):

| Stamp | Host |
| :--- | :--- |
| `production` | `robits.fun`, `www.robits.fun`, `robits.netlify.app` |
| `dev` | `dev--robits.netlify.app` |
| `preview:<host>` | any other `*--robits.netlify.app` deploy (each preview/branch/unique deploy isolated from every other) |
| `local` | `localhost`, `127.0.0.1`, `::1` |
| `other:<host>` | any other Host, isolated per host |

Rules:

- The stamp is derived server-side from the routed request Host
  (Netlify routes by Host, so naming the production host reaches
  the production deploy), falling back to `APP_URL` only when the
  Host is not a Robits/local host, and to `production` for
  scheduled functions (which run on the production deploy and have
  no Host). Client-supplied environment values are never read.
  Leave `APP_URL` unset on Netlify (see `.env.example`); a stale
  value cannot relabel a preview, because a Robits Host wins.
- Lobby/matchmaking (`list-games`), join, start, leave, terminate,
  bot management, invites, rematches, challenges (arcade included),
  presence, game state/info, and move submission only ever see or
  act on rows stamped with the caller's environment.
  Cross-environment ids answer 404, exactly like missing games, so
  share links only resolve on the deploy that created them.
- Multiplayer bots only tend their own environment's lobby:
  starters are stamped, grace joins/stale cancels/auto-starts are
  scoped, and a match-room tick cannot start another
  environment's lobby.
- Game notifications and push are environment-scoped: invites,
  rematch/challenge/game-start/turn/deadline notifications carry
  the stamp and only list/dismiss in that environment; push
  subscriptions are stamped with the environment the device
  subscribed from and game pushes only go to matching installs.
  Account-level notifications (friend adds) show everywhere.
- The hourly turn-timeout checker is a scheduled function, so it
  only reminds `production` matches (unless `APP_URL` names
  another environment). Dev/preview matches get no scheduled
  reminders; in-app deadline handling still applies when a player
  opens the match.
- Singleplayer/arcade saves are per-environment for the same
  mechanics reason: each environment has its own active save
  (get/reset/delete and the `arcade` game-state lookup are
  scoped). Local tutorial/arcade battles and profile history are
  account-level and unchanged.
- Backcompat: pre-existing rows default to `production`. Games
  created on dev/preview before this migration cannot be told
  apart and also land in `production`; they age out through the
  normal stale-game cleanup. The functions add the columns
  idempotently on first use, so deploying before running
  migration 0011 by hand is safe; running it explicitly is the
  auditable path. Existing push subscriptions default to
  `production` and re-stamp when that device re-subscribes or
  toggles push in another environment.
