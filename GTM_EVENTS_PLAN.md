# Google Tag Manager (GTM) Custom Events Plan

This document outlines the custom events integrated into Robits and the recommended events for future implementation. These events drive your Google Analytics 4 (GA4) reports and other marketing tags.

## 1. Implemented Events

These events are already triggering in the codebase.

| Event Name | Trigger Location | Parameters | Description |
| :--- | :--- | :--- | :--- |
| `arcade-game-ended` | `src/components/BattleArena.tsx` | `result` ('win'/'loss'), `winner`, `gameId`, `turnCount` | Fires when a single-player game finishes. |
| `multiplayer-game-ended` | `src/components/BattleArena.tsx` | `result` ('win'/'loss'), `winner`, `gameId`, `turnCount` | Fires when a multiplayer game finishes. |
| `multiplayer-invite-sent` | `src/components/GameRoom.tsx` | `gameId`, `targetUser` | Fires when a user successfully sends a game invite. |

### GTM Configuration for Implemented Events
1.  **Triggers:** Create a "Custom Event" trigger for each event name.
2.  **Variables:** Create "Data Layer Variables" for each parameter (e.g., `dlv - result`, `dlv - winner`).
3.  **Tags:** Create a "GA4 Event" tag for each trigger, mapping the parameters to GA4 Event Parameters.

---

## 2. Recommended Future Events

Implementing these will give you a full picture of user acquisition, retention, and friction points.

### User Lifecycle

| Event Name | Priority | Proposed Trigger Location | Parameters | Why? |
| :--- | :--- | :--- | :--- | :--- |
| `registration_success` | High | `src/components/Auth/RegisterForm.tsx` | `method` ('email') | Track user acquisition conversion rate. |
| `login_success` | High | `src/components/Auth/LoginForm.tsx` | `method` ('email') | Track daily active users (DAU) and retention. |
| `tutorial_complete` | Medium | `src/components/BattleArena.tsx` | `step` | If you add a tutorial later, tracking completion is key for onboarding analysis. |

### Gameplay Engagement

| Event Name | Priority | Proposed Trigger Location | Parameters | Why? |
| :--- | :--- | :--- | :--- | :--- |
| `game_started` | High | `src/components/GameRoom.tsx` (Multi) / `GameArena.tsx` (Arcade) | `game_mode` ('arcade'/'multiplayer'), `gameId` | Track how many games are started vs. finished (drop-off rate). |
| `turn_submitted` | Medium | `src/components/BattleArena.tsx` | `gameId`, `turnNumber` | Analyze engagement depth. Are users quitting after turn 1? |
| `hazard_encountered` | Low | `src/components/BattleArena.tsx` | `hazard_type`, `outcome` | Balance data: Are specific hazards causing too many losses? |

### Monetization / Value

| Event Name | Priority | Proposed Trigger Location | Parameters | Why? |
| :--- | :--- | :--- | :--- | :--- |
| `ad_impression` | Medium | `src/components/AdOverlay.tsx` | `ad_format` | Track ad visibility and potential revenue correlation. |
| `premium_upgrade_click` | Medium | `src/components/AdOverlay.tsx` | `location` | Track interest in a potential premium/ad-free version. |

### Errors & Friction

| Event Name | Priority | Proposed Trigger Location | Parameters | Why? |
| :--- | :--- | :--- | :--- | :--- |
| `auth_error` | Medium | `src/services/authService.ts` | `error_type` | specific error message tracking for login/registration issues. |
| `game_error` | Low | Global Error Boundary or specific catch blocks | `error_code` | Track technical stability issues affecting gameplay. |

## 3. Implementation Guide

To implement any of the above, use the `pushToDataLayer` utility:

```typescript
import { pushToDataLayer } from '../utils/gtm';

// Example: Inside RegisterForm.tsx upon success
pushToDataLayer({
  event: 'registration_success',
  method: 'email'
});
```
