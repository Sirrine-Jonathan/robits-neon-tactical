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
