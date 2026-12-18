import { describe, it, expect } from 'vitest';

describe('Deduplication Priority Sorting (compareForKeep)', () => {
  function getTimestampMillis(val: any): number {
    if (!val) return 0;
    if (typeof val === 'number') return val;
    if (val instanceof Date) return val.getTime();
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (val.seconds !== undefined) return val.seconds * 1000;
    if (val._seconds !== undefined) return val._seconds * 1000;
    const d = new Date(val);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  function compareForKeep(a: any, b: any): number {
    // 1. Prefer non-ALD over ALD (never delete manual appraisals in favor of feed imports)
    const aIsAld = a.data.car_type === 'ALD';
    const bIsAld = b.data.car_type === 'ALD';
    if (!aIsAld && bIsAld) return -1; // keep a
    if (aIsAld && !bIsAld) return 1;  // keep b

    // 2. Prefer active (not vendido) over vendido
    const aIsVendido = a.data.status === 'vendido';
    const bIsVendido = b.data.status === 'vendido';
    if (!aIsVendido && bIsVendido) return -1;
    if (aIsVendido && !bIsVendido) return 1;

    // 3. Prefer newer timestamp
    const timeA = getTimestampMillis(a.data.updated_at || a.data.created_at);
    const timeB = getTimestampMillis(b.data.updated_at || b.data.created_at);
    return timeB - timeA; // descending (newest first)
  }

  it('should prioritize manual TASACION over ALD import even if ALD is newer', () => {
    const manualDoc = {
      id: 'manual_1',
      data: {
        car_type: 'TASACION',
        status: 'tasado',
        created_at: new Date('2026-07-01T10:00:00Z')
      }
    };
    const aldDoc = {
      id: 'ald_1',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        created_at: new Date('2026-07-28T10:00:00Z')
      }
    };

    const items = [aldDoc, manualDoc];
    items.sort(compareForKeep);

    expect(items[0].id).toBe('manual_1');
    expect(items[1].id).toBe('ald_1');
  });

  it('should prioritize active ALD vehicle (tasado/disponible) over sold ALD vehicle (vendido)', () => {
    const soldDoc = {
      id: 'sold_old',
      data: {
        car_type: 'ALD',
        status: 'vendido',
        updated_at: { seconds: 1785224506 } // Older or any timestamp
      }
    };
    const activeDoc = {
      id: 'active_new',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        updated_at: { seconds: 1785226626 }
      }
    };

    const items = [soldDoc, activeDoc];
    items.sort(compareForKeep);

    expect(items[0].id).toBe('active_new');
    expect(items[1].id).toBe('sold_old');
  });

  it('should prioritize newest timestamp when both have same car_type and status', () => {
    const olderDoc = {
      id: 'older',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        created_at: new Date('2026-07-28T08:00:00Z')
      }
    };
    const newerDoc = {
      id: 'newer',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        created_at: new Date('2026-07-28T08:15:00Z')
      }
    };

    const items = [olderDoc, newerDoc];
    items.sort(compareForKeep);

    expect(items[0].id).toBe('newer');
    expect(items[1].id).toBe('older');
  });

  it('should handle Firestore Timestamp objects without returning NaN', () => {
    const timestampDoc = {
      id: 'ts_doc',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        updated_at: { _seconds: 1785226626, _nanoseconds: 0 }
      }
    };
    const dateDoc = {
      id: 'date_doc',
      data: {
        car_type: 'ALD',
        status: 'tasado',
        updated_at: new Date(1785224000000)
      }
    };

    const items = [dateDoc, timestampDoc];
    items.sort(compareForKeep);

    expect(items[0].id).toBe('ts_doc');
  });
});
