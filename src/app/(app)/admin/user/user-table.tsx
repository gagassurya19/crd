"use client";

import { useMemo, useState } from "react";
import { Pencil, Search, UserPlus, Users } from "lucide-react";
import { inputClass, primaryButton, secondaryButtonSm } from "@/components/referral/ui";
import { DataTable, Td, Th, trClass } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { CreateUserForm } from "./create-user-form";
import { EditUserForm, ResetPasswordForm, type EditableUser } from "./edit-user";

export interface UserRow extends EditableUser {
  staffCode: string;
  email: string;
  positionName: string;
  roles: string;
}

const EMPLOYMENT_LABEL = { ORGANIK: "Organik", NON_ORGANIK: "Non-organik" } as const;

type Panel = { kind: "create" } | { kind: "edit"; user: UserRow; tab: "data" | "password" } | null;

/** Staff list with client-side search; add/edit open in a side panel. */
export function UserTable({
  users,
  positions,
  selfId,
}: {
  users: UserRow[];
  positions: Array<{ code: string; name: string }>;
  selfId: string;
}) {
  const [q, setQ] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((u) =>
      [u.name, u.email, u.staffCode, u.positionName].some((v) => v.toLowerCase().includes(needle)),
    );
  }, [q, users]);

  const editing = panel?.kind === "edit" ? panel : null;

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 sm:w-80">
          <label htmlFor="cari-personel" className="text-xs font-medium text-muted">
            Cari personel
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 mt-0.5 size-4 -translate-y-1/2 text-subtle"
            />
            <input
              id="cari-personel"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nama, email, kode, atau jabatan"
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>
        <button type="button" className={primaryButton} onClick={() => setPanel({ kind: "create" })}>
          <UserPlus aria-hidden="true" className="size-4" />
          Tambah personel
        </button>
      </div>

      <p className="mt-4 mb-2 text-xs text-muted" aria-live="polite">
        {q ? `${shown.length} dari ${users.length} personel` : `${users.length} personel`}
      </p>

      {shown.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" className="size-5" />}
          title="Tidak ditemukan"
          description="Tidak ada personel yang cocok dengan pencarian ini."
          compact
        />
      ) : (
        <DataTable caption="Daftar personel" minWidth="min-w-[44rem]">
          <thead>
            <tr>
              <Th>Nama</Th>
              <Th>Kode</Th>
              <Th>Jabatan &amp; peran</Th>
              <Th>Kepegawaian</Th>
              <Th>
                <span className="sr-only">Aksi</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.id} className={`${trClass} ${u.active ? "" : "bg-canvas"}`}>
                <Td>
                  <p className={`font-medium ${u.active ? "text-ink" : "text-muted"}`}>
                    {u.name}
                    {u.id === selfId && <span className="ml-1.5 text-xs font-normal text-muted">(Anda)</span>}
                  </p>
                  <p className="text-xs break-all text-muted">{u.email}</p>
                </Td>
                <Td className="font-mono text-xs">{u.staffCode}</Td>
                <Td>
                  <p>{u.positionName}</p>
                  <p className="text-xs text-muted">{u.roles || "—"}</p>
                </Td>
                <Td>
                  <p>{EMPLOYMENT_LABEL[u.employmentStatus]}</p>
                  {!u.active && (
                    <span className="mt-0.5 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600 ring-1 ring-neutral-300 ring-inset">
                      Nonaktif
                    </span>
                  )}
                </Td>
                <Td align="right">
                  <button
                    type="button"
                    className={secondaryButtonSm}
                    onClick={() => setPanel({ kind: "edit", user: u, tab: "data" })}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                    Ubah<span className="sr-only"> {u.name}</span>
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}

      <Dialog open={panel?.kind === "create"} onClose={close} side="right" title="Tambah personel" description="Akun baru langsung bisa login dengan password awal.">
        <CreateUserForm positions={positions} onDone={close} />
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={close}
        side="right"
        title={editing?.user.name ?? ""}
        description={editing ? `${editing.user.positionName} · ${editing.user.staffCode}` : undefined}
      >
        {editing && (
          <>
            <div role="group" aria-label="Bagian" className="mb-4 flex border-b border-line">
              {(
                [
                  ["data", "Data personel"],
                  ["password", "Password"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={editing.tab === tab}
                  onClick={() => setPanel({ ...editing, tab })}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
                    editing.tab === tab
                      ? "border-brand-800 font-semibold text-brand-800"
                      : "border-transparent text-muted hover:text-brand-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {editing.tab === "data" ? (
              <EditUserForm user={editing.user} positions={positions} isSelf={editing.user.id === selfId} onDone={close} />
            ) : (
              <ResetPasswordForm user={editing.user} onDone={close} />
            )}
          </>
        )}
      </Dialog>
    </>
  );
}
