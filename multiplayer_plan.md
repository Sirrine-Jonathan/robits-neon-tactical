# Multiplayer

Use neon with netlify: [database docs](https://docs.netlify.com/source-content/build/data-and-storage/netlify-db.md)

Simple username and password register and sign in.
Not required for single player vs the 4 bots.
Required for multiplayer.
Should include email during registration with account verification.
Include forgot password path.

Make the app a PWA. Include push notifications so users know when all players have programmed their moves for the next turn and they can open the app to watch turn turn execute (with replay of moves) and program their moves for then next turn. Player moves are executed in full before moving on to the next player. Order of players goes by first to lock in their moves (to incentivize locking in early).

## Expanded Plan and Questions

This section details a more thorough approach to implementing the multiplayer features and poses questions for clarification.

### Authentication Flow

- **Technology Stack:** Given the frontend likely uses React/Vite (based on `vite.config.ts` and `App.tsx`), we can leverage Netlify Identity for authentication, which integrates well with Netlify Functions and serverless backends. Alternatively, a custom solution using a library like `next-auth` (if using Next.js) or `clerk` could be considered if more advanced features are needed. For a simpler username/password with email verification and forgot password, Netlify Identity is a strong candidate.
- **Registration:**
  - Fields: Username, Email, Password.
  - Process: User registers with these details. Netlify Identity can handle sending a verification email.
  - Question: Should we enforce password complexity rules (e.g., minimum length, special characters)?
- **Sign-in:** Username/Email and Password.
- **Forgot Password:**
  - Process: User enters their registered email. A password reset link is sent via email.
  - Question: What is the expected expiry time for the password reset link?
- **Multiplayer Requirement:** This authentication flow will be mandatory for all multiplayer games. Single-player modes will not require authentication.

### PWA and Push Notifications

- **PWA Implementation:**
  - We will configure `vite.config.ts` to generate a manifest file and service worker for PWA capabilities.
  - Essential features will include offline access for game state and caching of game assets.
  - Question: Are there specific offline functionalities required beyond viewing game state and programmed moves?
    ANSWER: Not that I can forsee at this moment.
- **Push Notification Service:**
  - We can integrate with a service like Firebase Cloud Messaging (FCM) or OneSignal, triggered by Netlify Functions.
  - **Trigger Events:**
    1.  "Your turn to program moves for Game [Game ID]".
    2.  "All players have programmed their moves for Game [Game ID]. Turn [Turn Number] is now executing."
    3.  "Game [Game ID] has concluded." (Optional, based on game end conditions)
  - **User Preferences:** Users should have the ability to opt-in/opt-out of specific notification types.
    ANSWER: yes
  - Question: Which push notification service is preferred, or should we explore options based on ease of integration with Netlify?
    ANSWER: whatever is cheapest. I'm not monitizing this in any way, so it needs to be free, even if that requires a custom solution.

### Game Logic and Turn Management

- **Player Turn Order:**
  - The system will track the timestamp when each player locks in their moves for a given turn.
  - Players will be ordered for execution based on ascending lock-in timestamps.
  - Question: What should happen if two players lock in their moves at precisely the same millisecond? (e.g., fallback to alphabetical username order, or random assignment?)
    ANSWER: random.
- **Turn Execution:**
  - All programmed moves for a turn will be validated and then executed sequentially according to the determined player order.
  - The game state will be updated only after all moves for the turn have been fully processed.
  - Question: What is the strategy for handling move execution failures or game-breaking bugs during a turn? Should the turn be rolled back, or should the faulty player be penalized?
    ANSWER: I guess roll back, replay the turn.
- **Move Replay:**
  - The system will need to store a history of moves executed for each turn, including player actions and any resulting state changes.
  - This history will be accessible for users to review after a turn completes.
  - Question: What level of detail is required for the move replay? (e.g., just the player's chosen action, or a step-by-step breakdown of its effect on the game state?)
    ANSWER: game state will need to be recorded as well because if a player collects a coin as part of their moves, that will need to be displayed in the move replay.
- **Player Disconnects/Timeouts:**
  - Question: What is the desired behavior if a player fails to program their moves within a specified time limit for a turn? (e.g., forfeit their turn, receive a penalty, have moves automatically generated, or be removed from the game?)
    ANSWER: This is not realtime. Players should have 3 days to lock in their moves. If they don't, their moves are programmed randomly.

### Backend and Database (Neon with Netlify)

- **Database Schema:**
  - `users`: Stores user authentication details (linked to Netlify Identity or custom fields), username, email.
  - `games`: Stores active game states, player lists, current turn, game settings.
  - `game_moves`: Stores programmed moves for each player in a given turn.
  - `game_history`: Stores logs of executed moves and state changes for replays.
  - Question: Are there any other entities or relationships that need to be considered for the database schema?
- **Integration:**
  - Netlify Functions will act as the API layer, interacting with the Neon database.
  - Question: Should we use a specific ORM (Object-Relational Mapper) for Neon, such as Prisma or Drizzle ORM, or a more direct SQL approach?
    ANSWER: Drizzle ORM. It offers a good balance of type safety and low setup overhead compared to Prisma, while being more developer-friendly than raw SQL. It's a free, open-source solution that integrates well with Node.js and PostgreSQL (Neon). We will proceed with Drizzle ORM.
- **Scalability & Performance:**
  - Question: Are there specific performance targets or concurrency requirements for the multiplayer games?
    ANSWER: not really. It is turn based and not realtime.

### General

- **Frontend Framework:** Confirming if React/Vite is the intended stack for the PWA frontend.
- **UI/UX:**
  - Question: Are there existing design guidelines or a design system to adhere to for the UI components?
    ANSWER: Follow established patterns
  - Question: What is the desired aesthetic for the multiplayer interface (e.g., modern, minimalist, sci-fi)?
    ANSWER: Follow established patterns

---

**Revised Authentication Strategy (Replacing Netlify Identity)**

Given that Netlify Identity is deprecated and the requirement to integrate with Neon DB, we will implement a custom authentication solution within Netlify Functions. This approach provides direct control over user data stored in Neon and ensures compatibility.

**Proposed Implementation:**

1.  **Backend Language:** Utilize Node.js for Netlify Functions, aligning with the existing JavaScript/TypeScript project ecosystem.
2.  **Database Interaction:** Interact with Neon DB using **Drizzle ORM**. It offers a good balance of type safety and low setup overhead compared to Prisma, while being more developer-friendly than raw SQL. It's a free, open-source solution that integrates well with Node.js and PostgreSQL (Neon).
3.  **Authentication Flow:**
    - **User Registration:**
      - Store user credentials (username, email, password hash) directly in a `users` table within Neon DB.
      - Implement password hashing using a robust library like `bcrypt`.
      - Develop an email verification flow where users confirm their email address via a token link.
    - **User Sign-in:**
      - Verify user credentials against the stored hash.
      - Issue JSON Web Tokens (JWTs) for authenticated sessions. These tokens will be sent to the client and included in subsequent requests to the Netlify Functions API.
    - **Forgot Password:**
      - Implement a flow to send a password reset link via email. This will require an email sending service (e.g., Netlify Email, SendGrid, or similar).
      - The reset link will contain a time-sensitive token to allow the user to set a new password.
4.  **API Endpoints:** Create Netlify Functions for:
    - `/register`: Handles user registration.
    - `/login`: Handles user sign-in and JWT issuance.
    - `/verify-email`: Handles email verification.
    - `/forgot-password`: Initiates the password reset process.
    - `/reset-password`: Completes the password reset.
    - Protected endpoints (e.g., `/create-game`, `/join-game`) will require a valid JWT for authorization.

**Questions for Clarification:**

- **ORM Preference:** Do you have a preference for using an ORM like Prisma or Drizzle ORM for interacting with Neon, or should we use a direct PostgreSQL driver (`pg`)?
  ANSWER: Drizzle ORM. It offers a good balance of type safety and low setup overhead compared to Prisma, while being more developer-friendly than raw SQL. It's a free, open-source solution that integrates well with Node.js and PostgreSQL (Neon). We will proceed with Drizzle ORM.
- **Email Service:** For email verification and password resets, do you have a preferred email sending service, or should we integrate with a common Netlify-compatible service?
  ANSWER: I guess netlify compatible. Free if possible.
- **Password Complexity:** What are the specific requirements for password complexity (e.g., minimum length, character types)?
  ANSWER: Best practices
- **JWT Expiration:** What is the desired expiration duration for the issued JWTs?
  ANSWER: Best practices
- **Security Best Practices:** Are there any specific security hardening requirements beyond standard practices for user authentication?
  ANSWER: Best practices

ANSWER: Seems I may need to think about monitizing this. If we package it as an executible on popular Operating Systems I can sell it on itch.io or steam.
The other option would be to run adds on the app. What do you think? Maybe adds with an option to pay to eliminate adds? Maybe we should plan for that in the DB.