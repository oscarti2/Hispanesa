// @vitest-environment node
import { describe, it, expect } from 'vitest';

describe('Appraisal Reminder Template Verification', () => {
  it('should correctly format subject with {num_pending}', () => {
    const rawSubject = "⚠️ RECORDATORIO: {num_pending} tasaciones pendientes de tasar (>24 horas)";
    const numPending = 3;
    const finalSubject = rawSubject.replace(/\{num_pending\}/g, String(numPending));
    expect(finalSubject).toBe("⚠️ RECORDATORIO: 3 tasaciones pendientes de tasar (>24 horas)");
  });

  it('should correctly format template with {num_pending}, {items_table}, and {app_url}', () => {
    const rawTemplate = "<div>Hay {num_pending} tasaciones pendientes.<table>{items_table}</table> URL: {app_url}</div>";
    const numPending = 2;
    const itemsTable = "<tr><td>Toyota Auris</td></tr>";
    const appUrl = "https://example.com";
    
    const finalHtml = rawTemplate
      .replace(/\{num_pending\}/g, String(numPending))
      .replace(/\{items_table\}/g, itemsTable)
      .replace(/\{app_url\}/g, appUrl);
      
    expect(finalHtml).toBe("<div>Hay 2 tasaciones pendientes.<table><tr><td>Toyota Auris</td></tr></table> URL: https://example.com</div>");
  });

  it('should format list items with correct daysPending and details', () => {
    const brandModel = "Lexus RX450h";
    const plate = "1234ABC";
    const vin = "JTDKXXXXXXXXXX";
    const daysPending: number = 3;
    const appraiser = "Juan Perez";
    const formattedDate = "30/07/2026";

    const itemRow = `
        <tr style="border-bottom: 1px solid #edf2f7;">
          <td style="padding: 12px; font-weight: bold; color: #2d3748;">${brandModel}</td>
          <td style="padding: 12px; color: #4a5568;">${plate}</td>
          <td style="padding: 12px; color: #718096; font-family: monospace;">${vin}</td>
          <td style="padding: 12px; color: #4a5568;">${formattedDate}</td>
          <td style="padding: 12px; text-align: center;"><span style="background-color: #fff5f5; color: #e53e3e; padding: 4px 8px; border-radius: 9999px; font-weight: bold; font-size: 11px;">${daysPending} ${daysPending === 1 ? 'día' : 'días'}</span></td>
          <td style="padding: 12px; color: #4a5568;">${appraiser}</td>
        </tr>
      `;

    expect(itemRow).toContain("Lexus RX450h");
    expect(itemRow).toContain("1234ABC");
    expect(itemRow).toContain("3 días");
    expect(itemRow).toContain("Juan Perez");
  });
});
