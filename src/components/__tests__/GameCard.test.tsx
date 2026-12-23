import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GameCard from '../GameCard';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

describe('GameCard', () => {
  const mockGame = {
    gameId: 1,
    name: 'Test Game',
    status: 'waiting',
    currentTurn: 1,
    playersCount: 2,
    createdAt: new Date().toISOString(),
    hostName: 'HostUser'
  };

  it('renders game details correctly', () => {
    render(<MemoryRouter><GameCard game={mockGame} onAction={vi.fn()} /></MemoryRouter>);

    expect(screen.getByText('Test Game')).toBeTruthy();
    expect(screen.getAllByText('HostUser').length).toBeGreaterThan(0);
    expect(screen.getByText('2/10 Ops')).toBeTruthy();
    expect(screen.getByText('waiting')).toBeTruthy();
    expect(screen.getByText('JOIN')).toBeTruthy();
  });

  it('renders active game details', () => {
    const activeGame = {
      ...mockGame,
      status: 'active',
      currentTurn: 5
    };
    render(<MemoryRouter><GameCard game={activeGame} onAction={vi.fn()} /></MemoryRouter>);

    expect(screen.getByText('Turn 5')).toBeTruthy();
    expect(screen.getByText('active')).toBeTruthy();
  });

  it('renders correctly when joined', () => {
    render(<MemoryRouter><GameCard game={mockGame} isJoined={true} onAction={vi.fn()} /></MemoryRouter>);

    expect(screen.getByText('RE-ENTER')).toBeTruthy();
  });

  it('shows turn, players, coins, locked-in status and submitted percentage for active games', () => {
    const enriched = {
      ...mockGame,
      status: 'active',
      currentTurn: 3,
      playersCount: 2,
      players: [
        { username: 'HostUser', coins: 4, hasLockedMoves: true },
        { username: 'MockRobot', coins: 2, hasLockedMoves: false, isYou: true },
      ],
      lockedCount: 1,
      turnDeadlineAt: new Date(Date.now() + 5 * 3600_000 + 30 * 60_000).toISOString(),
    };
    render(<MemoryRouter><GameCard game={enriched} isJoined={true} onAction={vi.fn()} /></MemoryRouter>);

    expect(screen.getByText('Turn 3')).toBeTruthy();
    expect(screen.getAllByText('HostUser').length).toBeGreaterThan(0);
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByRole('link', { name: "View MockRobot's profile" })).toBeTruthy();
    expect(screen.getByText(/\(you\)/)).toBeTruthy();
    expect(screen.getByText('Locked in')).toBeTruthy();
    expect(screen.getByText('Programming')).toBeTruthy();
    expect(screen.getByTestId('locked-in-donut')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText(/5h \d+m left to lock in/)).toBeTruthy();
    expect(screen.getByText('Waiting on your program')).toBeTruthy();
  });

  it('header is at the top with the percentage top-right, rows left-aligned, no arrow by the turn', () => {
    const enriched = {
      ...mockGame,
      status: 'active',
      currentTurn: 3,
      playersCount: 2,
      players: [
        { username: 'HostUser', coins: 4, hasLockedMoves: true },
        { username: 'MockRobot', coins: 2, hasLockedMoves: false, isYou: true },
      ],
      lockedCount: 1,
    };
    const { container } = render(<MemoryRouter><GameCard game={enriched} isJoined={true} onAction={vi.fn()} /></MemoryRouter>);

    const card = screen.getByTestId('game-card');
    // Content stacks from the top; never vertically centered.
    expect(card.className).toContain('flex-col');
    expect(card.className).not.toContain('items-center');
    expect(card.className).not.toContain('md:flex-row');
    expect(card.className).not.toContain('justify-center');

    // Header is the first thing in the card and holds the
    // percentage donut at its right side.
    const header = screen.getByTestId('game-card-header');
    expect(card.firstElementChild).toBe(header);
    expect(header.contains(screen.getByTestId('locked-in-donut'))).toBe(true);
    expect(header.textContent).toContain('50%');
    expect(header.textContent).toContain('Test Game');

    // No arrow/play icon next to the turn (it read as an accordion).
    const turn = screen.getByText('Turn 3');
    expect(turn.querySelector('svg')).toBeNull();
    expect(turn.previousElementSibling?.querySelector('svg')).toBeNull();
    expect(turn.textContent).toBe('Turn 3');

    // Player rows are left-aligned, full width.
    const list = screen.getByLabelText('Players');
    expect(list.className).toContain('items-stretch');
    expect(list.className).toContain('text-left');
    for (const item of list.querySelectorAll('li')) {
      expect(item.className).toContain('w-full');
      expect(item.className).toContain('text-left');
    }
    expect(container.querySelector('[data-testid="game-card"]')).toBeTruthy();
  });

  it('triggers onAction when button is clicked', () => {
    const onAction = vi.fn();
    render(<MemoryRouter><GameCard game={mockGame} onAction={onAction} /></MemoryRouter>);

    fireEvent.click(screen.getByText('JOIN'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('GameCard host indication', () => {
  const base = {
    gameId: 2,
    name: 'Hosted Game',
    status: 'waiting',
    currentTurn: 1,
    playersCount: 2,
    createdAt: new Date().toISOString(),
    hostName: 'HostUser',
  };

  it('labels the host and says Ready to start when you host a waiting match with 2+ players', () => {
    const game = {
      ...base,
      players: [
        { username: 'HostUser', coins: 0, hasLockedMoves: false, isYou: true },
        { username: 'Guest', coins: 0, hasLockedMoves: false },
      ],
    };
    render(<MemoryRouter><GameCard game={game} isJoined onAction={vi.fn()} /></MemoryRouter>);
    // Unified small HOST tag right after the name, in the host header
    // line and again on the player card; no plain-text "(host)" suffix.
    expect(screen.getAllByLabelText('HostUser, host')).toHaveLength(2);
    expect(screen.queryByText(/\(host\)/)).toBeNull();
    expect(screen.getByText('Ready to start')).toBeTruthy();
    expect(screen.queryByText('waiting')).toBeNull();
  });

  it('still says waiting when you host alone or someone else hosts', () => {
    const alone = {
      ...base,
      playersCount: 1,
      players: [{ username: 'HostUser', coins: 0, hasLockedMoves: false, isYou: true }],
    };
    const { rerender } = render(<MemoryRouter><GameCard game={alone} isJoined onAction={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText('waiting')).toBeTruthy();
    const guest = {
      ...base,
      players: [
        { username: 'HostUser', coins: 0, hasLockedMoves: false },
        { username: 'Guest', coins: 0, hasLockedMoves: false, isYou: true },
      ],
    };
    rerender(<MemoryRouter><GameCard game={guest} isJoined onAction={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText('waiting')).toBeTruthy();
    expect(screen.queryByText('Ready to start')).toBeNull();
  });

  it('labels bots with text BOT badge and human/bot counts', () => {
    const botGame = { gameId: 9, name: 'Bot Game', status: 'waiting', currentTurn: 1, playersCount: 2, createdAt: new Date().toISOString(), hostName: 'SIGMA', hostIsBot: true, humanCount: 1, botCount: 1,
      players: [
        { username: 'SIGMA', coins: 0, hasLockedMoves: false, isBot: true },
        { username: 'Human', coins: 0, hasLockedMoves: false },
      ] };
    render(<MemoryRouter><GameCard game={botGame} onAction={vi.fn()} /></MemoryRouter>);
    expect(screen.getAllByText('BOT').length).toBeGreaterThan(0);
    expect(screen.getByText(/1 human · 1 bot/)).toBeTruthy();
    expect(screen.getAllByLabelText('SIGMA, bot player')[0]).toBeTruthy();
  });

  it('does not label the coin-leading bot host when the human created the match', () => {
    const game = {
      gameId: 204, name: 'Private Game', status: 'active', currentTurn: 2,
      playersCount: 4, createdAt: new Date().toISOString(),
      hostName: 'robits_test_1221c', hostIsBot: false, humanCount: 1, botCount: 3,
      players: [
        { username: 'DELTA', coins: 3, hasLockedMoves: false, isBot: true, isHost: false },
        { username: 'robits_test_1221c', coins: 1, hasLockedMoves: false, isYou: true, isHost: true },
        { username: 'SIGMA', coins: 0, hasLockedMoves: false, isBot: true, isHost: false },
      ],
    };
    render(<MemoryRouter><GameCard game={game} isJoined onAction={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByLabelText('DELTA, host')).toBeNull();
    expect(screen.getAllByLabelText('robits_test_1221c, host').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('DELTA, bot player')).toBeTruthy();
  });
});
