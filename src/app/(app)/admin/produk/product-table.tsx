"use client";

import { useMemo, useState } from "react";
import { Package, PackagePlus, Pencil, Search } from "lucide-react";
import { inputClass, primaryButton, secondaryButtonSm } from "@/components/referral/ui";
import { DataTable, Td, Th, trClass } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductForm, type EditableProduct } from "./product-form";

type Panel = { kind: "create" } | { kind: "edit"; product: EditableProduct } | null;

/** Product list with client-side search; add/edit open in a side panel. */
export function ProductTable({
  products,
  defaultRetentionMonths,
}: {
  products: EditableProduct[];
  defaultRetentionMonths: number;
}) {
  const [q, setQ] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return products;
    return products.filter((p) => [p.name, p.category].some((v) => v.toLowerCase().includes(needle)));
  }, [q, products]);

  const editing = panel?.kind === "edit" ? panel.product : null;

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 sm:w-80">
          <label htmlFor="cari-produk" className="text-xs font-medium text-muted">
            Cari produk
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 mt-0.5 size-4 -translate-y-1/2 text-subtle"
            />
            <input
              id="cari-produk"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nama atau kategori"
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>
        <button type="button" className={primaryButton} onClick={() => setPanel({ kind: "create" })}>
          <PackagePlus aria-hidden="true" className="size-4" />
          Tambah produk
        </button>
      </div>

      <p className="mt-4 mb-2 text-xs text-muted" aria-live="polite">
        {q ? `${shown.length} dari ${products.length} produk` : `${products.length} produk`}
      </p>

      {shown.length === 0 ? (
        <EmptyState
          icon={<Package aria-hidden="true" className="size-5" />}
          title="Tidak ditemukan"
          description="Tidak ada produk yang cocok dengan pencarian ini."
          compact
        />
      ) : (
        <DataTable caption="Daftar produk">
          <thead>
            <tr>
              <Th>Produk</Th>
              <Th>Kategori</Th>
              <Th align="right">Retensi</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Aksi</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className={`${trClass} ${p.active ? "" : "bg-canvas"}`}>
                <Td className={`font-medium ${p.active ? "" : "text-muted"}`}>{p.name}</Td>
                <Td>{p.category}</Td>
                <Td align="right">{p.retentionMonths} bln</Td>
                <Td>
                  {p.active ? (
                    <span className="text-xs font-medium text-success-700">Aktif</span>
                  ) : (
                    <span className="inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600 ring-1 ring-neutral-300 ring-inset">
                      Nonaktif
                    </span>
                  )}
                </Td>
                <Td align="right">
                  <button
                    type="button"
                    className={secondaryButtonSm}
                    onClick={() => setPanel({ kind: "edit", product: p })}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                    Ubah<span className="sr-only"> {p.name}</span>
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}

      <Dialog
        open={panel?.kind === "create"}
        onClose={close}
        side="right"
        title="Tambah produk"
        description="Produk baru mendapat aturan reward default dari Konfigurasi."
      >
        <ProductForm defaultRetentionMonths={defaultRetentionMonths} onDone={close} />
      </Dialog>
      <Dialog open={editing !== null} onClose={close} side="right" title={editing ? `Ubah ${editing.name}` : ""}>
        {editing && <ProductForm product={editing} defaultRetentionMonths={defaultRetentionMonths} onDone={close} />}
      </Dialog>
    </>
  );
}
