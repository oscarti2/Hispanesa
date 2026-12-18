import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import UserManagement from '../../components/UserManagement';

// Mock Firebase imports
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

// Create a list of 15 mock users to test pagination and search
const mockUsersList = Array.from({ length: 15 }, (_, i) => ({
  id: `user-id-${i + 1}`,
  username: `User ${i + 1}`,
  email: `user${i + 1}@bafer.com`,
  phone: `123-456-${i + 10}`,
  role: 'invitado',
  delegacion: ''
}));

vi.mock('firebase/firestore', () => {
  return {
    collection: vi.fn(),
    getDocs: vi.fn(() => Promise.resolve({
      docs: [
        ...Array.from({ length: 15 }, (_, i) => ({
          id: `user-id-${i + 1}`,
          data: () => ({
            username: `User ${i + 1}`,
            email: `user${i + 1}@bafer.com`,
            phone: `123-456-${i + 10}`,
            role: 'invitado',
            delegacion: ''
          })
        }))
      ]
    })),
    setDoc: vi.fn(() => Promise.resolve()),
    getDoc: vi.fn(() => Promise.resolve({
      exists: () => true,
      data: () => ({})
    })),
    doc: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
    deleteDoc: vi.fn(() => Promise.resolve()),
    updateDoc: vi.fn(() => Promise.resolve()),
    serverTimestamp: vi.fn()
  };
});

describe('UserManagement Search & Pagination Features', () => {
  it('correctly filters users by email and paginates them 10 by 10', async () => {
    render(<UserManagement />);

    // Wait for the users to be loaded
    await waitFor(() => {
      expect(screen.getByText('User 1')).toBeInTheDocument();
    }, { timeout: 10000 });

    // Page 1 should show first 10 users: User 1 to User 10
    expect(screen.getByText('User 10')).toBeInTheDocument();
    // User 11 should not be displayed on page 1
    expect(screen.queryByText('User 11')).not.toBeInTheDocument();

    // Check pagination status text
    expect(screen.getByText((_, node) => node?.tagName === 'SPAN' && node?.textContent === 'Mostrando 1 al 10 de 15 usuarios')).toBeInTheDocument();

    // Click on page 2 button
    const page2Button = screen.getByRole('button', { name: '2' });
    fireEvent.click(page2Button);

    // Page 2 should show User 11 to User 15
    expect(screen.queryByText('User 1')).not.toBeInTheDocument();
    expect(screen.getByText('User 11')).toBeInTheDocument();
    expect(screen.getByText('User 15')).toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === 'SPAN' && node?.textContent === 'Mostrando 11 al 15 de 15 usuarios')).toBeInTheDocument();

    // Test search filter by email
    const searchInput = screen.getByPlaceholderText('Buscar por correo electrónico...');
    fireEvent.change(searchInput, { target: { value: 'user15@bafer.com' } });

    // The list should now filter and show only User 15
    expect(screen.getByText('User 15')).toBeInTheDocument();
    expect(screen.queryByText('User 11')).not.toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === 'SPAN' && node?.textContent === 'Mostrando 1 al 1 de 1 usuarios')).toBeInTheDocument();

    // Clear search
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getByText('User 1')).toBeInTheDocument();
  }, 15000);
});
