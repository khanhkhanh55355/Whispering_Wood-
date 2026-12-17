import { inflateRawSync } from 'node:zlib';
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
    if (format === 'xlsx') validateXlsxArchive(buffer);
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
        return typeof value === 'string' && /^(?:\s*[=+@\-]|[\t\r\n])/.test(value)
          ? `'${value}`
          : value;
      }),
    );
  return Buffer.from(
    format === 'csv' ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer(),
  );
}

// Check central-directory metadata AND bounded inflation before ExcelJS/JSZip allocates entries.
export function validateXlsxArchive(buffer: Buffer) {
  const invalid = () =>
    new AppError(
      400,
      'EXCEL_INVALID_FILE',
      'ZIP không hợp lệ hoặc vượt giới hạn 50 MB, 100 entry, tỷ lệ 100:1.',
    );
  const cap = 50 * 1024 * 1024;
  try {
    let end = -1;
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
      if (
        buffer.readUInt32LE(i) === 0x06054b50 &&
        i + 22 + buffer.readUInt16LE(i + 20) === buffer.length
      ) {
        end = i;
        break;
      }
    }
    if (end < 0 || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) throw invalid();
    const count = buffer.readUInt16LE(end + 10);
    const size = buffer.readUInt32LE(end + 12);
    const start = buffer.readUInt32LE(end + 16);
    if (!count || count > 100 || buffer.readUInt16LE(end + 8) !== count || start + size !== end)
      throw invalid();
    let cursor = start,
      total = 0;
    const names = new Set<string>();
    const ranges: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      if (cursor + 46 > end || buffer.readUInt32LE(cursor) !== 0x02014b50) throw invalid();
      const flags = buffer.readUInt16LE(cursor + 8),
        method = buffer.readUInt16LE(cursor + 10);
      const compressed = buffer.readUInt32LE(cursor + 20),
        plain = buffer.readUInt32LE(cursor + 24);
      const nameLength = buffer.readUInt16LE(cursor + 28),
        extra = buffer.readUInt16LE(cursor + 30),
        comment = buffer.readUInt16LE(cursor + 32);
      const local = buffer.readUInt32LE(cursor + 42);
      total += plain;
      if (
        flags & 1 ||
        ![0, 8].includes(method) ||
        total > cap ||
        plain > compressed * 100 ||
        cursor + 46 + nameLength + extra + comment > end ||
        local + 30 > start ||
        buffer.readUInt32LE(local) !== 0x04034b50 ||
        buffer.readUInt16LE(local + 8) !== method
      )
        throw invalid();
      const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
      if (
        !name ||
        names.has(name) ||
        name.includes('..') ||
        name.includes('\\') ||
        name.startsWith('/')
      )
        throw invalid();
      names.add(name);
      const localNameLength = buffer.readUInt16LE(local + 26),
        localExtra = buffer.readUInt16LE(local + 28);
      if (buffer.subarray(local + 30, local + 30 + localNameLength).toString('utf8') !== name)
        throw invalid();
      const dataStart = local + 30 + localNameLength + localExtra,
        dataEnd = dataStart + compressed;
      if (dataEnd > start || ranges.some(([a, b]) => local < b && dataEnd > a)) throw invalid();
      ranges.push([local, dataEnd]);
      const data = buffer.subarray(dataStart, dataEnd);
      const inflated =
        method === 8 ? inflateRawSync(data, { maxOutputLength: Math.max(plain, 1) }) : data;
      if (inflated.length !== plain) throw invalid();
      cursor += 46 + nameLength + extra + comment;
    }
    if (cursor !== end) throw invalid();
  } catch {
    throw invalid();
  }
}
