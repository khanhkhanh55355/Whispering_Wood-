import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { AppError } from './errors';

export interface SpreadsheetRow {
  row: number;
  values: Record<string, unknown>;
}
export async function parseSpreadsheet(
  buffer: Buffer,
  format: 'xlsx' | 'csv',
): Promise<SpreadsheetRow[]> {
  if (!buffer.length || buffer.length > 5 * 1024 * 1024)
    throw new AppError(400, 'EXCEL_INVALID_FILE', 'File rỗng hoặc lớn hơn 5 MB.');
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet =
      format === 'csv'
        ? await workbook.csv.read(Readable.from(buffer), { map: (value: string) => value })
        : (await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer)).worksheets[0];
    if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 5001 || sheet.columnCount > 30)
      throw new Error('Invalid dimensions');
    const headers: string[] = [];
    sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, column) => {
      headers[column - 1] = String(cell.value ?? '')
        .replace(/^\uFEFF/, '')
        .trim();
    });
    if (
      headers.some((h) => !h) ||
      new Set(headers).size !== headers.length ||
      !headers.includes('sku')
    )
      throw new Error('Invalid headers');
    const rows: SpreadsheetRow[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const values: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        const value = row.getCell(index + 1).value;
        values[header] = typeof value === 'string' ? value.trim() : value;
      });
      if (Object.values(values).some((v) => v !== null && v !== ''))
        rows.push({ row: rowNumber, values });
    });
    return rows;
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(
      400,
      'EXCEL_INVALID_FILE',
      'Không đọc được bảng tính; cần header sku và tối đa 5.000 dòng dữ liệu.',
    );
  }
}
export async function buildSpreadsheet(
  headers: readonly string[],
  rows: Record<string, string | number | boolean | null>[],
  format: 'xlsx' | 'csv',
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Inventory');
  sheet.addRow([...headers]);
  for (const row of rows)
    sheet.addRow(
      headers.map((header) => {
        const value = row[header] ?? '';
        // CSV readers may execute text beginning with formula operators.
        return format === 'csv' && typeof value === 'string' && /^[=+@\-\t\r\n]/.test(value)
          ? `'${value}`
          : value;
      }),
    );
  return Buffer.from(
    format === 'csv' ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer(),
  );
}
