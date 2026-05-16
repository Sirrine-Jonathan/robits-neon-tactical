import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AboutPage from '../AboutPage';
import React from 'react';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    isAuthenticated: false,
    user: null,
  }))
}));

describe('AboutPage', () => {
  it('renders the About page with essential sections', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>
    );

    // Verify main headings
    expect(screen.getByText(/What is Robits/i)).toBeTruthy();
    expect(screen.getByText(/OBJECTIVE/i)).toBeTruthy();
    expect(screen.getByText(/Movement & Commands/i)).toBeTruthy();

    // Verify back button exists
    expect(screen.getByText('BACK TO MAIN MENU')).toBeTruthy();
  });
});
