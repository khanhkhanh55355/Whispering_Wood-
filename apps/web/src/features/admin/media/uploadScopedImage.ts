"use client";
import { Moon, Sparkles, Star, Sun } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { AppError, uploadSignedMedia } from "@/lib/api/client";
import type { AdminMediaScope, AdminMediaSignRequest } from "@/types/admin.types";

export const ARCHWAY_ITEMS = [
  { code: "TAROT", Icon: Sun },
  { code: "ORACLE", Icon: Moon },
  { code: "LENORMAND", Icon: Star },
  { code: "OTHER", Icon: Sparkles },
] as const;

export const IMAGE_MIMES = new Set<AdminMediaSignRequest["mimeType"]>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function uploadScopedImage(
  file: File,
  scope: AdminMediaScope,
  invalidFileMessage: string,
) {
  if (!IMAGE_MIMES.has(file.type as AdminMediaSignRequest["mimeType"])) {
    throw new AppError("INVALID_FILE", invalidFileMessage);
  }
  const signature = (
    await adminApi.signMedia({
      mimeType: file.type as AdminMediaSignRequest["mimeType"],
      sizeBytes: file.size,
      scope,
    })
  ).data;
  return uploadSignedMedia(signature, file);
}
