import { describe, it, expect } from 'vitest';
import {
  isPendingNotifiableAppraisal,
  shouldNotifyUserForAppraisal,
  reconcileAppraisalNotifications,
  type StoredAppraisalNotification,
} from '../../lib/appraisalNotifications';

describe('isPendingNotifiableAppraisal', () => {
  it('acepta tasaciones pendientes reales (TASACION o legacy sin car_type)', () => {
    expect(
      isPendingNotifiableAppraisal({
        id: 't1',
        car_type: 'TASACION',
        entity_type: 'tasacion',
        status: 'pendiente_tasar',
        bought: false,
      })
    ).toBe(true);

    expect(
      isPendingNotifiableAppraisal({
        id: 't2',
        status: 'pendiente',
        valuation_data: { finalOffer: 0 },
      })
    ).toBe(true);

    expect(
      isPendingNotifiableAppraisal({
        id: 't3',
        car_type: 'TASACION',
      })
    ).toBe(true);
  });

  it('excluye vehículos de Compras, Stock/ALD, Demo, Renting y entidades vehiculo aunque no tengan finalOffer', () => {
    const nonAppraisals = [
      { id: 'stock_5644NKC', car_type: 'COMPRA', entity_type: 'vehiculo', status: 'comprado', bought: true },
      { id: 'stock_6466MZY', car_type: 'COMPRA', status: 'comprado', bought: true },
      { id: 'ald_1', car_type: 'ALD', status: 'comprado', bought: true },
      { id: 'ald_2', car_type: 'ALD' },
      { id: 'demo_1', car_type: 'DEMO' },
      { id: 'ext_1', car_type: 'COMPRA_EXTERNA' },
      { id: 'rent_1', car_type: 'RENTING' },
      { id: 'rent_2', source: 'renting_gmail' },
      { id: 'veh_1', entity_type: 'vehiculo', status: 'pendiente_tasar' },
    ];

    for (const record of nonAppraisals) {
      expect(isPendingNotifiableAppraisal(record)).toBe(false);
    }
  });

  it('excluye tasaciones ya tasadas, compradas o vendidas incluso sin finalOffer', () => {
    expect(
      isPendingNotifiableAppraisal({
        id: 't_bought',
        car_type: 'TASACION',
        status: 'comprado',
        bought: true,
      })
    ).toBe(false);

    expect(
      isPendingNotifiableAppraisal({
        id: 't_bought_flag',
        car_type: 'TASACION',
        status: 'pendiente_tasar',
        bought: true,
      })
    ).toBe(false);

    expect(
      isPendingNotifiableAppraisal({
        id: 't_tasado_no_offer',
        car_type: 'TASACION',
        status: 'tasado',
        bought: false,
      })
    ).toBe(false);

    expect(
      isPendingNotifiableAppraisal({
        id: 't_sold',
        car_type: 'TASACION',
        status: 'vendido',
      })
    ).toBe(false);

    expect(
      isPendingNotifiableAppraisal({
        id: 't_with_offer',
        car_type: 'TASACION',
        valuation_data: { finalOffer: 14500 },
      })
    ).toBe(false);
  });
});

describe('shouldNotifyUserForAppraisal', () => {
  it('notifica a admin/tasador de tasaciones pendientes sin asignar y al tasador asignado', () => {
    const pendingUnassigned = {
      id: 't1',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
    };
    const pendingAssigned = {
      id: 't2',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      appraiser_id: 'u_tasador',
    };

    expect(shouldNotifyUserForAppraisal(pendingUnassigned, { id: 'u_admin', role: 'admin' })).toBe(true);
    expect(shouldNotifyUserForAppraisal(pendingUnassigned, { id: 'u_tasador', role: 'tasador' })).toBe(true);
    expect(shouldNotifyUserForAppraisal(pendingUnassigned, { id: 'u_vendedor', role: 'vendedor' })).toBe(false);

    expect(shouldNotifyUserForAppraisal(pendingAssigned, { id: 'u_tasador', role: 'tasador' })).toBe(true);
    expect(shouldNotifyUserForAppraisal(pendingAssigned, { id: 'u_admin', role: 'admin' })).toBe(false);
  });
});

describe('reconcileAppraisalNotifications', () => {
  const adminUser = { id: 'admin_1', role: 'admin' };
  const sessionStart = new Date('2026-11-27T22:50:00.000Z').getTime();

  it('no dispara notificaciones de vehículos de Compras/Stock ni borra las existentes al cambiar de pestaña', () => {
    const existing: StoredAppraisalNotification[] = [
      {
        id: 'tas_pend_1',
        appraisalId: 'tas_pend_1',
        title: 'Nuevo Vehículo Sin Tasador Asignado',
        vehicle: 'TOYOTA COROLLA (1111AAA)',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
    ];

    // 1. Usuario compra una tasación y pasa a la pestaña Compras (paginada)
    const comprasPage = [
      {
        id: 'stock_6466MZY',
        plate: '6937MCC',
        brand_model: 'TOYOTA YARIS',
        car_type: 'COMPRA',
        entity_type: 'vehiculo',
        status: 'comprado',
        bought: true,
      },
      {
        id: 'stock_5644NKC',
        plate: '5644NKC',
        brand_model: 'TOYOTA PROACE',
        car_type: 'COMPRA',
        status: 'comprado',
        bought: true,
      },
    ];

    const onCompras = reconcileAppraisalNotifications({
      appraisals: comprasPage,
      user: adminUser,
      savedNotifications: existing,
      deletedList: [],
      isPartialList: true,
      activeTab: 'compras',
      listPage: 1,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    expect(onCompras.validNotifications).toEqual(existing);
    expect(onCompras.updated).toBe(false);
    expect(onCompras.toastNotification).toBeNull();

    // 2. Usuario vuelve a Tasaciones: tas_pend_1 sigue guardado, no debe volver a saltar toast
    const backToTasaciones = reconcileAppraisalNotifications({
      appraisals: [
        {
          id: 'tas_pend_1',
          car_type: 'TASACION',
          status: 'pendiente_tasar',
          brand_model: 'TOYOTA COROLLA',
          plate: '1111AAA',
          created_at: '2026-11-27T10:00:00.000Z',
        },
      ],
      user: adminUser,
      savedNotifications: onCompras.validNotifications,
      deletedList: [],
      isPartialList: true,
      activeTab: 'appraisals',
      listPage: 1,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    expect(backToTasaciones.validNotifications).toHaveLength(1);
    expect(backToTasaciones.updated).toBe(false);
    expect(backToTasaciones.toastNotification).toBeNull();
  });

  it('elimina la notificación de una tasación al comprarla y no dispara toast por tasaciones antiguas que entren en la página', () => {
    const saved: StoredAppraisalNotification[] = [
      {
        id: 'RDnZpJy3iIQfghQna1QZ',
        appraisalId: 'RDnZpJy3iIQfghQna1QZ',
        title: 'Nuevo Vehículo Sin Tasador Asignado',
        vehicle: 'AUDI A3 (5487KHD)',
        createdAt: '2026-11-20T09:00:00.000Z',
      },
    ];

    // Tras comprar RDnZpJy3iIQfghQna1QZ, entra otra tasación antigua en la página
    const refreshedPage = [
      {
        id: 'RDnZpJy3iIQfghQna1QZ',
        car_type: 'TASACION',
        entity_type: 'tasacion',
        status: 'comprado',
        bought: true,
        plate: '5487KHD',
        brand_model: 'AUDI A3',
        created_at: '2026-11-20T09:00:00.000Z',
      },
      {
        id: 'old_pending_slide_in',
        car_type: 'TASACION',
        status: 'pendiente_tasar',
        bought: false,
        plate: '9999ZZZ',
        brand_model: 'SEAT LEON',
        created_at: '2026-11-15T08:00:00.000Z',
      },
    ];

    const res = reconcileAppraisalNotifications({
      appraisals: refreshedPage,
      user: adminUser,
      savedNotifications: saved,
      deletedList: [],
      isPartialList: true,
      activeTab: 'appraisals',
      listPage: 1,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    // La comprada se limpia y la antigua queda en campana pero SIN disparar toast intrusivo
    expect(res.validNotifications.map((n) => n.appraisalId)).toEqual(['old_pending_slide_in']);
    expect(res.toastNotification).toBeNull();
  });

  it('limpia notificaciones contaminadas previas en localStorage cuando el vehículo aparece en pantalla', () => {
    const polluted: StoredAppraisalNotification[] = [
      {
        id: 'stock_6466MZY',
        appraisalId: 'stock_6466MZY',
        title: 'Nuevo Vehículo Sin Tasador Asignado',
        vehicle: 'TOYOTA YARIS (6937MCC)',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
    ];

    const res = reconcileAppraisalNotifications({
      appraisals: [
        {
          id: 'stock_6466MZY',
          car_type: 'COMPRA',
          entity_type: 'vehiculo',
          status: 'comprado',
          bought: true,
        },
      ],
      user: adminUser,
      savedNotifications: polluted,
      deletedList: [],
      isPartialList: true,
      activeTab: 'compras',
      listPage: 1,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    expect(res.validNotifications).toEqual([]);
    expect(res.updated).toBe(true);
    expect(res.toastNotification).toBeNull();
  });

  it('sí dispara toast en la sincronización inicial y cuando entra una tasación nueva creada durante la sesión', () => {
    const initialRes = reconcileAppraisalNotifications({
      appraisals: [
        {
          id: 'tas_old_1',
          car_type: 'TASACION',
          status: 'pendiente_tasar',
          brand_model: 'BMW X1',
          plate: '1234BCD',
          created_at: '2026-11-26T10:00:00.000Z',
        },
      ],
      user: adminUser,
      savedNotifications: [],
      deletedList: [],
      isPartialList: true,
      activeTab: 'appraisals',
      listPage: 1,
      isInitialSync: true,
      sessionStartedAtMs: sessionStart,
    });

    expect(initialRes.toastNotification?.count).toBe(1);
    expect(initialRes.toastNotification?.latest.appraisalId).toBe('tas_old_1');

    // Llega una tasación nueva durante la sesión
    const liveNewRes = reconcileAppraisalNotifications({
      appraisals: [
        {
          id: 'tas_brand_new',
          car_type: 'TASACION',
          status: 'pendiente_tasar',
          brand_model: 'LEXUS UX',
          plate: '5678FGH',
          created_at: '2026-11-27T22:55:00.000Z',
        },
      ],
      user: adminUser,
      savedNotifications: initialRes.validNotifications,
      deletedList: [],
      isPartialList: true,
      activeTab: 'appraisals',
      listPage: 1,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    expect(liveNewRes.toastNotification?.count).toBe(1);
    expect(liveNewRes.toastNotification?.latest.appraisalId).toBe('tas_brand_new');
    // Y mantiene tas_old_1 que está en otra página/pos
    expect(liveNewRes.validNotifications.map((n) => n.appraisalId)).toEqual(['tas_old_1', 'tas_brand_new']);
  });

  it('no dispara toast al paginar a páginas > 1 y respeta notificaciones eliminadas salvo reasignación', () => {
    const page2Res = reconcileAppraisalNotifications({
      appraisals: [
        {
          id: 'tas_page2',
          car_type: 'TASACION',
          status: 'pendiente_tasar',
          brand_model: 'KIA NIRO',
          plate: '4444KKK',
          created_at: '2026-11-27T22:59:00.000Z',
        },
        {
          id: 'tas_deleted',
          car_type: 'TASACION',
          status: 'pendiente_tasar',
          brand_model: 'FORD FOCUS',
          plate: '3333JJJ',
          created_at: '2026-11-20T10:00:00.000Z',
        },
      ],
      user: adminUser,
      savedNotifications: [],
      deletedList: [{ appraisalId: 'tas_deleted', deletedAt: '2026-11-21T10:00:00.000Z' }],
      isPartialList: true,
      activeTab: 'appraisals',
      listPage: 2,
      isInitialSync: false,
      sessionStartedAtMs: sessionStart,
    });

    expect(page2Res.validNotifications.map((n) => n.appraisalId)).toEqual(['tas_page2']);
    expect(page2Res.toastNotification).toBeNull();
  });
});
