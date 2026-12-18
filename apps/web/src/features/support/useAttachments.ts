'use client';
import { useRef, useState } from 'react';
import type { MediaSignRequest } from '@/types/support.types';
import { AppError } from '@/lib/api/client';
import { supportApi, type TicketHeaderTokens } from '@/lib/api/support.api';
export function useAttachments() {
  const [files, setFiles] = useState<{ name: string; url: string }[]>([]); const [uploading, setUploading] = useState(false); const locked = useRef(false); const generation = useRef(0);
  async function upload(selected: FileList | null, request: Omit<MediaSignRequest, 'mimeType' | 'sizeBytes'>, token?: string | null, limit = 5, ticketTokens?: TicketHeaderTokens) {
    if (!selected?.length || locked.current) return;
    if (selected.length + files.length > Math.min(5, limit)) throw new AppError('ATTACHMENT_LIMIT_REACHED', 'Số tệp vượt giới hạn cho phép.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];
    if ([...selected].some(file => !allowed.includes(file.type) || file.size <= 0)) throw new AppError('INVALID_FILE', 'Chọn ảnh JPG, PNG, WebP hoặc video MP4, WebM hợp lệ.');
    if ([...selected].some(file => file.size > (file.type.startsWith('image/') ? 10 : 50) * 1024 * 1024)) throw new AppError('FILE_TOO_LARGE', 'Kích thước tệp vượt giới hạn cho phép.');
    locked.current = true; setUploading(true); const epoch = generation.current;
    try {
      for (const file of selected) {
        const signature = await supportApi.sign({ ...request, mimeType: file.type as MediaSignRequest['mimeType'], sizeBytes: file.size }, token, ticketTokens);
        const url = await supportApi.upload(signature.data, file);
        if (epoch !== generation.current) return;
        setFiles(previous => [...previous, { name: file.name, url }]);
      }
    } finally { locked.current = false; setUploading(false); }
  }
  return { files, uploading, upload, clear: () => { generation.current++; setFiles([]); }, remove: (url: string) => setFiles(previous => previous.filter(file => file.url !== url)) };
}
