const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadTs(relPath) {
  const full = path.resolve(__dirname, '..', relPath);
  const source = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    fileName: full,
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(require, mod, mod.exports);
  return mod.exports;
}

const dateInput = loadTs('src/lib/dateInput.ts');

test('parseDateValue parses DD/MM/YYYY, DDMMYYYY, ISO and rejects impossible calendar dates', () => {
  assert.equal(dateInput.parseDateValue('15/03/2004'), '2004-03-15');
  assert.equal(dateInput.parseDateValue('5/3/2004'), '2004-03-05');
  assert.equal(dateInput.parseDateValue('15-03-2004'), '2004-03-15');
  assert.equal(dateInput.parseDateValue('15032004'), '2004-03-15');
  assert.equal(dateInput.parseDateValue('2004-03-15'), '2004-03-15');
  assert.equal(dateInput.parseDateValue('29/02/2024'), '2024-02-29');
  assert.equal(dateInput.parseDateValue('29/02/2025'), null);
  assert.equal(dateInput.parseDateValue('31/04/2026'), null);
  assert.equal(dateInput.parseDateValue('32/01/2026'), null);
  assert.equal(dateInput.parseDateValue(''), null);
});

test('parseDateTimeValue parses DD/MM/YYYY HH:mm, 12 digits, and ISO datetime cleanly', () => {
  assert.equal(dateInput.parseDateTimeValue('31/12/2026 23:59'), '2026-12-31T23:59');
  assert.equal(dateInput.parseDateTimeValue('311220260930'), '2026-12-31T09:30');
  assert.equal(dateInput.parseDateTimeValue('2026-12-31T09:30'), '2026-12-31T09:30');
  assert.equal(dateInput.parseDateTimeValue('2026-12-31T09:30:45'), '2026-12-31T09:30');
  assert.equal(dateInput.parseDateTimeValue('31/12/2026 24:00'), null);
  assert.equal(dateInput.parseDateTimeValue('31/12/2026 12:60'), null);
});

test('formatTypedDateInput auto-inserts separators, converts pasted ISO, and respects backspace', () => {
  assert.equal(dateInput.formatTypedDateInput('15', '1', 'date'), '15/');
  assert.equal(dateInput.formatTypedDateInput('15/03', '15/0', 'date'), '15/03/');
  assert.equal(dateInput.formatTypedDateInput('15032004', '', 'date'), '15/03/2004');
  assert.equal(dateInput.formatTypedDateInput('2004-03-15', '', 'date'), '15/03/2004');
  // Backspacing past slash keeps digits without re-appending trailing slash.
  assert.equal(dateInput.formatTypedDateInput('15', '15/', 'date'), '15');
  assert.equal(dateInput.formatTypedDateInput('150320261430', '', 'datetime-local'), '15/03/2026 14:30');
  assert.equal(dateInput.formatTypedDateInput('2026-03-15T14:30', '', 'datetime-local'), '15/03/2026 14:30');
});

test('formatIsoForDisplay and bounds checking work for both date and datetime-local', () => {
  assert.equal(dateInput.formatIsoForDisplay('2004-03-15', 'date'), '15/03/2004');
  assert.equal(dateInput.formatIsoForDisplay('2026-12-31T08:05', 'datetime-local'), '31/12/2026 08:05');
  assert.equal(dateInput.isIsoDateInBounds('2004-03-15', '1900-01-01', '2026-12-31'), true);
  assert.equal(dateInput.isIsoDateInBounds('1899-12-31', '1900-01-01', '2026-12-31'), false);
  assert.equal(dateInput.isIsoDateInBounds('2027-01-01', '1900-01-01', '2026-12-31'), false);
  assert.equal(dateInput.isIsoValueInBounds('2026-12-31T08:00', 'datetime-local', '2026-12-31T09:00'), false);
  assert.equal(dateInput.isIsoValueInBounds('2026-12-31T09:00', 'datetime-local', '2026-12-31T09:00'), true);
});

test('buildCalendarMonth builds 42 Monday-first cells and buildYearOptions respects bounds descending', () => {
  // December 2026 starts on Tuesday (2026-12-01), so cell[0] is Monday 2026-11-30.
  const cells = dateInput.buildCalendarMonth(2026, 12, '2026-12-31');
  assert.equal(cells.length, 42);
  assert.equal(cells[0].iso, '2026-11-30');
  assert.equal(cells[0].inMonth, false);
  assert.equal(cells[1].iso, '2026-12-01');
  assert.equal(cells[1].inMonth, true);
  const todayCell = cells.find((c) => c.iso === '2026-12-31');
  assert.equal(todayCell?.isToday, true);

  const years = dateInput.buildYearOptions('1900-01-01', '2026-12-31', 2026);
  assert.equal(years[0], 2026);
  assert.equal(years.at(-1), 1900);
  assert.equal(years.length, 127);

  for (const locale of ['vi', 'en', 'zh', 'ko']) {
    assert.equal(dateInput.weekdayShortLabels(locale).length, 7);
    assert.equal(dateInput.monthShortLabels(locale).length, 12);
  }
});
