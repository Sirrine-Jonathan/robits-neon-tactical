# Robits: Turn-Based Tactical Programming Game

<img width="1200" height="475" alt="GHBanner" src="./public/icons/social-preview.png" />

[![Netlify Status](https://api.netlify.com/api/v1/badges/71dd0a2d-6acc-4d89-8425-9f9212ea890a/deploy-status)](https://app.netlify.com/projects/robits/deploys)

**Robits** is a competitive turn-based strategy game where logic is your weapon. Program your Robit's movement sequences, navigate treacherous arena hazards, and outsmart your rivals in a high-speed race for coins.

Available now at **[Robits.fun](https://www.robits.fun)**.

## Game Features

- **Tactical Programming:** Plan 7 moves ahead using a visual queue of commands (Move, Turn, Stay).
- **Arena Hazards:** Navigate dynamic threats like Conveyor Belts, Instant Rotators, Magnets, and Oil Slicks.
- **Game Modes:**
  - **Arcade:** Test your skills against advanced AI bots in a persistent solo campaign.
  - **Multiplayer:** Challenge friends or random opponents in real-time turn-based duels.
- **Progression:** Earn wins to unlock cosmetic upgrades and climb the leaderboards.
- **PWA Support:** Install as a native-like app on mobile or desktop for seamless play. The homepage always offers install/open outside the installed app; dev, preview, and local installs carry badged names/icons so they are never mistaken for production (see [docs/PWA.md](./docs/PWA.md)).

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Netlify Functions (Serverless Node.js)
- **Database:** Neon (Serverless PostgreSQL) with Drizzle ORM
- **Authentication:** Custom JWT auth via Netlify Functions
- **Deployment:** Netlify

See [ENVIRONMENT_WORKFLOW.md](./ENVIRONMENT_WORKFLOW.md) for details on managing Dev/Prod environments and database migrations.

## Contributing

Start with [CONTRIBUTING.md](./CONTRIBUTING.md); the full development process (branching, releases, testing, changelog, tagging) is [docs/DEV_PROCESS.md](./docs/DEV_PROCESS.md). AI agents: read [AGENTS.md](./AGENTS.md) and follow `docs/DEV_PROCESS.md`.

## Running Locally

1.  **Clone the repository:**

    ```bash
    git clone https://github.com/Sirrine-Jonathan/robits-neon-tactical.git
    cd robits-neon-tactical
    ```

2.  **Install dependencies:**

    ```bash
    npm install
    ```

3.  **Environment Setup:**
    Copy `.env.example` to `.env` and fill in your credentials:

    ```bash
    cp .env.example .env
    ```

    - `NETLIFY_DATABASE_URL`: Your Neon PostgreSQL connection string (pooled).
    - `JWT_SECRET`: A secure random string for signing tokens.
    - `VITE_ADS_ENABLED`: Set to `true` to enable AdSense integration.

- `VITE_ADS_PUBLISHER_ID`: Your Google AdSense Publisher ID (without `ca-pub-` prefix).
- `VITE_ADS_AD_SLOT`: The ad slot ID for the AdOverlay component.
- `VITE_GTM_ID`: Your Google Tag Manager Container ID (e.g., `GTM-XXXXXX`).

4.  **Run the development server:** ```bash
    npm run run

    ```
    *This runs `netlify dev`, which spins up both the Vite frontend and the Netlify Functions backend locally.*
    ```

## License

All rights reserved.
