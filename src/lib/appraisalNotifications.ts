export interface StoredAppraisalNotification {
  id: string;
  appraisalId: string;
  title: string;
  vehicle: string;
  createdAt: string;
}

export interface DeletedNotificationEntry {
  appraisalId: string;
  deletedAt: string;
}

export interface NotificationUser {
  id: string;
  role?: string;
}

export interface WelcomeToastPayload {
  count: number;
  latest: StoredAppraisalNotification;
}

export interface ReconcileNotificationsParams {
  appraisals: any[];
  user: NotificationUser;
  savedNotifications: StoredAppraisalNotification[];
  deletedList: DeletedNotificationEntry[];
  isPartialList: boolean;
  activeTab: string;
  listPage?: number;
  isInitialSync?: boolean;
  sessionStartedAtMs?: number;
}

export interface ReconcileNotificationsResult {
  validNotifications: StoredAppraisalNotification[];
  updated: boolean;
  toastNotification: WelcomeToastPayload | null;
}

const COMPLETED_OR_CLOSED_STATUSES = new Set([
  'comprado',
  'vendido',
  'tasado',
  'rechazado',
  'cancelado',
]);

const EXPLICIT_PENDING_STATUSES = new Set([
  'pendiente_tasar',
  'pending',
  'pendiente',
]);

export function parseTimestampMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'string') {
    const ms = new Date(value).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, any>;
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null;
    }
    const seconds = typeof obj._seconds === 'number' ? obj._seconds : typeof obj.seconds === 'number' ? obj.seconds : null;
    if (seconds !== null) {
      return seconds * 1000;
    }
  }
  return null;
}

function toIsoStringOrNow(value: unknown): string {
  const ms = parseTimestampMs(value);
  return ms !== null ? new Date(ms).toISOString() : new Date().toISOString();
}

/**
 * Returns true only for genuine pending appraisals (`TASACION` / legacy untyped)
 * that have not been appraised, bought, sold, or converted into a stock/purchase vehicle.
 */
export function isPendingNotifiableAppraisal(a: any): boolean {
  if (!a || typeof a !== 'object') return false;

  // Exclude separated `vehicles` entities and non-appraisal car types/sources
  if (typeof a.entity_type === 'string' && a.entity_type.toLowerCase().trim() === 'vehiculo') {
    return false;
  }
  if (a.source === 'renting_gmail') return false;

  const carType = typeof a.car_type === 'string' ? a.car_type.toUpperCase().trim() : '';
  if (carType && carType !== 'TASACION') {
    return false;
  }

  // Exclude bought, sold, appraised, or otherwise closed records
  if (a.bought === true) return false;

  const status = typeof a.status === 'string' ? a.status.toLowerCase().trim() : '';
  if (COMPLETED_OR_CLOSED_STATUSES.has(status)) {
    return false;
  }

  const estadoVenta = typeof a.estado_venta === 'string' ? a.estado_venta.toLowerCase().trim() : '';
  if (estadoVenta === 'vendido') {
    return false;
  }

  const hasFinalOffer = Number(a.valuation_data?.finalOffer || 0) > 0;
  if (hasFinalOffer) {
    return false;
  }

  if (!status || EXPLICIT_PENDING_STATUSES.has(status)) {
    return true;
  }

  return false;
}

/**
 * Checks if the given user should receive or keep an in-app notification for an appraisal.
 */
export function shouldNotifyUserForAppraisal(
  a: any,
  user: NotificationUser | null | undefined
): boolean {
  if (!user?.id) return false;
  if (!isPendingNotifiableAppraisal(a)) return false;

  // 1. Directly assigned to this user
  if (a.appraiser_id === user.id) {
    return true;
  }

  // 2. Unassigned, and current user is an admin or tasador
  const isUnassigned = !a.appraiser_id;
  const canPickAppraisal =
    user.role === 'admin' ||
    user.role === 'tasador' ||
    user.role === 'tasador-creador';

  return isUnassigned && canPickAppraisal;
}

/**
 * Reconciles persisted in-app notifications against the currently loaded `appraisals` list
 * without wiping notifications across paginated views/tabs or firing phantom toasts
 * when purchasing an appraisal or switching tabs/pages.
 */
export function reconcileAppraisalNotifications(
  params: ReconcileNotificationsParams
): ReconcileNotificationsResult {
  const {
    appraisals,
    user,
    savedNotifications,
    deletedList,
    isPartialList,
    activeTab,
    listPage = 1,
    isInitialSync = false,
    sessionStartedAtMs,
  } = params;

  const byId = new Map<string, any>();
  for (const item of appraisals) {
    if (item?.id) {
      byId.set(item.id, item);
    }
  }

  const validNotifications = savedNotifications.filter((n) => {
    const found = byId.get(n.appraisalId);
    if (found) {
      return shouldNotifyUserForAppraisal(found, user);
    }
    // In paginated mode or when viewing another tab (compras/ald/renting), `appraisals`
    // only holds a slice of records, so missing IDs must NOT be purged.
    return isPartialList || activeTab !== 'appraisals';
  });

  let updated = validNotifications.length !== savedNotifications.length;
  const newlyAddedEntries: Array<{
    notification: StoredAppraisalNotification;
    assignedAtMs: number | null;
  }> = [];

  // Only discover new notifications from the appraisals tab when using server pagination
  const canDiscoverFromCurrentList = !isPartialList || activeTab === 'appraisals';

  if (canDiscoverFromCurrentList) {
    const pendingNotifiable = appraisals.filter((a) => shouldNotifyUserForAppraisal(a, user));

    for (const a of pendingNotifiable) {
      if (!a.id) continue;
      const alreadyHasNotif = validNotifications.some((n) => n.appraisalId === a.id);

      const deletionEntry = deletedList.find((d) => d.appraisalId === a.id);
      const assignedAtMs = parseTimestampMs(a.appraiser_assigned_at || a.created_at);
      let wasDeletedAndNotReassigned = false;

      if (deletionEntry) {
        const deletedAtMs = parseTimestampMs(deletionEntry.deletedAt);
        const effectiveAssignedAtMs = assignedAtMs ?? Date.now();
        if (deletedAtMs !== null && deletedAtMs >= effectiveAssignedAtMs) {
          wasDeletedAndNotReassigned = true;
        }
      }

      if (!alreadyHasNotif && !wasDeletedAndNotReassigned) {
        const notif: StoredAppraisalNotification = {
          id: a.id,
          appraisalId: a.id,
          title: a.appraiser_id === user.id ? 'Tasación Asignada' : 'Nuevo Vehículo Sin Tasador Asignado',
          vehicle: `${a.brand_model}${a.plate ? ` (${a.plate})` : ''}`,
          createdAt: toIsoStringOrNow(a.created_at),
        };
        validNotifications.push(notif);
        newlyAddedEntries.push({ notification: notif, assignedAtMs });
        updated = true;
      }
    }
  }

  let toastNotification: WelcomeToastPayload | null = null;
  if (newlyAddedEntries.length > 0 && activeTab === 'appraisals') {
    const canShowForPage = !isPartialList || listPage === 1;
    if (canShowForPage) {
      if (isInitialSync || sessionStartedAtMs === undefined) {
        toastNotification = {
          count: newlyAddedEntries.length,
          latest: newlyAddedEntries[newlyAddedEntries.length - 1].notification,
        };
      } else {
        const trulyNew = newlyAddedEntries.filter(
          (entry) => entry.assignedAtMs !== null && entry.assignedAtMs >= sessionStartedAtMs
        );
        if (trulyNew.length > 0) {
          toastNotification = {
            count: trulyNew.length,
            latest: trulyNew[trulyNew.length - 1].notification,
          };
        }
      }
    }
  }

  return {
    validNotifications,
    updated,
    toastNotification,
  };
}
