import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import * as email from '../src/integrations/resend.adapter';
it('keeps forgot-password responses indistinguishable when the mail provider fails', async () => {
  const user = await prisma.user.create({
    data: { email: `${randomUUID()}@example.com`, fullName: 'Reset security fixture' },
  });
  const send = vi.spyOn(email, 'sendEmail').mockRejectedValue(new Error('provider unavailable'));
  try {
    const app = createApp();
    const known = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: user.email });
    const unknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: `${randomUUID()}@example.com` });
    expect(known.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  } finally {
    send.mockRestore();
    await prisma.authToken.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
});
