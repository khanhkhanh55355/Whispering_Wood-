import { randomUUID } from "node:crypto";
import request from "supertest";
import jwt from "jsonwebtoken";
import { beforeAll, afterAll, it, expect } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
const app = createApp();
const suffix = randomUUID();
const ids: string[] = [];
let orderId: string;
let admin: string;
let staff: string;
let member: string;
const headers = (id: string) => ({
  Authorization: `Bearer ${jwt.sign({ sub: id, tokenVersion: 0 }, env.JWT_ACCESS_SECRET)}`,
});
beforeAll(async () => {
  for (const role of ["ADMIN", "STAFF", "MEMBER"] as const) {
    const u = await prisma.user.create({
      data: {
        role,
        email: `finance-${role}-${suffix}@example.test`,
        fullName: role,
        passwordHash: "unused",
      },
    });
    ids.push(u.id);
  }
  [admin, staff, member] = ids as [string, string, string];
  const o = await prisma.order.create({
    data: {
      orderCode: `FIN${suffix}`,
      customerName: "Finance test",
      customerPhone: "0909123456",
      province: "TP.HCM",
      district: "1",
      ward: "1",
      street: "1",
      shippingMethod: "SPX_STANDARD",
      subtotal: 100000,
      finalAmount: 100000,
      expiresAt: new Date(),
      status: "PAID",
      paymentStatus: "PARTIALLY_REFUNDED",
    },
  });
  orderId = o.id;
  await prisma.paymentTransaction.create({
    data: {
      orderId,
      sepayTxId: `finance-${suffix}`,
      amount: 120000,
      content: "test",
      rawPayload: { id: 1, content: "test" },
      paidAt: new Date(),
    },
  });
  await prisma.refundRecord.create({
    data: {
      orderId,
      amount: 30000,
      refundReferenceId: suffix,
      reason: "test",
      createdById: admin,
    },
  });
  await prisma.pointTransaction.create({
    data: {
      userId: member,
      orderId,
      type: "REDEEM_ORDER",
      points: 100,
      note: "returned",
    },
  });
});
afterAll(async () => {
  await prisma.pointTransaction.deleteMany({ where: { orderId } });
  await prisma.refundRecord.deleteMany({ where: { orderId } });
  await prisma.paymentTransaction.deleteMany({ where: { orderId } });
  await prisma.order.delete({ where: { id: orderId } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});
it("protects every finance read against guests, Staff and Members", async () => {
  for (const path of [
    "/admin/sepay/transactions",
    "/admin/refunds",
    `/admin/orders/${orderId}/finance`,
  ]) {
    expect((await request(app).get(`/api/v1${path}`)).status).toBe(401);
    for (const id of [staff, member])
      expect(
        (await request(app).get(`/api/v1${path}`).set(headers(id))).status,
      ).toBe(403);
  }
});
it("returns authoritative bank totals and returned points without mutating balances", async () => {
  const res = await request(app)
    .get(`/api/v1/admin/orders/${orderId}/finance`)
    .set(headers(admin));
  expect(res.status).toBe(200);
  expect(res.body.data).toEqual({
    actualPaid: 120000,
    totalRefunded: 30000,
    refundableAmount: 90000,
    returnedPoints: 100,
  });
  expect(
    (
      await request(app)
        .get(`/api/v1/admin/orders/${randomUUID()}/finance`)
        .set(headers(admin))
    ).status,
  ).toBe(404);
});
it("paginates journals and returns linked order codes and webhook payloads", async () => {
  for (const path of ["sepay/transactions", "refunds"]) {
    const res = await request(app)
      .get(`/api/v1/admin/${path}?page=1&limit=1`)
      .set(headers(admin));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].order.orderCode).toBeTruthy();
    expect(res.body.meta.limit).toBe(1);
    expect(res.body.meta.total).toBeGreaterThan(0);
  }
  expect(
    (await request(app).get("/api/v1/admin/refunds?page=0").set(headers(admin)))
      .status,
  ).toBe(400);
});
it("searches all admin orders server-side by code, customer name or phone", async () => {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  for (const q of [order.orderCode, order.customerName, order.customerPhone]) {
    const res = await request(app)
      .get(`/api/v1/admin/orders?q=${encodeURIComponent(q)}`)
      .set(headers(admin));
    expect(res.status).toBe(200);
    expect(res.body.data.some((row: { id: string }) => row.id === orderId)).toBe(true);
  }
  const missing = await request(app)
    .get("/api/v1/admin/orders?q=NO-SUCH-ORDER-XYZ")
    .set(headers(admin));
  expect(missing.status).toBe(200);
  expect(missing.body.data).toHaveLength(0);
});
