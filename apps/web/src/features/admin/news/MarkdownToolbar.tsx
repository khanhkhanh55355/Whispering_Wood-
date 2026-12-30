'use client';
import { useRef, useState, type RefObject } from 'react';
import { Bold, Eye, Heading2, Heading3, ImagePlus, Italic, Link2, List, Pencil, Quote } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { MarkdownContent } from '@/components/store/MarkdownContent';
import { uploadScopedImage } from '../media/uploadScopedImage';

interface MarkdownToolbarProps {
  value: string;
  onChange: (next: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  disabled?: boolean;
  onError: (message: string) => void;
}

export function MarkdownEditorField({
  label,
  value,
  onChange,
  disabled,
  maxLength = 200000,
  onError,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  maxLength?: number;
  onError: (message: string) => void;
}) {
  const { t: copy } = useLocale();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);

  const insertAround = (prefix: string, suffix = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || placeholder;
    const next = `${value.slice(0, start)}${prefix}${selected}${suffix}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const handleImagePick = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadScopedImage(file, 'post', copy('imageFileOnly'));
      const alt = file.name.replace(/\.[^/.]+$/, '').replace(/[\[\]]/g, '').trim() || 'Whispering Woods';
      const snippet = `\n![${alt}](${url})\n`;
      const el = textareaRef.current;
      if (el) {
        const start = el.selectionStart ?? value.length;
        const end = el.selectionEnd ?? value.length;
        onChange(`${value.slice(0, start)}${snippet}${value.slice(end)}`);
      } else {
        onChange(`${value}${snippet}`);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : copy('fileUploadError'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="erp-md-editor">
      <div className="erp-md-head">
        <span className="erp-md-label">{label}</span>
        <div className="erp-md-mode">
          <button
            type="button"
            className={`erp-tab${!preview ? ' erp-selected' : ''}`}
            aria-pressed={!preview}
            onClick={() => setPreview(false)}
          >
            <Pencil size={13} aria-hidden="true" /> {copy('erpNewsEditToggle')}
          </button>
          <button
            type="button"
            className={`erp-tab${preview ? ' erp-selected' : ''}`}
            aria-pressed={preview}
            onClick={() => setPreview(true)}
          >
            <Eye size={13} aria-hidden="true" /> {copy('erpNewsPreviewToggle')}
          </button>
        </div>
      </div>

      {!preview && (
        <div className="erp-md-toolbar" role="toolbar" aria-label={label}>
          <button
            type="button"
            className="erp-md-tool"
            title="H2"
            disabled={disabled}
            onClick={() => insertAround('\n## ', '\n', 'Tiêu đề mục')}
          >
            <Heading2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="H3"
            disabled={disabled}
            onClick={() => insertAround('\n### ', '\n', 'Tiêu đề phụ')}
          >
            <Heading3 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="Bold"
            disabled={disabled}
            onClick={() => insertAround('**', '**', 'in đậm')}
          >
            <Bold size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="Italic"
            disabled={disabled}
            onClick={() => insertAround('*', '*', 'in nghiêng')}
          >
            <Italic size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="List"
            disabled={disabled}
            onClick={() => insertAround('\n- ', '\n', 'Nội dung mục')}
          >
            <List size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="Quote"
            disabled={disabled}
            onClick={() => insertAround('\n> ', '\n', 'Ghi chú quan trọng')}
          >
            <Quote size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool"
            title="Link"
            disabled={disabled}
            onClick={() => insertAround('[', '](/san-pham)', 'Xem bộ bài')}
          >
            <Link2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="erp-md-tool erp-md-tool--text"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={15} aria-hidden="true" />
            <span>{uploading ? copy('uploadingImage') : copy('erpNewsInsertImage')}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              void handleImagePick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {preview ? (
        <div className="erp-md-preview">
          {value.trim() ? (
            <MarkdownContent markdown={value} allowCloudinaryImages />
          ) : (
            <p className="ww-muted">—</p>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          className="ww-input erp-md-textarea"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          rows={12}
          disabled={disabled}
        />
      )}
    </div>
  );
}

export type { MarkdownToolbarProps };
