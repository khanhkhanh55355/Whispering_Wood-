"use client";
import { staffApi } from "@/lib/api/staff.api";
import type { SupportMessage } from "@/types/support.types";

export async function ticketMessages(id: string) {
  let before: string | undefined;
  const all: SupportMessage[] = [];
  for (;;) {
    const chunk = (await staffApi.messages(id, { limit: 100, before })).data;
    all.unshift(...chunk);
    if (chunk.length < 100) break;
    before = chunk[0].id;
  }
  return all;
}
