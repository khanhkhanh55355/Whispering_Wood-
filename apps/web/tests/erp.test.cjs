const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const moduleUnderTest = { exports: {} };
const source = fs.readFileSync(
  require("node:path").join(
    __dirname,
    "../src/features/admin/refundPreview.ts",
  ),
  "utf8",
);
new Function(
  "module",
  "exports",
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
)(moduleUnderTest, moduleUnderTest.exports);
const { refundPointsPreview } = moduleUnderTest.exports;
test("refund preview excludes overpayment, rounds cumulatively and returns only the remaining points", () => {
  const finance = {
    actualPaid: 120000,
    totalRefunded: 10000,
    refundableAmount: 110000,
    returnedPoints: 0,
  };
  assert.equal(refundPointsPreview(100000, 5000, finance, 10000), 0);
  assert.equal(refundPointsPreview(100000, 5000, finance, 30000), 1000);
  assert.equal(
    refundPointsPreview(
      100000,
      5000,
      {
        ...finance,
        totalRefunded: 40000,
        refundableAmount: 80000,
        returnedPoints: 1000,
      },
      80000,
    ),
    4000,
  );
  assert.equal(refundPointsPreview(100000, 5000, finance, 120000), null);
  assert.equal(refundPointsPreview(100000, 5000, finance, 1.5), null);
  assert.equal(refundPointsPreview(0, 5000, finance, 1), null);
  assert.equal(
    refundPointsPreview(2147483647, 107374182, { actualPaid: 2147483647, totalRefunded: 0, refundableAmount: 2147483647, returnedPoints: 0 }, 2147483646),
    107374181,
  );
});

test('CSV cells quote separators and neutralize spreadsheet formulas', () => {
  const text = fs.readFileSync(require('node:path').join(__dirname, '../src/features/admin/FinancialJournal.tsx'), 'utf8');
  const csvModule = { exports: {} };
  const helper = text.slice(text.indexOf('export function csvCell'), text.indexOf('export function FinancialJournal'));
  new Function('module', 'exports', ts.transpileModule(helper, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(csvModule, csvModule.exports);
  const { csvCell } = csvModule.exports;
  assert.equal(csvCell('one,two'), '"one,two"');
  assert.equal(csvCell('one"two\nthree'), '"one""two\nthree"');
  for (const formula of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '  =1']) assert.equal(csvCell(formula), '"\'' + formula + '"');
  assert.equal(csvCell(100000), '"100000"');
  assert.equal(csvCell(null), '""');
});

test('getPublishReadiness mirrors backend 3-100 media and active variant rules', () => {
  const helperSrc = fs.readFileSync(
    require('node:path').join(__dirname, '../src/features/admin/product-editor/productEditor.helpers.ts'),
    'utf8',
  );
  const helperMod = { exports: {} };
  new Function(
    'module',
    'exports',
    ts.transpileModule(helperSrc, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  )(helperMod, helperMod.exports);
  const { getPublishReadiness } = helperMod.exports;

  assert.deepEqual(getPublishReadiness(undefined), {
    activeVariants: 0,
    mediaCount: 0,
    hasVariant: false,
    hasMedia: false,
    ready: false,
  });
  assert.equal(
    getPublishReadiness({ variants: [{ isActive: false }], media: [{}, {}, {}] }).ready,
    false,
  );
  assert.equal(
    getPublishReadiness({ variants: [{ isActive: true }], media: [{}, {}] }).ready,
    false,
  );
  assert.deepEqual(
    getPublishReadiness({ variants: [{ isActive: true }, { isActive: false }], media: [{}, {}, {}] }),
    {
      activeVariants: 1,
      mediaCount: 3,
      hasVariant: true,
      hasMedia: true,
      ready: true,
    },
  );
  assert.equal(
    getPublishReadiness({ variants: [{ isActive: true }], media: Array.from({ length: 101 }, () => ({})) }).ready,
    false,
  );
});
