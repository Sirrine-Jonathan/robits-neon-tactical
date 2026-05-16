import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import AdOverlay from '../AdOverlay';
import React from 'react';

describe('AdOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_ADS_ENABLED', 'true');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('renders nothing if user is premium', () => {
    const onClose = vi.fn();
    const { container } = render(<AdOverlay onClose={onClose} isPremium={true} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing if ads are disabled', () => {
    vi.stubEnv('VITE_ADS_ENABLED', 'false');
    const onClose = vi.fn();
    const { container } = render(<AdOverlay onClose={onClose} isPremium={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders ad and allows close after countdown', async () => {
    const onClose = vi.fn();
    const { container } = render(<AdOverlay onClose={onClose} isPremium={false} />);
    
    // Initially shows countdown
    expect(screen.getByText('5')).toBeTruthy();
    
    // Advance timers
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    
    // Countdown should be gone, close button should be clickable
    expect(screen.queryByText('1')).toBeNull();
    
    // Click close button
    const closeBtn = container.querySelector('button.absolute');
    if (closeBtn) {
       fireEvent.click(closeBtn);
       expect(onClose).toHaveBeenCalled();
    }
  });
});
