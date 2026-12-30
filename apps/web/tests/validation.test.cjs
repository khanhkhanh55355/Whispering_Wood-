const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTs(relPath, customRequire) {
  const mod = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, relPath), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "module", "exports", code)(customRequire, mod, mod.exports);
  return mod.exports;
}

class FakeAppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const validation = loadTs("../src/lib/validation.ts", (specifier) => {
  if (specifier === "@/lib/api/client") return { AppError: FakeAppError };
  return require(specifier);
});

test("FE validation mirrors BE rules for phone, hotline, slug, voucher, URLs, calendar dates and HCM", () => {
  assert.equal(validation.isValidPhone("0909123456"), true);
  assert.equal(validation.isValidPhone("0123456789"), false);
  assert.equal(validation.isValidHotline("091 704 05 48"), true);
  assert.equal(validation.isValidHotline("1900 1234"), true);
  assert.equal(validation.isValidHotline("abc123"), false);

  assert.equal(validation.isValidSlug("return-policy"), true);
  assert.equal(validation.isValidSlug("Return Policy!"), false);
  assert.equal(validation.isValidVoucherCode("MOON_05"), true);
  assert.equal(validation.isValidVoucherCode("BAD CODE!"), false);

  assert.equal(validation.isValidHttpsUrl("https://example.com/guide.pdf"), true);
  assert.equal(validation.isValidHttpsUrl("http://example.com/guide.pdf"), false);
  assert.equal(validation.isValidCloudinaryUrl("https://res.cloudinary.com/demo/image/upload/a.webp"), true);
  assert.equal(validation.isValidCloudinaryUrl("https://example.com/a.webp"), false);
  assert.equal(validation.isValidLinkUrl("/san-pham"), true);
  assert.equal(validation.isValidLinkUrl("//evil.example"), false);

  assert.equal(validation.isValidIsoDate("2026-02-28"), true);
  assert.equal(validation.isValidIsoDate("2026-02-30"), false);
  assert.equal(validation.isValidMonthDay(2, 29), true);
  assert.equal(validation.isValidMonthDay(2, 31), false);
  assert.equal(validation.isHcmProvince("TP. Hồ Chí Minh"), true);
  assert.equal(validation.isHcmProvince("Hà Nội"), false);

  assert.throws(() => validation.requireTrimmed("   ", "Required"), (err) => err.code === "VALIDATION_ERROR");
  assert.equal(validation.requireTrimmed("  ok  ", "Required", 10), "ok");
});

test('voucher HTML pattern works with Unicode sets used by browsers', () => {
  const htmlPattern = new RegExp(`^(?:${validation.VOUCHER_CODE_PATTERN})$`, 'v');
  assert.equal(htmlPattern.test('MOON-05'), true);
  assert.equal(htmlPattern.test('MOON_05'), true);
  assert.equal(htmlPattern.test('BAD CODE!'), false);
});

test('toSlug generates valid lowercase ASCII slugs for Vietnamese and English titles', () => {
  assert.equal(validation.toSlug('Monsoon Tarot'), 'monsoon-tarot');
  assert.equal(validation.toSlug('Bộ Bài Ánh Trăng Đêm (Bản Đặc Biệt)'), 'bo-bai-anh-trang-dem-ban-dac-biet');
  assert.equal(validation.toSlug('Chính sách đổi trả & bảo hành 24h'), 'chinh-sach-doi-tra-bao-hanh-24h');
  assert.equal(validation.toSlug('  ---WOH Studio---  '), 'woh-studio');
  assert.equal(validation.toSlug('ĐƯỜNG DẪN ĐẶC BIỆT'), 'duong-dan-dac-biet');
  assert.equal(validation.toSlug('   ---   '), '');
  assert.equal(validation.toSlug('月光塔罗'), '');

  const longInput = `${'ab '.repeat(70)}end`;
  const longSlug = validation.toSlug(longInput);
  assert.ok(longSlug.length <= 200);
  assert.equal(validation.isValidSlug(longSlug), true);

  for (const sample of ['Monsoon Tarot', 'Bộ Bài Ánh Trăng Đêm', 'WOH Studio', 'Bản Tiêu Chuẩn 2026']) {
    assert.equal(validation.isValidSlug(validation.toSlug(sample)), true);
  }
});

test('toSku builds uppercase product+variant SKUs and avoids collisions', () => {
  assert.equal(validation.toSku('monsoon-tarot', 'Standard', 'Tiêu chuẩn'), 'MONSOON-TAROT-STANDARD');
  assert.equal(validation.toSku('monsoon-tarot', '', 'Tiêu chuẩn'), 'MONSOON-TAROT-TIEU-CHUAN');
  assert.equal(validation.toSku('monsoon-tarot', '', 'Bản Đặc Biệt 2026'), 'MONSOON-TAROT-BAN-DAC-BIET-2026');
  assert.equal(validation.toSku('monsoon-tarot', '', ''), '');
  assert.equal(
    validation.toSku('monsoon-tarot', 'Standard', 'Tiêu chuẩn', ['monsoon-tarot-standard']),
    'MONSOON-TAROT-STANDARD-2',
  );
  assert.equal(
    validation.toSku('monsoon-tarot', 'Standard', 'Tiêu chuẩn', [
      'MONSOON-TAROT-STANDARD',
      'MONSOON-TAROT-STANDARD-2',
    ]),
    'MONSOON-TAROT-STANDARD-3',
  );

  const longSku = validation.toSku('a'.repeat(200), 'b'.repeat(200), '', ['A'.repeat(200) + '-' + 'B'.repeat(54)]);
  assert.ok(longSku.length <= 255);
  assert.ok(longSku.endsWith('-2'));
});
