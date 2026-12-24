import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BattleStatus } from '../BattleStatus';
import React from 'react';

describe('BattleStatus', () => {
  it('does not render redundant turn number and phase', () => {
    const battle = {
      turnCount: 5,
      phase: 'EXECUTION',
      isThinking: false
    };

    render(<BattleStatus battle={battle as any} gameName={null} />);

    expect(screen.queryByText(/TURN:/)).toBeNull();
    expect(screen.queryByText(/PHASE:/)).toBeNull();
  });

  it('renders game name if provided', () => {
    const battle = {
      turnCount: 1,
      phase: 'PROGRAMMING',
      isThinking: false
    };

    render(<BattleStatus battle={battle as any} gameName="Test Arena" />);

    expect(screen.getByText(/Test Arena/)).toBeTruthy();
    // Desktop shows the title at the top of the sidebar instead.
    expect(screen.getByText(/Test Arena/).closest('div')?.parentElement?.parentElement?.className).toContain('lg:hidden');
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

  it('does not render phase for multiplayer submission wait', () => {
    render(
      <BattleStatus
        battle={{ turnCount: 2, phase: 'WAITING', isThinking: false } as any}
        gameName={null}
      />
    );

    expect(screen.queryByText(/PHASE:/)).toBeNull();
  });
});
