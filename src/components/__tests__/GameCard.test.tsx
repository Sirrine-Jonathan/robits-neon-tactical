import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GameCard from '../GameCard';
import React from 'react';

describe('GameCard', () => {
  const mockGame = {
    gameId: 1,
    name: 'Test Match',
    status: 'waiting',
    currentTurn: 1,
    playersCount: 2,
    createdAt: new Date().toISOString(),
    hostName: 'HostUser'
  };

  it('renders game details correctly', () => {
    render(<GameCard game={mockGame} onAction={vi.fn()} />);

    expect(screen.getByText('Test Match')).toBeTruthy();
    expect(screen.getByText('HostUser')).toBeTruthy();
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
    render(<GameCard game={activeGame} onAction={vi.fn()} />);

    expect(screen.getByText('Turn 5')).toBeTruthy();
    expect(screen.getByText('active')).toBeTruthy();
  });

  it('renders correctly when joined', () => {
    render(<GameCard game={mockGame} isJoined={true} onAction={vi.fn()} />);

    expect(screen.getByText('RE-ENTER')).toBeTruthy();
  });

  it('triggers onAction when button is clicked', () => {
    const onAction = vi.fn();
    render(<GameCard game={mockGame} onAction={onAction} />);

    fireEvent.click(screen.getByText('JOIN'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
