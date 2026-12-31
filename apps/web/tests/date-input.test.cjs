const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const mod = { exports: {} };
const source = ts.transpileModule(
  fs.readFileSync(path.join(root, 'src/lib/dateInput.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } },
).outputText;
new Function('require', 'module', 'exports', source)(
  (name) => require(path.resolve(root, 'src/lib', name)),
  mod,
  mod.exports,
);
const { formatTypedDateInput, parseDateValue } = mod.exports;

function simulateTyping(chars, mode = 'date') {
  let display = '';
  for (const ch of chars) {
    display = formatTypedDateInput(display + ch, display, mode);
  }
  return display;
}

test('auto-pads single-digit months 2..9 to 02..09 while keeping 10..12 natural', () => {
  // Typing 20 then 3 then 2004 yields 20/03/2004 (never 20/32/004).
  assert.equal(simulateTyping('2032004'), '20/03/2004');
  assert.equal(parseDateValue(simulateTyping('2032004')), '2004-03-20');

  for (let m = 2; m <= 9; m += 1) {
    const typed = simulateTyping(`20${m}2004`);
    assert.equal(typed, `20/0${m}/2004`);
  }

  // Months 10, 11, 12 stay 2-digit as typed.
  assert.equal(simulateTyping('20102004'), '20/10/2004');
  assert.equal(simulateTyping('20112004'), '20/11/2004');
  assert.equal(simulateTyping('20122004'), '20/12/2004');

  // Month 01 works with leading zero or explicit separator.
  assert.equal(simulateTyping('20012004'), '20/01/2004');
  assert.equal(simulateTyping('201/2004'), '20/01/2004');
});

test('auto-pads single-digit days 4..9 and supports explicit slash for 1..3', () => {
  assert.equal(simulateTyping('532004'), '05/03/2004');
  assert.equal(simulateTyping('991999'), '09/09/1999');
  assert.equal(simulateTyping('1/3/2004'), '01/03/2004');
  assert.equal(simulateTyping('3/12/2004'), '03/12/2004');
});

test('supports natural backspace from end and replacing month in place', () => {
  let display = '20/03/';
  display = formatTypedDateInput('20/03', display, 'date');
  assert.equal(display, '20/03');
  display = formatTypedDateInput('20/0', display, 'date');
  assert.equal(display, '20/0');
  display = formatTypedDateInput('20/', display, 'date');
  assert.equal(display, '20/');
  display = formatTypedDateInput('20/5', display, 'date');
  assert.equal(display, '20/05/');

  // Replacing selected "03" in "20/03/2004" with "5" yields "20/05/2004" instead of "20/52/004".
  assert.equal(formatTypedDateInput('20/5/2004', '20/03/2004', 'date'), '20/05/2004');
});

test('DatePickerInput portals popover to escape backdrop-filter containing blocks', () => {
  const pickerSrc = fs.readFileSync(path.join(root, 'src/components/ui/DatePickerInput.tsx'), 'utf8');
  assert.match(pickerSrc, /createPortal\(/);
  assert.match(pickerSrc, /closest\('dialog'\)\s*\?\?\s*document\.body/);
});
