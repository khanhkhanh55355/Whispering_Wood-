import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { env } from '../src/config/env';
import { emailHtml, emailText, sendEmail, resendEmailProvider } from '../src/integrations/resend.adapter';
import { spxShippingProvider, spxTrackingUrl } from '../src/integrations/shipping.adapter';
import { sepayGateway, sepayQrUrl } from '../src/integrations/sepay.adapter';
import type { EmailTemplate } from '../src/integrations/ports';

describe('integration boundaries', () => {
  afterEach(() => vi.restoreAllMocks());
  it('preserves all baseline email text, including optional fields', () => {
    const fixtures = JSON.parse(readFileSync('tests/fixtures/email-templates.json', 'utf8')) as {
      template: EmailTemplate;
      data: Record<string, string | number>;
      text: string;
    }[];
    const original = env.CORS_ORIGIN;
    env.CORS_ORIGIN = 'http://localhost:3000';
    try {
      for (const fixture of fixtures)
        expect(emailText(fixture.template, fixture.data)).toBe(fixture.text);
    } finally {
      env.CORS_ORIGIN = original;
    }
  });
  it('keeps compatibility exports delegated to replaceable default ports', async () => {
    const send = vi.spyOn(resendEmailProvider, 'send').mockResolvedValue();
    await sendEmail('AUTH_RESET', 'member@example.com', { link: 'reset' });
    expect(send).toHaveBeenCalledWith('AUTH_RESET', 'member@example.com', { link: 'reset' });
    const qr = vi.spyOn(sepayGateway, 'buildQrUrl').mockReturnValue('qr');
    expect(sepayQrUrl('WW-123', 100001)).toBe('qr');
    expect(qr).toHaveBeenCalledWith('WW-123', 100001);
    const shipping = vi.spyOn(spxShippingProvider, 'buildTrackingUrl').mockReturnValue('tracking');
    expect(spxTrackingUrl('SPX123')).toBe('tracking');
    expect(shipping).toHaveBeenCalledWith('SPX123');
  });
  it('renders branded Noctra Woods HTML emails safely with escaped content and validated links', () => {
    const html = emailHtml('AUTH_VERIFY', {
      fullName: 'Karma <script>alert(1)</script>',
      link: 'https://whisperingwoods.vn/dang-nhap?verifyToken=abc123',
    });
    expect(html).toContain('WHISPERING WOODS');
    expect(html).toContain('Xác thực tài khoản');
    expect(html).toContain('href="https://whisperingwoods.vn/dang-nhap?verifyToken=abc123"');
    expect(html).toContain('Karma &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');

    const unsafe = emailHtml('AUTH_VERIFY', { link: 'javascript:alert(1)' });
    expect(unsafe).not.toContain('javascript:alert(1)');
  });
});
