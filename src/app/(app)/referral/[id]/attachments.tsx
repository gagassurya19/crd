"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteAttachmentAction, uploadAttachmentAction } from "@/server/actions/attachment";
import { dangerButton, primaryButton, secondaryButton, secondaryButtonSm } from "@/components/referral/ui";
import { FilePicker } from "@/components/referral/file-picker";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

export interface AttachmentView {
  id: string;
  originalName: string;
  mimeType: string;
  sizeLabel: string;
  meta: string;
}

interface Props {
  referralId: string;
  items: AttachmentView[];
  canEdit: boolean;
  maxFiles: number;
  maxMb: number;
}

/**
 * Evidence list with inline preview and download links. The processor can
 * add or remove files while Diproses or Revisi (and the lead recorder while
 * Lead); the server re-checks every request.
 */
export function Attachments({ referralId, items, canEdit, maxFiles, maxMb }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<File[]>([]);
  const [preview, setPreview] = useState<AttachmentView | null>(null);
  const [toDelete, setToDelete] = useState<AttachmentView | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = items.length >= maxFiles;

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected.length === 0) {
      setError("Pilih file terlebih dahulu");
      return;
    }
    if (selected.some((f) => f.size > maxMb * 1024 * 1024)) {
      setError(`Ukuran file maksimal ${maxMb} MB`);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const failed: File[] = [];
      let message: string | null = null;
      for (const file of selected) {
        const form = new FormData();
        form.set("referralId", referralId);
        form.set("file", file);
        const res = await uploadAttachmentAction(form);
        if (!res.ok) {
          failed.push(file);
          message = res.message;
        }
      }
      // Keep only the files that failed, so the user can fix or retry them.
      const uploaded = selected.length - failed.length;
      setSelected(failed);
      if (message) setError(message);
      if (uploaded > 0) toast.success(`${uploaded} lampiran diunggah`);
      router.refresh();
    } catch {
      setError("Unggah gagal. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  async function onDelete(id: string) {
    setToDelete(null);
    setPending(true);
    setError(null);
    try {
      const res = await deleteAttachmentAction(id);
      if (!res.ok) setError(res.message);
      else {
        if (preview?.id === id) setPreview(null);
        toast.success("Lampiran dihapus");
        router.refresh();
      }
    } catch {
      setError("Hapus gagal. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="text-sm">
      {items.length === 0 ? (
        <p className="text-muted">Belum ada lampiran.</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{a.originalName}</p>
                <p className="text-xs text-muted">
                  {a.sizeLabel} · {a.meta}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button type="button" className={secondaryButtonSm} onClick={() => setPreview(a)}>
                  Pratinjau
                </button>
                <a href={`/api/attachments/${a.id}`} className={secondaryButtonSm}>
                  Unduh
                </a>
                {canEdit && (
                  <button
                    type="button"
                    className={secondaryButtonSm}
                    disabled={pending}
                    onClick={() => setToDelete(a)}
                  >
                    Hapus
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={<span className="break-all">{preview?.originalName}</span>}
        description={preview ? `${preview.sizeLabel} · ${preview.meta}` : undefined}
        size="xl"
        footer={
          preview && (
            <div className="flex justify-end">
              <a href={`/api/attachments/${preview.id}`} className={secondaryButton}>
                Unduh
              </a>
            </div>
          )
        }
      >
        {preview &&
          (preview.mimeType === "application/pdf" ? (
            <iframe
              title={preview.originalName}
              src={`/api/attachments/${preview.id}?inline=1`}
              className="h-[65vh] w-full rounded border border-line bg-white"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/attachments/${preview.id}?inline=1`}
              alt={preview.originalName}
              className="mx-auto max-h-[65vh] w-auto rounded object-contain"
            />
          ))}
      </Dialog>

      <Dialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Hapus lampiran?"
        description={toDelete ? <span className="break-all">{toDelete.originalName}</span> : undefined}
      >
        <p className="text-sm text-ink">Lampiran yang dihapus tidak bisa dikembalikan. Penghapusan tercatat di audit log.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={dangerButton} onClick={() => toDelete && onDelete(toDelete.id)}>
            Ya, hapus
          </button>
          <button type="button" className={secondaryButton} onClick={() => setToDelete(null)}>
            Batal
          </button>
        </div>
      </Dialog>

      {canEdit && !full && (
        <form onSubmit={onUpload} className="mt-3 space-y-2">
          <FilePicker
            id="attachment-files"
            files={selected}
            onChange={setSelected}
            maxFiles={maxFiles - items.length}
            disabled={pending}
          />
          {selected.length > 0 && (
            <button type="submit" className={`${primaryButton} w-full`} disabled={pending}>
              {pending ? "Mengunggah…" : `Unggah ${selected.length} file`}
            </button>
          )}
        </form>
      )}
      {canEdit && (
        <p className="mt-1 text-xs text-muted">
          JPG, PNG, atau PDF; maksimal {maxMb} MB per file, {maxFiles} file per referral.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}
