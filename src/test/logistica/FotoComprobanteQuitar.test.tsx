import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';

vi.mock('../../lib/firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('../../services/geminiService', () => ({
  uploadPhotoToGCS: vi.fn(async () => ({ success: true, url: '/api/gemini/view-image?path=uploads%2Fphoto-1.jpeg' })),
}));
vi.mock('../../lib/imageUtils', () => ({ compressImage: vi.fn(async (b: string) => b) }));

import { FotoComprobante } from '../../components/RecepcionCoche';

function Prueba({ opcional }: { opcional: boolean }) {
  const [url, setUrl] = useState('');
  return <><FotoComprobante etiqueta="Foto de las llaves" url={url} onChange={setUrl} opcional={opcional} /><span data-testid="valor">{url || 'vacía'}</span></>;
}

const subir = async () => {
  fireEvent.change(screen.getByLabelText('Foto de las llaves'), { target: { files: [new File(['x'], 'f.jpg', { type: 'image/jpeg' })] } });
  await waitFor(() => expect(screen.getByAltText('Foto de las llaves')).toBeTruthy());
};

describe('FotoComprobante · quitar la foto', () => {
  it('si la foto es opcional, se puede quitar y la casilla vuelve a quedar sin foto', async () => {
    render(<Prueba opcional />);
    expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull();
    await subir();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto de las llaves' }));
    expect(screen.getByTestId('valor').textContent).toBe('vacía');
    expect(screen.queryByAltText('Foto de las llaves')).toBeNull();
    expect(screen.getByText('Añadir foto de las llaves (opcional)')).toBeTruthy();
  });

  it('si es obligatoria (Stock), no aparece «Quitar»', async () => {
    render(<Prueba opcional={false} />);
    await subir();
    expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull();
  });
});
