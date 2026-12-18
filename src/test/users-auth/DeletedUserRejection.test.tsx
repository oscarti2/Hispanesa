// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../../App';
import { onAuthStateChanged, signOut, deleteUser } from 'firebase/auth';
import { getDoc } from 'firebase/firestore';

vi.mock('../../services/geminiService', () => ({
  analyzeImageForDamages: vi.fn(),
  extractDocumentData: vi.fn(),
  extractMileage: vi.fn(),
  extractToshikoData: vi.fn(),
}));

describe('Deleted User Security & Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects deleted/unauthorized users whose Firestore profile document does not exist', async () => {
    // Mock user without document in Firestore
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => false,
      data: () => null,
    } as any);

    // Mock onAuthStateChanged to trigger with a deleted user
    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback: any) => {
      callback({
        uid: 'deleted-user-uid',
        email: 'deleted.guest@example.com',
        displayName: 'Deleted Guest'
      });
      return vi.fn();
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Tu usuario no está registrado en el sistema o ha sido eliminado/i)).toBeInTheDocument();
    });

    expect(signOut).toHaveBeenCalled();
  });

  it('allows active users whose Firestore profile exists', async () => {
    // Mock user with valid document in Firestore
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        username: 'active_guest',
        role: 'invitado',
        email: 'active.guest@example.com'
      }),
    } as any);

    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback: any) => {
      callback({
        uid: 'active-user-uid',
        email: 'active.guest@example.com',
        displayName: 'Active Guest'
      });
      return vi.fn();
    });

    render(<App />);

    await waitFor(() => {
      // User should enter and see header or app content
      expect(screen.queryByText(/Tu usuario no está registrado en el sistema/i)).not.toBeInTheDocument();
    });
  });
});
