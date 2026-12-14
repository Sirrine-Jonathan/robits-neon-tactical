import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FeedbackButton from '../FeedbackButton';
import React from 'react';

// Mock the modal since we only want to test the button behavior here
vi.mock('../DefectReportModal', () => ({
  default: ({ isOpen, onClose }: any) => isOpen ? (
    <div data-testid="mock-modal">
      <button onClick={onClose}>Close Modal</button>
    </div>
  ) : null
}));

describe('FeedbackButton', () => {
  it('renders nav variant by default', () => {
    const { container } = render(<FeedbackButton />);
    expect(screen.getByText('BUG')).toBeTruthy();
  });

  it('renders sidebar variant', () => {
    render(<FeedbackButton variant="sidebar" />);
    expect(screen.getByText('REPORT DEFECT')).toBeTruthy();
  });

  it('renders footer variant', () => {
    render(<FeedbackButton variant="footer" />);
    expect(screen.getByText('Report Issue')).toBeTruthy();
  });

  it('opens and closes modal on click', () => {
    render(<FeedbackButton variant="nav" />);
    
    // Initially modal is not open
    expect(screen.queryByTestId('mock-modal')).toBeNull();
    
    // Click button to open
    fireEvent.click(screen.getByText('BUG'));
    expect(screen.getByTestId('mock-modal')).toBeTruthy();
    
    // Click close in mock modal
    fireEvent.click(screen.getByText('Close Modal'));
    expect(screen.queryByTestId('mock-modal')).toBeNull();
  });
});
