"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2, LogIn, Users } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { ROLE_LABELS, SEED_ACCOUNTS } from "./demo-accounts";

/**
 * Lists every dummy seed account with a one-click login per row. Rendered only
 * when the server passed a demo password (DEMO_LOGIN=true).
 */
export function DemoAccountsDialog({
  password,
  pendingEmail,
  onLogin,
}: {
  password: string;
  /** Email currently signing in, or null. */
  pendingEmail: string | null;
  /** Signs in; resolves to true on success (the page then navigates away). */
  onLogin: (email: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const busy = pendingEmail !== null;

  async function login(email: string) {
    const ok = await onLogin(email);
    // On failure close the dialog so the form's error message is visible.
    if (!ok) setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="mt-2 inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-brand-700 underline-offset-4 hover:text-brand-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        <Users aria-hidden="true" className="size-3.5" />
        Lihat semua akun ({SEED_ACCOUNTS.length})
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setShowPassword(false);
        }}
        title="Akun demo (data dummy)"
        description="Semua akun hasil seed. Klik Masuk untuk login langsung sebagai akun tersebut."
        size="xl"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-dashed border-line-strong bg-canvas px-3 py-2 text-sm">
          <span className="text-muted">Password semua akun:</span>
          <code className="font-mono text-ink">{showPassword ? password : "••••••••"}</code>
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-brand-700 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="size-3.5" /> : <Eye aria-hidden="true" className="size-3.5" />}
            {showPassword ? "Sembunyikan" : "Tampilkan"}
          </button>
        </div>

        <div className="mt-4 overflow-x-auto rounded-md border border-line">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-canvas text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Kode</th>
                <th scope="col" className="px-3 py-2 font-semibold">Nama</th>
                <th scope="col" className="px-3 py-2 font-semibold">Email</th>
                <th scope="col" className="px-3 py-2 font-semibold">Jabatan</th>
                <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                <th scope="col" className="px-3 py-2 font-semibold">Peran</th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {SEED_ACCOUNTS.map((a) => {
                const pending = pendingEmail === a.email;
                return (
                  <tr key={a.email} className="align-middle">
                    <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-muted">{a.staffCode}</td>
                    <td className="px-3 py-2 font-medium whitespace-nowrap text-ink">{a.name}</td>
                    <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{a.email}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{a.position}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{a.organik ? "Organik" : "Non-organik"}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {a.roles.map((r) => (
                          <span
                            key={r}
                            className="rounded-full border border-line bg-canvas px-2 py-0.5 text-xs whitespace-nowrap text-ink"
                          >
                            {ROLE_LABELS[r]}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => login(a.email)}
                        disabled={busy}
                        aria-label={`Masuk sebagai ${a.name}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-brand-800 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {pending ? (
                          <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                        ) : (
                          <LogIn aria-hidden="true" className="size-3.5" />
                        )}
                        {pending ? "Memproses…" : "Masuk"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Dialog>
    </>
  );
}
