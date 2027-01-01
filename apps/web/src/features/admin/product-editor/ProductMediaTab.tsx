"use client";
import { useState, type DragEvent } from "react";
import { GripVertical, Upload } from "lucide-react";
import { adminApi } from "@/lib/api/admin.api";
import { uploadSignedMedia } from "@/lib/api/client";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/admin/ErpUi";
import type * as C from "@/types/catalog.types";
import type { AdminMediaSignRequest } from "@/types/admin.types";
import type { ProductEditorContext } from "./useProductEditor";
import { toMediaInput } from "./productEditor.helpers";

const ACCEPTED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
]);

export function ProductMediaTab({
  copy,
  label,
  form,
  current,
  run,
  sortedMedia,
  updateMedia,
}: Pick<
  ProductEditorContext,
  "id" | "copy" | "label" | "form" | "current" | "variant" | "run" | "sortedMedia" | "updateMedia"
> & { current: C.Product }) {
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const uploadFiles = (rawFiles: File[]) => {
    const remaining = Math.max(0, 100 - sortedMedia.length);
    const files = rawFiles.filter((f) => ACCEPTED_MIME.has(f.type)).slice(0, remaining);
    if (!files.length) return;
    run(async () => {
      const nextMedia: C.MediaInput[] = [...toMediaInput(sortedMedia)];
      for (const file of files) {
        const signature = (
          await adminApi.signMedia({
            mimeType: file.type as AdminMediaSignRequest["mimeType"],
            sizeBytes: file.size,
            productId: current.id,
          })
        ).data;
        const url = await uploadSignedMedia(signature, file);
        nextMedia.push({
          mediaType: signature.resourceType === "video" ? "VIDEO" : "IMAGE",
          url,
          publicId: `${signature.params.folder}/${signature.params.public_id}`,
          role: nextMedia.length ? "GALLERY" : "COVER",
          sortOrder: nextMedia.length,
          variantId: null,
        });
      }
      await adminApi.media(current.id, nextMedia);
    });
  };

  const handleFileDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingFiles(false);
    if (form.busy || current.media.length >= 100) return;
    if (e.dataTransfer.files?.length) {
      uploadFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleCardDrop = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex || form.busy) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...sortedMedia];
    const [moved] = next.splice(dragIndex, 1);
    if (moved) {
      next.splice(targetIndex, 0, moved);
      updateMedia(next);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="erp-form">
      <div className="erp-alert-head">
        <div>
          <h3 className="text-xl">{copy("erp196")}</h3>
          <p className="ww-muted">
            {current.media.length}
            {copy("erp197")} {copy("erpMediaMultiHint")}
          </p>
        </div>
      </div>

      <div
        className="erp-dropzone"
        data-dragging={draggingFiles ? "true" : undefined}
        onDragOver={(e) => {
          if (dragIndex !== null) return;
          e.preventDefault();
          if (!form.busy && current.media.length < 100) setDraggingFiles(true);
        }}
        onDragLeave={() => setDraggingFiles(false)}
        onDrop={handleFileDrop}
      >
        <Upload size={18} aria-hidden="true" />
        <label className="erp-media-upload erp-dropzone-label">
          <span>{copy("erp198")}</span>
          <input
            type="file"
            multiple
            className="ww-input"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            disabled={form.busy || current.media.length >= 100}
            onChange={(e) => {
              uploadFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <small className="ww-muted">{copy("erpMediaDropHint")}</small>
      </div>

      {sortedMedia.length ? (
        <div className="erp-media-grid">
          {sortedMedia.map((m, index) => (
            <article
              className="erp-panel erp-media-card"
              key={m.id}
              draggable={!form.busy}
              data-dragging={dragIndex === index ? "true" : undefined}
              data-drag-over={dragOverIndex === index && dragIndex !== index ? "true" : undefined}
              onDragStart={(e) => {
                setDragIndex(index);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                if (dragOverIndex !== index) setDragOverIndex(index);
              }}
              onDrop={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                handleCardDrop(index);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
            >
              <div data-theme="dark" className="ww-media-frame erp-media-thumb">
                {m.mediaType === "VIDEO" ? (
                  <video src={m.url} controls muted playsInline preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.url} alt={`${current.titleVi} #${index + 1}`} />
                )}
              </div>
              <div className="erp-media-meta">
                <div className="erp-actions">
                  <span
                    className="erp-drag-handle"
                    title={copy("erpMediaDragHandle")}
                    aria-hidden="true"
                  >
                    <GripVertical size={14} />
                  </span>
                  <StatusBadge tone={m.role === "COVER" ? "gold" : "celestial"}>
                    {label(m.role)}
                  </StatusBadge>
                </div>
                <small className="ww-muted">
                  #{index + 1} · {label(m.mediaType)}
                </small>
              </div>
              <label>
                <small>{copy("erpMediaAssignVariant")}</small>
                <select
                  className="ww-input"
                  disabled={form.busy}
                  value={m.variantId ?? ""}
                  onChange={(e) => {
                    const variantId = e.target.value || null;
                    updateMedia(
                      sortedMedia.map((item) => (item.id === m.id ? { ...item, variantId } : item)),
                    );
                  }}
                >
                  <option value="">{copy("erpMediaVariantAll")}</option>
                  {current.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.sku} · {v.nameVi}
                    </option>
                  ))}
                </select>
              </label>
              <div className="erp-actions">
                {m.mediaType === "IMAGE" && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={form.busy || m.role === "COVER"}
                    onClick={() => {
                      updateMedia(
                        sortedMedia.map((item) => {
                          if (item.id === m.id) return { ...item, role: "COVER" as const };
                          if (item.role === "COVER") return { ...item, role: "GALLERY" as const };
                          return item;
                        }),
                      );
                    }}
                  >
                    {copy("erpMediaSetCover")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy || index === 0}
                  aria-label={copy("erpMediaMoveUp")}
                  onClick={() => {
                    const next = [...sortedMedia];
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    updateMedia(next);
                  }}
                >
                  ↑
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy || index === sortedMedia.length - 1}
                  aria-label={copy("erpMediaMoveDown")}
                  onClick={() => {
                    const next = [...sortedMedia];
                    [next[index], next[index + 1]] = [next[index + 1], next[index]];
                    updateMedia(next);
                  }}
                >
                  ↓
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={form.busy}
                  onClick={() => updateMedia(sortedMedia.filter((item) => item.id !== m.id))}
                >
                  {copy("erp200")}
                </Button>
                <a className="ww-text-link" href={m.url} target="_blank" rel="noreferrer">
                  {copy("erpMediaOpen")}
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="erp-panel ww-muted">{copy("erpMediaEmpty")}</p>
      )}
    </div>
  );
}
