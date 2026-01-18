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
