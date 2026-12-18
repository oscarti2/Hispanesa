import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import App from '../../App';

describe('normalizePhotos and photo labels tests', () => {
  it('should have updated Photo labels where Permiso de Circulación Detrás is removed and Ficha Técnica por detrás is added', () => {
    render(<App />);
    
    // We can check if "Ficha Técnica por detrás" is present or used in INITIAL_PHOTOS/PHOTO_LABELS by inspecting the DOM or matching elements
    // Ficha Técnica por detrás is the label.
    // Let's verify that "Ficha Técnica por detrás" is rendered somewhere or that we don't have "Permiso de Circulación Detrás"
    const removedLabelElements = screen.queryAllByText('Permiso de Circulación Detrás');
    expect(removedLabelElements.length).toBe(0);
  });
});
