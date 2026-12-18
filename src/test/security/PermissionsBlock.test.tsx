import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../../App';
import React from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onSnapshot } from 'firebase/firestore';

describe('Dashboard Loading Screen Block', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login safely even if role permissions subscription fails initially', async () => {
    // Simulate user not logged in initially
    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback) => {
      // @ts-ignore
      callback(null);
      return () => {};
    });

    // Simulate an error in onSnapshot
    vi.mocked(onSnapshot).mockImplementation((query, onNext, onError) => {
      if (typeof onError === 'function') {
        onError(new Error("Missing or insufficient permissions.") as any);
      } else if (onNext && typeof onNext === 'object' && (onNext as any).error) {
        (onNext as any).error(new Error("Missing or insufficient permissions.") as any);
      }
      return () => {};
    });

    let renderResult;
    await act(async () => {
      renderResult = render(<App />);
    });

    // Ensure it doesn't get stuck on "Cargando base de datos segura..."
    expect(screen.queryByText(/Cargando base de datos segura/i)).not.toBeInTheDocument();
    
    // Check that we see the login screen
    expect(screen.getByText(/Tasación Inteligente VO/i)).toBeInTheDocument();
  });
});
