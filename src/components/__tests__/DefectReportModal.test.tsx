import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DefectReportModal from '../DefectReportModal';
import React from 'react';
import { toast } from 'sonner';

// Mock contexts and libraries
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ token: 'mock-token' }))
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

// Mock fetch globally
const originalFetch = global.fetch;

describe('DefectReportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true })
    } as any);
  });

  afterAll(() => {
      global.fetch = originalFetch;
  });

  it('renders correctly when open', () => {
    render(<DefectReportModal isOpen={true} onClose={vi.fn()} />);
    
    expect(screen.getByText('Report Defect')).toBeTruthy();
    expect(screen.getByPlaceholderText('What happened? What did you expect?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /SUBMIT REPORT/i })).toBeTruthy();
  });

  it('does not render when closed', () => {
    const { container } = render(<DefectReportModal isOpen={false} onClose={vi.fn()} />);
    expect(screen.queryByText('Report Defect')).toBeNull();
  });

  it('shows error toast if description is empty', async () => {
    render(<DefectReportModal isOpen={true} onClose={vi.fn()} />);
    
    const submitBtn = screen.getByRole('button', { name: /SUBMIT REPORT/i });
    await fireEvent.click(submitBtn);
    
    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Please provide a description.');
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('submits successfully with valid data', async () => {
    const onClose = vi.fn();
    render(<DefectReportModal isOpen={true} onClose={onClose} />);
    
    const descInput = screen.getByPlaceholderText('What happened? What did you expect?');
    fireEvent.change(descInput, { target: { value: 'Game crashed' } });
    
    const submitBtn = screen.getByRole('button', { name: /SUBMIT REPORT/i });
    fireEvent.click(submitBtn);
    
    await waitFor(() => {
        expect(global.fetch).toHaveBeenCalled();
        expect(toast.success).toHaveBeenCalledWith('Report submitted successfully. Thank you!');
        expect(onClose).toHaveBeenCalled();
    });
  });
  
  it('handles submission errors', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    render(<DefectReportModal isOpen={true} onClose={vi.fn()} />);
    
    const descInput = screen.getByPlaceholderText('What happened? What did you expect?');
    fireEvent.change(descInput, { target: { value: 'Game crashed' } });
    
    const submitBtn = screen.getByRole('button', { name: /SUBMIT REPORT/i });
    fireEvent.click(submitBtn);
    
    await waitFor(() => {
        expect(global.fetch).toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalledWith('Failed to submit report. Please try again.');
    });
  });
});
