import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { it, expect } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { env } from '../src/config/env';
import { adminRouter } from '../src/routes/admin.routes';
import { staffRouter } from '../src/routes/staff.routes';
interface Route {
  path: string;
  methods: Record<string, boolean>;
}
const inventory = (router: unknown, prefix: string) =>
  (router as { stack: { route?: Route }[] }).stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods).map((method) => ({
          method,
          path: prefix + layer.route!.path,
        }))
      : [],
  );
it('denies anonymous and every wrong role on every registered admin/staff endpoint before validation', async () => {
  const users = await Promise.all(
    (['MEMBER', 'STAFF', 'ADMIN'] as const).map((role) =>
      prisma.user.create({
        data: { email: `${randomUUID()}@example.com`, fullName: 'RBAC security fixture', role },
      }),
    ),
  );
  const app = createApp();
  const endpoints = [
    ...inventory(adminRouter, '/api/v1/admin'),
    ...inventory(staffRouter, '/api/v1/staff'),
  ];
  expect(endpoints.length).toBeGreaterThan(80);
  try {
    for (const endpoint of endpoints) {
      const path = endpoint.path.replace(/:[A-Za-z]+/g, '11111111-1111-4111-8111-111111111111');
      const method = endpoint.method as 'get' | 'post' | 'patch' | 'put' | 'delete';
      expect((await request(app)[method](path)).status, `${method} ${path} anonymous`).toBe(401);
      for (const user of users.filter(
        (u) => u.role !== (path.startsWith('/api/v1/admin') ? 'ADMIN' : 'STAFF'),
      )) {
        const token = jwt.sign({ sub: user.id, tokenVersion: 0 }, env.JWT_ACCESS_SECRET);
        expect(
          (await request(app)[method](path).set('Authorization', `Bearer ${token}`).send({}))
            .status,
          `${method} ${path} ${user.role}`,
        ).toBe(403);
      }
    }
    if (process.env.WRITE_ENDPOINT_INVENTORY === '1') {
      mkdirSync('../../docs/verification/step-4a', { recursive: true });
      writeFileSync(
        '../../docs/verification/step-4a/privileged-endpoints.json',
        JSON.stringify({ endpoints, assertions: endpoints.length * 3 }, null, 2),
      );
    }
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  }
}, 120000);
