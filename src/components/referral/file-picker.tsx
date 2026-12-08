"use client";

import { useEffect, useMemo, useRef } from "react";
import { secondaryButton } from "@/components/referral/ui";

export const ACCEPT = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";

interface Props {
  id: string;
  files: File[];
  onChange: (files: File[]) => void;
  maxFiles: number;
  disabled?: boolean;
}

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Pick evidence files and preview them before upload. Previews are local
 * object URLs (nothing leaves the browser until the form is sent); images
 * show a thumbnail, PDFs a label. The server still checks every file.
 */
export function FilePicker({ id, files, onChange, maxFiles, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const previews = useMemo(
    () => files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : null)),
    [files],
  );
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const full = files.length >= maxFiles;

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        id={id}
        type="file"
        multiple={maxFiles > 1}
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled || full}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          onChange([...files, ...picked].slice(0, maxFiles));
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-md border border-line p-2">
              {previews[i] ? (
                // eslint-disable-next-line @next/next/no-img-element -- local blob preview
                <img src={previews[i]!} alt="" className="h-14 w-14 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded bg-canvas text-xs font-semibold text-muted">
                  PDF
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium">{f.name}</p>
                <p className="text-xs text-muted">{sizeLabel(f.size)}</p>
              </div>
              <button
                type="button"
                className={secondaryButton}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                Hapus
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <button
          type="button"
          className={`${secondaryButton} w-full`}
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          {files.length === 0 ? "Pilih file" : "Tambah file"}
        </button>
      )}
    </div>
  );
}
