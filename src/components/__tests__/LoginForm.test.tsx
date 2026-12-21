import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LoginForm from '../Auth/LoginForm';
import React from 'react';
import * as authService from '../../services/authService';

// Mock the AuthContext
const mockLogin = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    login: mockLogin
  })
}));

vi.mock('../../services/authService', () => ({
  loginUser: vi.fn()
}));

const trackMock = vi.hoisted(() => vi.fn());
vi.mock('../../analytics', () => ({
  track: trackMock
}));

describe('LoginForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login form correctly', () => {
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/Email Address/i)).toBeTruthy();
    expect(screen.getByLabelText('Password', { exact: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Log In/i })).toBeTruthy();
  });

  it('shows password when toggle is clicked', () => {
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText('Password', { exact: true }) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    // Click the eye icon button (the last button inside the password relative div)
    const toggleBtn = passwordInput.nextElementSibling as HTMLButtonElement;
    fireEvent.click(toggleBtn);

    expect(passwordInput.type).toBe('text');
  });

  it('handles successful login', async () => {
    const mockResponse = { token: 'fake-token', user: { id: 1, email: 'test@test.com' } };
    vi.mocked(authService.loginUser).mockResolvedValue(mockResponse as any);
    const onLoginSuccess = vi.fn();

    render(
      <MemoryRouter>
        <LoginForm onLoginSuccess={onLoginSuccess} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'test@test.com' } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'password123' } });
    
    fireEvent.click(screen.getByRole('button', { name: /Log In/i }));

    await waitFor(() => {
      expect(authService.loginUser).toHaveBeenCalledWith({ email: 'test@test.com', password: 'password123' });
      expect(mockLogin).toHaveBeenCalledWith('fake-token', mockResponse.user);
      expect(onLoginSuccess).toHaveBeenCalled();
      expect(trackMock).toHaveBeenCalledWith('login_completed', {
        method: 'email', invite_redeemed: false
      });
    });
  });

  it('handles failed login', async () => {
    vi.mocked(authService.loginUser).mockRejectedValue(new Error('Invalid credentials'));

    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'test@test.com' } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'wrongpass' } });
    
    fireEvent.click(screen.getByRole('button', { name: /Log In/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid credentials')).toBeTruthy();
      expect(mockLogin).not.toHaveBeenCalled();
    });
  });
});
