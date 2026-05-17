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
    
    // Advance timers step by step
    for (let i = 0; i < 6; i++) {
        await act(async () => {
            vi.advanceTimersByTime(1000);
        });
    }
    
    // After 6s, the close button should definitely be enabled
    const closeBtn = container.querySelector('button.absolute.top-4.right-4');
    expect(closeBtn).toBeTruthy();
    
    if (closeBtn) {
       await fireEvent.click(closeBtn);
       expect(onClose).toHaveBeenCalled();
    }
  });
});
