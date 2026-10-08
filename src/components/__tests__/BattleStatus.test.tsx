import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BattleStatus } from '../BattleStatus';
import React from 'react';

describe('BattleStatus', () => {
  it('renders turn number and phase', () => {
    const battle = {
      turnCount: 5,
      phase: 'EXECUTION',
      isThinking: false
    };

    render(<BattleStatus battle={battle as any} gameName={null} />);

    expect(screen.getByText(/TURN: 5/)).toBeTruthy();
    expect(screen.getByText(/PHASE: EXECUTION/)).toBeTruthy();
  });

  it('renders game name if provided', () => {
    const battle = {
      turnCount: 1,
      phase: 'PROGRAMMING',
      isThinking: false
    };

    render(<BattleStatus battle={battle as any} gameName="Test Arena" />);

    expect(screen.getByText(/Test Arena/)).toBeTruthy();
  });

  it('renders thinking state', () => {
    const battle = {
      turnCount: 1,
      phase: 'PROGRAMMING',
      isThinking: true
    };

    render(<BattleStatus battle={battle as any} gameName={null} />);

    expect(screen.getByText(/Bots Syncing.../)).toBeTruthy();
  });

  it('labels multiplayer submission wait distinctly from hazard resolution', () => {
    render(
      <BattleStatus
        battle={{ turnCount: 2, phase: 'WAITING', isThinking: false } as any}
        gameName={null}
      />
    );

    expect(screen.getByText(/PHASE: WAITING FOR PLAYERS/)).toBeTruthy();
  });
});
