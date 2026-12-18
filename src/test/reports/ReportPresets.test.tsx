import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import ReportsModule from '../../components/ReportsModule';

const mockPresetsList = [
  {
    id: 'preset-with-exclusion',
    name: 'Informe Exclusión Test',
    filters: {
      statuses: ['pendiente_tasar'],
      carTypes: ['turismo']
    },
    excludeFilters: {
      status: true,
      carType: true,
      delegacion: false,
      fuel: false
    },
    customFilters: {
      dotacion: ['Navegador'],
      dotacion_exclude: true
    },
    visibleColumns: ['brand_model', 'plate', 'status'],
    activeFilters: ['filter_status', 'filter_car_type', 'status', 'carType'],
    isPublic: false,
    userId: 'user-123'
  }
];

let mockDocs: any[] = [];

// We mock firebase to avoid hitting the actual Firestore network layer during unit test runs
vi.mock('firebase/firestore', () => {
  return {
    collection: vi.fn(),
    getDocs: vi.fn(() => Promise.resolve({
      docs: mockDocs.map(d => ({
        id: d.id,
        data: () => d
      }))
    })),
    orderBy: vi.fn(),
    query: vi.fn(),
    doc: vi.fn(),
    getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
    addDoc: vi.fn(() => Promise.resolve({ id: 'mock-preset-id' })),
    updateDoc: vi.fn(() => Promise.resolve()),
    setDoc: vi.fn(() => Promise.resolve()),
    deleteDoc: vi.fn(() => Promise.resolve()),
    serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP')
  };
});

vi.mock('../../lib/firebase', () => {
  return {
    db: {},
    auth: {
      currentUser: {
        uid: 'user-123',
        displayName: 'Test User',
        email: 'test@bafer.es'
      }
    },
    handleFirestoreError: vi.fn(),
    OperationType: {
      CREATE: 'create',
      UPDATE: 'update',
      DELETE: 'delete',
      LIST: 'list',
      GET: 'get',
      WRITE: 'write'
    }
  };
});

describe('Reports Filter Presets Feature', () => {
  it('renders the Presets dropdown and Save button in ReportsModule', () => {
    render(<ReportsModule appraisals={[]} usersMap={{}} />);

    // Verify the filters header and elements are rendered properly
    expect(screen.getByText('Gestión de Informes')).toBeInTheDocument();
    expect(screen.getByTestId('preset-select')).toBeInTheDocument();
    expect(screen.getByTestId('open-save-preset-btn')).toBeInTheDocument();
  });

  it('opens the Save Preset modal when Clicking Save Current Filter button', async () => {
    render(<ReportsModule appraisals={[]} usersMap={{}} />);

    const openBtn = screen.getByTestId('open-save-preset-btn');
    fireEvent.click(openBtn);

    // Modal elements should now be visible
    expect(screen.getByText('Guardar como Informe')).toBeInTheDocument();
    expect(screen.getByTestId('new-preset-name-input')).toBeInTheDocument();
    expect(screen.getByTestId('new-preset-public-checkbox')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-save-preset-btn')).toBeInTheDocument();
    expect(screen.getByTestId('cancel-save-preset-btn')).toBeInTheDocument();
  });

  it('closes the modal on cancel', () => {
    render(<ReportsModule appraisals={[]} usersMap={{}} />);

    // Open
    fireEvent.click(screen.getByTestId('open-save-preset-btn'));
    expect(screen.getByText('Guardar como Informe')).toBeInTheDocument();

    // Close
    fireEvent.click(screen.getByTestId('cancel-save-preset-btn'));
    expect(screen.queryByText('Guardar como Informe')).not.toBeInTheDocument();
  });

  it('saves excludeFilters when saving a preset with exclusion mode enabled', async () => {
    const { addDoc } = await import('firebase/firestore');
    render(<ReportsModule appraisals={[]} usersMap={{}} />);

    // Enable filters via Configurar Informe since default starts with clean slate (no filters)
    fireEvent.click(screen.getByText('Configurar Informe'));
    const todosButtons = screen.getAllByText('Todos');
    fireEvent.click(todosButtons[0]);
    fireEvent.click(screen.getByText('Cerrar y Aplicar'));

    // Open Estado filter dropdown
    const estadoFilterButton = screen.getByTestId('filter-btn-estado');
    fireEvent.click(estadoFilterButton);

    // Toggle "Modo Exclusión"
    const exclusionCheckboxes = screen.getAllByRole('checkbox', { name: /Modo Exclusión/i });
    fireEvent.click(exclusionCheckboxes[0]);

    // Open Save Preset modal
    fireEvent.click(screen.getByTestId('open-save-preset-btn'));

    // Input preset name
    const nameInput = screen.getByTestId('new-preset-name-input');
    fireEvent.change(nameInput, { target: { value: 'Mi Informe Exclusiones' } });

    // Confirm save
    fireEvent.click(screen.getByTestId('confirm-save-preset-btn'));

    await waitFor(() => {
      expect(addDoc).toHaveBeenCalled();
      const calledWithData = (addDoc as any).mock.calls[(addDoc as any).mock.calls.length - 1][1];
      expect(calledWithData.name).toBe('Mi Informe Exclusiones');
      expect(calledWithData.excludeFilters).toBeDefined();
      // One of the exclude filters was checked
      expect(typeof calledWithData.excludeFilters.status).toBe('boolean');
      expect(calledWithData.excludeFilters.status).toBe(true);
    });
  }, 15000);

  it('restores exclusion mode correctly when loading a saved preset', async () => {
    mockDocs = [...mockPresetsList];
    render(<ReportsModule appraisals={[]} usersMap={{}} />);

    // Wait for presets to load into select
    await waitFor(() => {
      const select = screen.getByTestId('preset-select') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });

    // Select the preset with exclusion
    const select = screen.getByTestId('preset-select');
    fireEvent.change(select, { target: { value: 'preset-with-exclusion' } });

    // The clear/reset button should appear
    expect(screen.getByTestId('clear-preset-btn')).toBeInTheDocument();

    // Now open Estado filter dropdown to check if Modo Exclusión is checked
    const estadoFilterButton = screen.getByTestId('filter-btn-estado');
    fireEvent.click(estadoFilterButton);

    const checkboxes = screen.getAllByRole('checkbox', { name: /Modo Exclusión/i });
    // The opened filter should have checked exclusion mode
    const isAnyChecked = checkboxes.some(cb => (cb as HTMLInputElement).checked);
    expect(isAnyChecked).toBe(true);

    // Now test clicking Restablecer ✕
    fireEvent.click(screen.getByTestId('clear-preset-btn'));

    // Preset is cleared: filter and clear button should be reset/unmounted
    expect(screen.queryByTestId('filter-btn-estado')).not.toBeInTheDocument();
    expect(screen.queryByTestId('clear-preset-btn')).not.toBeInTheDocument();

    // If filters are re-enabled, exclusion mode is unchecked
    fireEvent.click(screen.getByText('Configurar Informe'));
    const todosButtons = screen.getAllByText('Todos');
    fireEvent.click(todosButtons[0]);
    fireEvent.click(screen.getByText('Cerrar y Aplicar'));

    const reOpenedBtn = screen.getByTestId('filter-btn-estado');
    fireEvent.click(reOpenedBtn);
    const newCheckboxes = screen.getAllByRole('checkbox', { name: /Modo Exclusión/i });
    const allUnchecked = newCheckboxes.every(cb => !(cb as HTMLInputElement).checked);
    expect(allUnchecked).toBe(true);
  });

  it('allows admins to access all saved presets regardless of isPublic or sharedWith', async () => {
    mockDocs = [
      {
        id: 'preset-public',
        name: 'Informe Publico',
        isPublic: true,
        userId: 'other-user-1',
        sharedWith: []
      },
      {
        id: 'preset-private-user2',
        name: 'Informe Privado de User 2',
        isPublic: false,
        userId: 'other-user-2',
        sharedWith: []
      },
      {
        id: 'preset-private-user3',
        name: 'Informe Privado de User 3',
        isPublic: false,
        userId: 'other-user-3',
        sharedWith: ['some-other-user']
      }
    ];

    // Admin user rendering ReportsModule
    render(
      <ReportsModule 
        appraisals={[]} 
        usersMap={{}} 
        currentUser={{ id: 'admin-user-id', role: 'admin' }} 
      />
    );

    await waitFor(() => {
      const select = screen.getByTestId('preset-select') as HTMLSelectElement;
      // Should have default option + 3 presets = 4 options
      expect(select.options.length).toBe(4);
      const optionTexts = Array.from(select.options).map(o => o.text);
      expect(optionTexts.some(t => t.includes('Informe Publico'))).toBe(true);
      expect(optionTexts.some(t => t.includes('Informe Privado de User 2'))).toBe(true);
      expect(optionTexts.some(t => t.includes('Informe Privado de User 3'))).toBe(true);
    });
  });

  it('restricts non-admin users from seeing private presets not shared with them', async () => {
    mockDocs = [
      {
        id: 'preset-public',
        name: 'Informe Publico',
        isPublic: true,
        userId: 'other-user-1',
        sharedWith: []
      },
      {
        id: 'preset-private-user2',
        name: 'Informe Privado de User 2',
        isPublic: false,
        userId: 'other-user-2',
        sharedWith: []
      },
      {
        id: 'preset-private-shared-with-me',
        name: 'Informe Privado Compartido Conmigo',
        isPublic: false,
        userId: 'other-user-3',
        sharedWith: ['my-vendedor-id']
      }
    ];

    // Non-admin user rendering ReportsModule
    render(
      <ReportsModule 
        appraisals={[]} 
        usersMap={{}} 
        currentUser={{ id: 'my-vendedor-id', role: 'vendedor' }} 
      />
    );

    await waitFor(() => {
      const select = screen.getByTestId('preset-select') as HTMLSelectElement;
      // Should have default option + 2 accessible presets = 3 options
      expect(select.options.length).toBe(3);
      const optionTexts = Array.from(select.options).map(o => o.text);
      expect(optionTexts.some(t => t.includes('Informe Publico'))).toBe(true);
      expect(optionTexts.some(t => t.includes('Informe Privado Compartido Conmigo'))).toBe(true);
      // Private preset not shared should NOT be present
      expect(optionTexts.some(t => t.includes('Informe Privado de User 2'))).toBe(false);
    });
  });

  it('renders Compartir button when a saved preset is loaded, opens share modal, and updates shared users', async () => {
    const { updateDoc } = await import('firebase/firestore');
    mockDocs = [
      {
        id: 'preset-to-share-1',
        name: 'Informe Ventas Trimestre',
        isPublic: false,
        userId: 'user-123',
        createdBy: 'Test User',
        sharedWith: ['user-456']
      }
    ];

    const usersMap = {
      'user-123': 'Test User',
      'user-456': 'Ana García',
      'user-789': 'Carlos Vendedor',
      'user-client': 'Cliente Invitado'
    };

    const usersRolesMap = {
      'user-123': 'admin',
      'user-456': 'tasador',
      'user-789': 'vendedor',
      'user-client': 'invitado'
    };

    render(
      <ReportsModule 
        appraisals={[]} 
        usersMap={usersMap}
        usersRolesMap={usersRolesMap}
        currentUser={{ id: 'user-123', role: 'admin' }} 
      />
    );

    // Wait for presets to load and select the preset
    await waitFor(() => {
      const select = screen.getByTestId('preset-select') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });

    fireEvent.change(screen.getByTestId('preset-select'), { target: { value: 'preset-to-share-1' } });

    // The Compartir button should appear in the toolbar
    const shareBtn = await screen.findByTestId('share-preset-btn');
    expect(shareBtn).toBeInTheDocument();

    // Click Compartir to open modal
    fireEvent.click(shareBtn);

    // Verify modal elements
    expect(screen.getByText('Compartir Informe Guardado')).toBeInTheDocument();
    expect(screen.getAllByText('Informe Ventas Trimestre').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('share-preset-public-toggle')).toBeInTheDocument();

    // Check that existing shared user is checked (Ana García / user-456)
    const checkboxAna = screen.getByTestId('share-user-checkbox-user-456') as HTMLInputElement;
    expect(checkboxAna.checked).toBe(true);

    // Carlos Vendedor (user-789) is not yet checked
    const checkboxCarlos = screen.getByTestId('share-user-checkbox-user-789') as HTMLInputElement;
    expect(checkboxCarlos.checked).toBe(false);

    // Guest / cliente should be excluded
    expect(screen.queryByTestId('share-user-checkbox-user-client')).not.toBeInTheDocument();

    // Select Carlos Vendedor to share with him as well
    fireEvent.click(checkboxCarlos);
    expect(checkboxCarlos.checked).toBe(true);

    // Save and Share
    fireEvent.click(screen.getByTestId('confirm-share-preset-btn'));

    await waitFor(() => {
      expect(updateDoc).toHaveBeenCalled();
      const lastCall = (updateDoc as any).mock.calls[(updateDoc as any).mock.calls.length - 1];
      const payload = lastCall[1];
      expect(payload.sharedWith).toContain('user-456');
      expect(payload.sharedWith).toContain('user-789');
      expect(payload.isPublic).toBe(false);
    });
  });

  it('allows making a saved report public from the share modal', async () => {
    const { updateDoc } = await import('firebase/firestore');
    mockDocs = [
      {
        id: 'preset-make-public',
        name: 'Informe Para Toda la Empresa',
        isPublic: false,
        userId: 'user-123',
        createdBy: 'Test User',
        sharedWith: []
      }
    ];

    render(
      <ReportsModule 
        appraisals={[]} 
        usersMap={{ 'user-123': 'Test User' }}
        currentUser={{ id: 'user-123', role: 'admin' }} 
      />
    );

    await waitFor(() => {
      const select = screen.getByTestId('preset-select') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });

    fireEvent.change(screen.getByTestId('preset-select'), { target: { value: 'preset-make-public' } });
    const shareBtn = await screen.findByTestId('share-preset-btn');
    fireEvent.click(shareBtn);

    // Toggle public switch
    const publicToggle = screen.getByTestId('share-preset-public-toggle') as HTMLInputElement;
    expect(publicToggle.checked).toBe(false);
    fireEvent.click(publicToggle);
    expect(publicToggle.checked).toBe(true);

    // Confirm share
    fireEvent.click(screen.getByTestId('confirm-share-preset-btn'));

    await waitFor(() => {
      expect(updateDoc).toHaveBeenCalled();
      const lastCall = (updateDoc as any).mock.calls[(updateDoc as any).mock.calls.length - 1];
      expect(lastCall[1].isPublic).toBe(true);
    });
  });

  it('allows sharing a saved report from the Mis Informes management list', async () => {
    mockDocs = [
      {
        id: 'preset-from-list',
        name: 'Informe Lista Gestionar',
        isPublic: false,
        userId: 'user-123',
        createdBy: 'Test User',
        sharedWith: []
      }
    ];

    render(
      <ReportsModule 
        appraisals={[]} 
        usersMap={{ 'user-123': 'Test User', 'user-999': 'Laura Vendedora' }}
        currentUser={{ id: 'user-123', role: 'admin' }} 
      />
    );

    // Mis Informes button should be rendered
    const manageBtn = await screen.findByTestId('manage-presets-btn');
    expect(manageBtn).toBeInTheDocument();
    fireEvent.click(manageBtn);

    // Mis Informes modal is visible
    expect(screen.getByText('Informes Guardados')).toBeInTheDocument();
    expect(screen.getByText('Informe Lista Gestionar')).toBeInTheDocument();

    // Click Compartir button on the row
    const rowShareBtn = screen.getByTestId('share-preset-row-btn-preset-from-list');
    expect(rowShareBtn).toBeInTheDocument();
    fireEvent.click(rowShareBtn);

    // Share modal opens for this preset
    expect(screen.getByText('Compartir Informe Guardado')).toBeInTheDocument();
    expect(screen.getAllByText('Informe Lista Gestionar').length).toBeGreaterThanOrEqual(1);

    // Close share modal
    fireEvent.click(screen.getByTestId('cancel-share-preset-btn'));
    expect(screen.queryByText('Compartir Informe Guardado')).not.toBeInTheDocument();
  });

});

