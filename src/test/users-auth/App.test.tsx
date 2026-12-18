import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import App from '../../App';
import React from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';

describe('App Component', () => {
  it('renders login screen initially', () => {
    render(<App />);
    expect(screen.getByText(/Tasación Inteligente VO/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Contraseña/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Entrar$/ })).toBeInTheDocument();
  });

  it('shows error on failed login', async () => {
    // Force signInWithEmailAndPassword to fail with an error
    vi.mocked(signInWithEmailAndPassword).mockRejectedValueOnce({
      code: 'auth/invalid-credential',
      message: 'Credenciales inválidas'
    });

    render(<App />);
    
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'admin@bafer.local' } });
    fireEvent.change(screen.getByLabelText(/Contraseña/i), { target: { value: 'wrong' } });
    
    fireEvent.click(screen.getByRole('button', { name: /^Entrar$/ }));
    
    // Check if error message is displayed in the UI (it prefixes with "Error: " inside catch block)
    await vi.waitFor(() => {
      expect(screen.getByText(/Credenciales inválidas/i)).toBeInTheDocument();
    });
  });
});
