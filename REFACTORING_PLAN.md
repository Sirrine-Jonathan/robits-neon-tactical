# Robits Refactoring Plan

This document outlines the strategy for decomposing the `BattleArena.tsx` "God Component" and consolidating duplicated logic to improve maintainability and testability.

## 🎯 Objectives
- Reduce `BattleArena.tsx` to < 500 lines.
- Eliminate logic duplication between frontend and backend turn execution.
- Increase unit and E2E test coverage.
- Enable E2E testing on Staging and Production.

## 🛠 Phase 1: UI Component Extraction
Extract pure UI components from `BattleArena.tsx` to reduce its size and complexity.

- [x] **HazardIcon**: Extract `getHazardIcon` into a standalone component with unit tests for each hazard type.
- [x] **BoardTile**: Extract the individual tile rendering logic (walls, coins, hazards, robot positions).
- [x] **GameBoard**: Extract the 10x10 grid rendering logic and the `TransformComponent` (zoom/pan) wrapper.
- [ ] **BattleStatus**: Move the phase-specific overlays (thinking, turn transitions) out.

## 🏗 Phase 2: Logic Consolidation
Centralize the "Authoritative Simulation" to prevent desync between Arcade and Multiplayer.

- [ ] **TurnOrchestrator**: Create a shared class/function in `src/game/` that handles the full turn loop (spawners -> robot moves -> magnets -> end of turn).
- [ ] **useArcadeEngine**: Create a custom hook for single-player that uses the `TurnOrchestrator`.
- [ ] **useGamePlayback**: Extract the animation/tweening logic that steps through execution snapshots.

## 🧪 Phase 3: Testing & DevOps
- [x] **Flexible E2E Configuration**: Update Playwright to support `BASE_URL` for staging/prod.
- [x] **MSW Integration**: Added Mock Service Worker for predictable API mocking in dev and unit tests.
- [ ] **Sanity Suite**: Create a dedicated test suite for live environment verification.
- [x] **Unit Tests**: Add tests for all new extracted components and the `TurnOrchestrator`.

---
*Last Updated: May 15, 2026*
