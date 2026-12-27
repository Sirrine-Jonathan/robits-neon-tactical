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
    expect(screen.getByText(/HOW TO PLAY/i)).toBeTruthy();
    expect(screen.getByText(/OBJECTIVE/i)).toBeTruthy();
    expect(screen.getByText(/HAZARD DATABASE/i)).toBeTruthy();

    // Verify back button exists
    expect(screen.getByText('BACK TO MAIN MENU')).toBeTruthy();
    expect(document.body.textContent).toContain("anywhere from 1 to 18");
    expect(document.body.textContent).not.toContain("1 to 50");
    expect(document.body.textContent).toContain("Belt tiles scroll only while conveyors are carrying");
  });
});
