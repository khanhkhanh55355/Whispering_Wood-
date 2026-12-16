import { describe, expect, it } from 'vitest';
import { registerSchema, phoneSchema } from '../src/validators/auth.schema';
import { sessionSchema } from '../src/validators/support.schema';
import { shippingInfoSchema, etaSchema } from '../src/validators/staff.schema';
import { basketSchema } from '../src/validators/orders.schema';
import {
  accountPatchSchema,
  policySlugParams,
  policySchema,
  voucherCreateSchema,
  settingsSchema,
} from '../src/validators/admin.schema';

describe('Validation hardening across API schemas', () => {
  it('enforces realistic birthday bounds and trims VN phone numbers', () => {
    expect(phoneSchema.parse(' 0909123456 ')).toBe('0909123456');
    expect(
      registerSchema.safeParse({
        email: 'user@example.com',
        password: 'Password1',
        fullName: 'Minh Anh',
        birthday: '1899-12-31',
      }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        email: 'user@example.com',
        password: 'Password1',
        fullName: 'Minh Anh',
        birthday: '1998-05-20',
      }).success,
    ).toBe(true);
  });

  it('trims and lowercases live-chat guestContact email and caps admin account patch email at 254 chars', () => {
    const session = sessionSchema.parse({ guestContact: '  Guest@Example.COM  ' });
    expect(session.guestContact).toBe('guest@example.com');

    const longLocal = 'a'.repeat(245);
    expect(
      accountPatchSchema.safeParse({ email: `${longLocal}@example.com`, reason: 'Cập nhật email' })
        .success,
    ).toBe(false);
  });

  it('requires at least one shipping field change and non-past ETA dates for Staff', () => {
    expect(shippingInfoSchema.safeParse({ reason: 'Chỉ ghi lý do' }).success).toBe(false);
    expect(
      shippingInfoSchema.safeParse({ street: '12 Đường Rừng', reason: 'Đổi địa chỉ' }).success,
    ).toBe(true);

    expect(
      etaSchema.safeParse({
        expectedEtaDate: '2020-01-01',
        expectedEtaText: '01/01/2020',
        reason: 'Trễ hàng',
      }).success,
    ).toBe(false);
    expect(
      etaSchema.safeParse({
        expectedEtaDate: '2099-01-10',
        expectedEtaText: '10/01/2099',
        reason: 'Trễ hàng',
      }).success,
    ).toBe(true);
  });

  it('normalizes voucher codes, accepts ALL scope with empty/null targets, and rejects invalid formats', () => {
    const base = {
      code: '  moon_05  ',
      discountType: 'PERCENT' as const,
      discountValue: 5,
      maxDiscount: 50000,
      minOrderValue: 0,
      scope: 'ALL' as const,
      scopeTargetIds: [],
      startAt: '2026-12-01T00:00:00.000Z',
      endAt: '2027-01-01T00:00:00.000Z',
    };
    const parsed = voucherCreateSchema.parse(base);
    expect(parsed.code).toBe('MOON_05');
    expect(parsed.scopeTargetIds).toBeNull();

    expect(voucherCreateSchema.safeParse({ ...base, code: 'BAD CODE!' }).success).toBe(false);
    expect(
      voucherCreateSchema.safeParse({ ...base, scope: 'CATEGORY', scopeTargetIds: [] }).success,
    ).toBe(false);
    expect(
      basketSchema.safeParse({
        items: [{ variantId: '11111111-1111-4111-8111-111111111111', quantity: 1 }],
        voucherCode: 'BAD CODE!',
      }).success,
    ).toBe(false);
  });

  it('enforces policy slug regex, non-empty policy markdown, hotline format, and unique holiday dates', () => {
    expect(policySlugParams.safeParse({ slug: 'Return Policy!' }).success).toBe(false);
    expect(policySlugParams.safeParse({ slug: 'return-policy' }).success).toBe(true);

    expect(
      policySchema.safeParse({
        translations: [{ locale: 'vi', title: 'Chính sách', bodyMarkdown: '   ' }],
      }).success,
    ).toBe(false);
    expect(
      policySchema.safeParse({
        translations: [{ locale: 'vi', title: 'Chính sách', bodyMarkdown: 'Nội dung chuẩn' }],
      }).success,
    ).toBe(true);

    expect(settingsSchema.safeParse({ b2bHotline: 'not-a-phone' }).success).toBe(false);
    expect(settingsSchema.safeParse({ b2bHotline: '091 704 05 48' }).success).toBe(true);
    expect(settingsSchema.safeParse({ b2bHotline: '1900 1234' }).success).toBe(true);

    expect(settingsSchema.safeParse({ holidayDates: ['2027-01-01', '2027-01-01'] }).success).toBe(
      false,
    );
    expect(settingsSchema.safeParse({ holidayDates: ['2027-01-01', '2027-01-02'] }).success).toBe(
      true,
    );
  });
});
