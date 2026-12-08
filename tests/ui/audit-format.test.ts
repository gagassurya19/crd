import { describe, expect, it } from "vitest";
import { actionCategory, actionLabel, describeDetails, entityHref, shortId } from "@/components/audit/format";

const R = "00000000-0000-4000-8000-000000000001";
const names = new Map([
  ["u-csr1", "CSR 1"],
  ["u-csr2", "CSR 2"],
]);

describe("audit log wording", () => {
  it("labels known actions and leaves unknown ones as they are", () => {
    expect(actionLabel("referral.T5")).toBe("Tandai Booked");
    expect(actionLabel("user.password_reset")).toBe("Atur ulang password");
    expect(actionLabel("referral.create")).toBe("referral.create");
    expect(actionCategory("attachment.download")).toBe("Lampiran");
    expect(actionCategory("something.else")).toBe("Lainnya");
  });

  it("links to the record and shortens UUIDs only", () => {
    expect(entityHref("referral", R)).toBe(`/referral/${R}`);
    expect(entityHref("product", R)).toBe("/admin/produk");
    expect(entityHref("referral", null)).toBeNull();
    expect(entityHref("x", R)).toBeNull();
    expect(shortId(R)).toBe("00000000");
    expect(shortId("upload_max_bytes")).toBe("upload_max_bytes");
  });

  it("turns a status change with reason into readable lines", () => {
    expect(describeDetails("referral.T7", { from: "BOOKED", to: "REVISI", reason: "Bukti buram" })).toEqual([
      { label: "Status", from: "Booked", to: "Revisi" },
      { label: "Alasan", value: "Bukti buram" },
    ]);
  });

  it("shows people by name and field changes as before → after", () => {
    expect(describeDetails("referral.T3", { from: "LEAD", to: "LEAD", fromProcessor: "u-csr1", toProcessor: "u-csr2" }, names)).toContainEqual({
      label: "Pemroses",
      from: "CSR 1",
      to: "CSR 2",
    });
    expect(
      describeDetails("user.update", { changes: { active: { from: true, to: false }, positionCode: { from: "CSR", to: "TELLER" } } }),
    ).toEqual([
      { label: "Aktif", from: "Ya", to: "Tidak" },
      { label: "Jabatan", from: "CSR", to: "TELLER" },
    ]);
  });

  it("summarises reward entries and ignores what it does not understand", () => {
    const lines = describeDetails("referral.T6", {
      from: "BOOKED",
      to: "TERVERIFIKASI",
      reward: [{ userId: "u-csr1", role: "PEMROSES", amount: 5 }],
    }, names);
    expect(lines).toContainEqual({ label: "Poin", value: "CSR 1 +5" });
    expect(describeDetails("x", null)).toEqual([]);
    expect(describeDetails("x", [1, 2])).toEqual([]);
    expect(describeDetails("x", { unknown: 1 })).toEqual([]);
  });

  it("describes a referral export", () => {
    expect(actionLabel("referral.export")).toBe("Ekspor data referral");
    expect(actionCategory("referral.export")).toBe("Referral");
    expect(
      describeDetails("referral.export", {
        period: "mingguan",
        basis: "verifikasi",
        from: "2026-12-07",
        until: "2026-12-13",
        status: "TERVERIFIKASI",
        rows: 4,
        fullCustomerData: true,
      }),
    ).toEqual([
      { label: "Periode", value: "Mingguan" },
      { label: "Rentang", value: "2026-12-07 s.d. 2026-12-13" },
      { label: "Dasar tanggal", value: "Tanggal terverifikasi" },
      { label: "Status", value: "Terverifikasi" },
      { label: "Jumlah baris", value: "4" },
      { label: "Data nasabah", value: "Lengkap" },
    ]);
  });
});
