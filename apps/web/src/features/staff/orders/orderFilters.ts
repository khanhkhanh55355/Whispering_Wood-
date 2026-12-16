"use client";
import type { OrderStatus } from "@/types/orders.types";

export const statuses: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PENDING_RECONCILE",
  "PAID",
  "CONFIRMED",
  "WAITING_RESTOCK",
  "PACKING",
  "SHIPPING",
  "COMPLETED",
  "CANCELLED_EXPIRED",
  "CANCELLED_BY_USER",
  "CANCELLED_BY_ADMIN",
  "REFUNDED",
];
