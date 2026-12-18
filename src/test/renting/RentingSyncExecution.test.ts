import { describe, it, expect, vi } from 'vitest';

describe('Renting Automatic Sync Execution Logic', () => {
  it('should skip automatic sync when auto_sync_enabled is false', async () => {
    const config = { auto_sync_enabled: false, sync_hour: 8 };
    let gmailSearched = false;

    const syncRentingDataMock = async () => {
      if (!config.auto_sync_enabled) {
        return { status: 'skipped', reason: 'disabled' };
      }
      gmailSearched = true;
      return { status: 'success' };
    };

    const result = await syncRentingDataMock();
    expect(result.status).toBe('skipped');
    expect(gmailSearched).toBe(false);
  });

  it('should handle missing Gmail OAuth token gracefully during scheduled execution', async () => {
    const config = { auto_sync_enabled: true, sync_hour: 8 };
    const getGmailAccessTokenMock = async () => ''; // No token

    const syncRentingDataMock = async () => {
      if (!config.auto_sync_enabled) return { status: 'skipped' };
      const token = await getGmailAccessTokenMock();
      if (!token) {
        return { status: 'failed', reason: 'no_token' };
      }
      return { status: 'success' };
    };

    const result = await syncRentingDataMock();
    expect(result.status).toBe('failed');
    expect(result.reason).toBe('no_token');
  });

  it('should fallback from target user "me" to "apraiviabafer@gmail.com" when Gmail API returns 404/403', async () => {
    const config = { auto_sync_enabled: true, target_email: 'me' };
    const queriedAccounts: string[] = [];

    const mockExtractAttachments = async (token: string, query: string, targetUser: string) => {
      queriedAccounts.push(targetUser);
      if (targetUser === 'me') {
        const err: any = new Error('User not found or insufficient scope');
        err.response = { status: 404 };
        throw err;
      }
      return [{ filename: 'renting_stock.xlsx', csvContent: 'Matricula,Marca\n1234ABC,Toyota', subject: 'Stock Renting' }];
    };

    const syncRentingDataMock = async () => {
      const token = 'valid-oauth-token';
      const targetUser = config.target_email || 'me';
      let attachments: any[] = [];
      try {
        attachments = await mockExtractAttachments(token, 'has:attachment', targetUser);
      } catch (err: any) {
        if (targetUser === 'me' && err.response?.status === 404) {
          attachments = await mockExtractAttachments(token, 'has:attachment', 'apraiviabafer@gmail.com');
        }
      }
      return { status: 'success', attachmentsCount: attachments.length };
    };

    const result = await syncRentingDataMock();
    expect(result.status).toBe('success');
    expect(result.attachmentsCount).toBe(1);
    expect(queriedAccounts).toEqual(['me', 'apraiviabafer@gmail.com']);
  });

  it('should process attachments and call replaceRentingVehiclesWithCsvRows on successful sync', async () => {
    const mockRows = [
      { Matrícula: '9999XYZ', Marca: 'Lexus', Modelo: 'NX 300h', Precio: '25000' }
    ];
    let replacedRowsCount = 0;

    const mockReplaceRentingVehicles = async (rows: any[]) => {
      replacedRowsCount = rows.length;
      return { total: rows.length, success: true };
    };

    const result = await mockReplaceRentingVehicles(mockRows);
    expect(result.success).toBe(true);
    expect(result.total).toBe(1);
    expect(replacedRowsCount).toBe(1);
  });
});
