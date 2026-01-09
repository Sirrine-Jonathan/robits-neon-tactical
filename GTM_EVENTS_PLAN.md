# Google Tag Manager (GTM) Custom Events Plan

This document outlines the custom events integrated into Robits. These events drive your Google Analytics 4 (GA4) reports and other marketing tags.

## 1. Implemented Events

All recommended events have been implemented as of January 2026.

### Gameplay & Lifecycle
| Event Name | Trigger Location | Parameters | Description |
| :--- | :--- | :--- | :--- |
| `arcade-game-ended` | `BattleArena.tsx` | `result`, `winner`, `gameId`, `turnCount` | Game finish (Win/Loss). |
| `multiplayer-game-ended` | `BattleArena.tsx` | `result`, `winner`, `gameId`, `turnCount` | Multiplayer finish. |
| `game_started` | `GameRoom.tsx` / `GameArena.tsx` | `game_mode`, `gameId` | Tracking session starts. |
| `turn_submitted` | `BattleArena.tsx` | `gameId`, `turnNumber`, `game_mode` | Engagement depth per game. |
| `game_rebooted` | `BattleArena.tsx` | `game_mode` | Tracking restarts in arcade mode. |
| `hazard_encountered` | `BattleArena.tsx` | `hazard_type`, `robot_id`, `gameId`, `turnNumber` | Robot interaction with hazards. |

### User Interface & Documentation
| Event Name | Trigger Location | Parameters | Description |
| :--- | :--- | :--- | :--- |
| `manual_opened` | `BattleArena.tsx` | `location` | User opened the Battle Manual. |
| `hazard_intel_viewed` | `BattleArena.tsx` | `location` | User opened hazard documentation. |
| `accordion_opened` | `Accordion.tsx` | `title` | User expanded a UI section (Log, Status, etc). |
| `archive_turn_viewed` | `BattleArena.tsx` | `turnNumber`, `gameId` | User viewing historical turns. |
| `tactical_interface_entered` | `GameRoom.tsx` | `gameId`, `role` | User entered arena early in multiplayer. |

### Account & Monetization
| Event Name | Trigger Location | Parameters | Description |
| :--- | :--- | :--- | :--- |
| `registration_success` | `RegisterForm.tsx` | `method` | New account created. |
| `login_success` | `LoginForm.tsx` | `method` | User logged in. |
| `auth_error` | `authService.ts` / Forms | `error_type`, `error_message` | Friction in login/signup. |
| `ad_impression` | `AdOverlay.tsx` | `ad_format` | Ad visibility tracking. |
| `premium_upgrade_click` | `AdOverlay.tsx` | `location` | Interest in "Go Ad-Free". |
| `multiplayer-invite-sent` | `GameRoom.tsx` | `gameId`, `targetUser` | User sent a game invite. |

---

## 2. Implementation Utility

Use the `pushToDataLayer` utility located in `src/utils/gtm.ts`:

```typescript
import { pushToDataLayer } from '../utils/gtm';

pushToDataLayer({
  event: 'your-event-name',
  param1: 'value'
});
```
