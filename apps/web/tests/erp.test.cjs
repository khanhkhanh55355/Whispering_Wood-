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
