import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FieldStatus } from '../FieldStatus';
import React from 'react';

describe('FieldStatus', () => {
  it('renders player and enemy positions', () => {
    const battle = {
      playerRobot: {
        id: 'p1',
        name: 'Alpha',
        position: { x: 5, y: 5 },
        color: 'cyan',
      },
      enemies: [
        {
          id: 'e1',
          name: 'Omega',
          position: { x: 2, y: 2 },
          color: 'rose',
        }
      ]
    };

    render(<FieldStatus battle={battle as any} />);

    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('[5,5]')).toBeTruthy();
    
    expect(screen.getByText('Omega')).toBeTruthy();
    expect(screen.getByText('[2,2]')).toBeTruthy();
  });
});
