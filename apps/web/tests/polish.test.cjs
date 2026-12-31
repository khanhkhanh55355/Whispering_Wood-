const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const moduleUnderTest = { exports: {} };
const source = ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/i18n.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } }).outputText;
new Function('require', 'module', 'exports', source)(name => require(path.resolve(root, 'src/lib', name)), moduleUnderTest, moduleUnderTest.exports);
const { getDictionary, translate, valueLabel, errorText } = moduleUnderTest.exports;
test('all four dictionaries hide internal terminology and preserve known status labels', () => {
  for (const locale of ['vi', 'en', 'zh', 'ko']) {
    const ui = getDictionary(locale).ui;
    for (const value of Object.values(ui)) assert.doesNotMatch(value, /\b(?:byte|backend|dry-run|commit|InventoryLog|AuditLog|Webhook|Endpoint|Idempotent|Read-only|API)\b|\b(?:OQ|BR|TC)-\d+|\?\?/i);
    assert.equal(valueLabel(locale, 'en'), 'English');
    assert.equal(valueLabel(locale, 'Shop trả điểm theo yêu cầu của bạn.', 'pointChange'), 'Shop trả điểm theo yêu cầu của bạn.');
    assert.equal(valueLabel(locale, 'UNKNOWN_POINT_NOTE', 'pointChange'), translate(locale, 'pointChange'));
    assert.equal(valueLabel(locale, 'PAID'), translate(locale, 'PAID'));
    assert.equal(valueLabel(locale, 'STANDARD'), translate(locale, 'STANDARD'));
    assert.notEqual(valueLabel(locale, 'STANDARD'), translate(locale, 'status'));
    assert.equal(valueLabel(locale, 'NEW_INTERNAL_STATUS'), translate(locale, 'status'));
    assert.equal(errorText(locale, { code: 'NETWORK_ERROR', message: 'raw transport detail' }), translate(locale, 'networkError'));
    assert.equal(errorText(locale, { code: 'EMAIL_ALREADY_EXISTS', message: 'Email đã được sử dụng.' }), translate(locale, 'emailAlreadyExists'));
    assert.equal(errorText(locale, { code: 'EMAIL_DELIVERY_FAILED', message: 'Không gửi được email.' }), translate(locale, 'emailDeliveryFailed'));
    assert.equal(errorText(locale, { code: 'VALIDATION_ERROR', message: '72 bytes', details: [{ field: 'password', issue: 'raw schema detail' }] }), translate(locale, 'invalidFields'));
    assert.equal(errorText(locale, { code: 'UNKNOWN_CODE', message: 'Endpoint failed' }), translate(locale, 'genericError'));
  }
  const turnstileSrc = fs.readFileSync(path.join(root, 'src/components/ui/TurnstilePrompt.tsx'), 'utf8');
  assert.doesNotMatch(turnstileSrc, /slowReveal/);
  assert.doesNotMatch(turnstileSrc, /aria-hidden=/);
});
