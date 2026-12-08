import request from 'supertest';
import { describe, it, expect, afterAll } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();

describe('Health endpoint', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns ok and connected db status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.db).toBe('connected');
  });
});
