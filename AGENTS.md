# Agent Contribution Guide

Welcome to the Robits project. To maintain system integrity and ensure a smooth deployment pipeline, all agents and contributors must adhere to the following workflow.

## 1. Preparation: Starting a New Task

Before initiating any implementation, ensure your environment is synchronized and clean.

1.  **Check Status**: Verify that the current working directory is clean.
    ```bash
    git status
    ```
2.  **Handle Pending Work**: If there are uncommitted changes, either complete them or stash them.
    ```bash
    git stash
    ```
3.  **Synchronize Main**: Move to the `main` branch and pull the latest changes from the remote.
    ```bash
    git checkout main
    git pull origin main
    ```
4.  **Create Feature Branch**: Always work on a new branch created off the up-to-date `main`.
    ```bash
    git checkout -b feature/your-feature-name
    ```

## 2. Development & Testing

Follow the **Research -> Strategy -> Execution** lifecycle.

### Testing Standards
Validation is mandatory for every change.

*   **Unit Tests**: Use Vitest for logic and utility functions.
    ```bash
    npm run test:unit
    ```
*   **Integration/E2E Tests**: Use Playwright for UI and game mechanic verification.
    ```bash
    npm run test:e2e
    ```
*   **Comprehensive Check**: Run the full validation suite (linting, types, unit, and E2E).
    ```bash
    npm run check
    ```

**Note**: If you are fixing a bug, you MUST reproduce it with a test case before applying the fix.

## 3. Contribution Flow: Commit & PR

Once changes are verified locally, follow the standard pull request flow.

1.  **Stage Changes**: Add only the files relevant to the specific task.
    ```bash
    git add <files>
    ```
2.  **Commit**: Provide clear, concise commit messages focusing on "why" rather than just "what".
    ```bash
    git commit -m "feat: description of change"
    ```
3.  **Push**: Push the feature branch to the remote repository.
    ```bash
    git push origin feature/your-feature-name
    ```
4.  **Create Pull Request**: Use the GitHub CLI or web interface to open a PR against the `main` branch. Provide a summary of changes and reference any related issues.
    ```bash
    gh pr create --title "feat: your feature" --body "Detailed description"
    ```

## 4. Deployment

Deployment to production is handled automatically by Netlify upon merging a Pull Request into the `main` branch. 

*   **Staging/Preview**: Netlify generates "Deploy Previews" for every open PR. Use these to verify changes in a live environment before merging.
*   **Production**: Only authorized human maintainers should merge PRs to `main`. Never push directly to `main` unless explicitly instructed for urgent hotfixes.

## 5. Housekeeping

After a PR is merged:
1.  Switch back to `main`.
2.  Pull the merged changes.
3.  Delete the local feature branch.
    ```bash
    git branch -d feature/your-feature-name
    ```

## Critical Technical Findings
- **Netlify Dev / Vite Timeout**: In this CLI environment, `netlify dev` may time out waiting for Vite to start on port 5173. If this occurs, prefer running `npm run build` and then `npm run preview` to serve the application for E2E tests, though be aware that Netlify functions will not be served in this mode.
- **Rules Test Consistency**: Any changes to `processRobotMove` in `src/game/rules.ts` that update its `gameState` parameter must be reflected in `src/game/rules.test.ts` to avoid build failures.
- **Robot Rendering**: `BattleArena.tsx` currently hardcodes robot shapes via CSS (`borderRadius`, `clipPath`) and derives symbols from the robot's name. Future customization features should move this logic to helper functions using `RobotState.shape` and `RobotState.symbol`.
- **Profile State**: `ProfilePage.tsx` manages some user preferences (like `always_skip_playback`) in `localStorage`. New server-side profile settings (colors, shapes) should be synchronized carefully with these client-side flags.
- **Project Draft Issue Conversion**: To convert a DraftIssue to a regular Issue in a GitHub Project (v2) using the `gh` CLI, use the `convertProjectV2DraftIssueItemToIssue` GraphQL mutation. Standard `gh project item-edit` does not support conversion.
- **Database Reset Safety**: The `scripts/reset-dev-db.ts` script requires both `DOTENV_CONFIG_PATH` (e.g., `.env.dev`) and `CONFIRM_RESET_DELETE_ALL_DATA=true` to execute. The manual command in `ENVIRONMENT_WORKFLOW.md` may be missing the safety flag.
- **Testing Mocks**: Integration and E2E tests (Playwright) rely on manual mocking of the `auth-sync` endpoint via `page.route` to simulate user identity and roles. When adding new features that require specific user permissions (like Admin or Premium), reuse these mocking patterns instead of attempting real authentication.
- **Nav UI & Test Stability**: E2E tests often verify the logged-in state by looking for the username in the `Nav` component. If the `Nav` is updated to use generic labels (like "PROFILE"), these tests will fail. Ensure the username remains visible in authenticated states for test stability.
- **Ambiguous Locators**: When writing Playwright tests, avoid using `getByText` with common strings (like usernames) that might appear in both the `Nav` header and main content (like user lists). Use `exact: true` or scoped locators (e.g., `page.locator('nav').getByText(...)`) to avoid strict mode violations.
- **Test Cleanup Prefixes**: The `test-delete-user.ts` function requires specific username prefixes (`auth_user_`, `host`, `guest`, `bug_reporter_`) to allow deletion. Ensure all E2E tests use these prefixes for their test accounts to avoid cleanup failures (403 Forbidden).
- **Environment Sanity Check**: Use `npx tsx scripts/sanity-check.ts` while `netlify dev` is running to verify that core functions and database connections are operational in the local environment.
- **E2E Test Lifecycle**: `npm run test:e2e` is the most reliable way to run integration tests as it correctly manages the `netlify dev` lifecycle, including starting the server and waiting for readiness.
- **Sanity Check Dependency**: The `scripts/sanity-check.ts` utility requires an active `netlify dev` process on port 8888. If running manually, ensure the server is started first.
- **Test User Prefixes**: All test users must follow naming conventions (`auth_user_`, `host`, `guest`, `bug_reporter_`) to be eligible for automatic cleanup via `db:cleanup-users`.
- **Dynamic Mocks for List States**: Tests with static mocks (like `get-all-users`) will fail if the component being tested refreshes data after an action (like user deletion) that is expected to modify that list. Ensure mocks reflect the state change if the component triggers a re-fetch.
- **Project Item Synchronization**: Not all repository Issues are automatically added to the GitHub Project. Use `gh project item-add <project_number> --owner <owner> --url <issue_url>` to import unplanned Issues from the repository into the project before they can be assigned a status.
- **`jq` Availability**: The `jq` utility is not available in this environment's shell. When processing complex JSON from the `gh` CLI, avoid piping to `jq` and instead use the agent's internal processing or simpler text-based filtering.
- **Neon HTTP Transactions**: The `drizzle-orm/neon-http` driver used in Netlify functions is stateless: `db.transaction()` throws `No transactions support in neon-http driver`, and there are no persistent sessions or row-level locking (e.g., `FOR UPDATE`). For writes that must land together, use `db.batch([...])`, which Neon executes as one server-side transaction; queries in a batch cannot branch on intermediate results, so guard dependent writes in SQL (see `processTurnExecution` in `netlify/functions/gameEngine.ts`).
