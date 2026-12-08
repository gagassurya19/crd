/**
 * Demo login helpers and role-based tutorial content for the login page.
 * Demo accounts are the dummy seed users (*@branchx.test). The password is never
 * hard-coded: it comes from SEED_PASSWORD and is only exposed when DEMO_LOGIN=true.
 */
import type { AppRole } from "@/lib/auth/access";

export interface DemoAccount {
  email: string;
  label: string;
  role: AppRole;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { email: "teller1@branchx.test", label: "Perujuk", role: "perujuk" },
  { email: "csr1@branchx.test", label: "Pemroses", role: "pemroses" },
  { email: "bos@branchx.test", label: "Verifikator", role: "verifikator" },
  { email: "bm@branchx.test", label: "Branch Manager", role: "branch_manager" },
  { email: "bbc@branchx.test", label: "BBC (Admin)", role: "bbc" },
];

export interface SeedAccount {
  staffCode: string;
  name: string;
  email: string;
  position: string;
  organik: boolean;
  roles: readonly AppRole[];
}

/**
 * Positions in the same order and counts as scripts/seed.ts, with the app roles
 * each position gets (position_roles). Documented in docs/AKUN_SEED.md.
 */
const SEED_POSITIONS: ReadonlyArray<{
  position: string;
  slug: string;
  label: string;
  count: number;
  organik: boolean;
  roles: readonly AppRole[];
}> = [
  { position: "BM", slug: "bm", label: "Branch Manager", count: 1, organik: true, roles: ["perujuk", "branch_manager"] },
  { position: "BOS", slug: "bos", label: "BOS", count: 1, organik: true, roles: ["perujuk", "verifikator"] },
  { position: "BBC", slug: "bbc", label: "BBC", count: 1, organik: true, roles: ["perujuk", "bbc"] },
  { position: "BFTM", slug: "bftm", label: "BFTM", count: 1, organik: true, roles: ["perujuk", "pemroses", "verifikator"] },
  { position: "BFTS", slug: "bfts", label: "BFTS", count: 1, organik: true, roles: ["perujuk", "pemroses"] },
  { position: "PLA1", slug: "pla1", label: "PLA 1", count: 1, organik: true, roles: ["perujuk", "pemroses"] },
  { position: "CSR", slug: "csr", label: "CSR", count: 2, organik: true, roles: ["perujuk", "pemroses"] },
  { position: "CSA", slug: "csa", label: "CSA", count: 1, organik: true, roles: ["perujuk", "pemroses"] },
  { position: "TELLER", slug: "teller", label: "Teller", count: 3, organik: true, roles: ["perujuk", "pemroses"] },
  { position: "SECURITY", slug: "security", label: "Security", count: 5, organik: false, roles: ["perujuk"] },
  { position: "OB", slug: "ob", label: "OB", count: 4, organik: false, roles: ["perujuk"] },
  { position: "DRIVER", slug: "driver", label: "Driver", count: 2, organik: false, roles: ["perujuk"] },
];

/** All 23 dummy seed accounts, shown on the login page only when DEMO_LOGIN=true. */
export const SEED_ACCOUNTS: readonly SeedAccount[] = SEED_POSITIONS.flatMap((p) =>
  Array.from({ length: p.count }, (_, i) => {
    const key = p.count === 1 ? p.slug : `${p.slug}${i + 1}`;
    return { key, p };
  }),
).map(({ key, p }, n) => ({
  staffCode: `KCP-${String(n + 1).padStart(3, "0")}`,
  name: p.count === 1 ? p.label : `${p.label} ${key.slice(p.slug.length)}`,
  email: `${key}@branchx.test`,
  position: p.position,
  organik: p.organik,
  roles: p.roles,
}));

export const ROLE_LABELS: Record<AppRole, string> = {
  perujuk: "Perujuk",
  pemroses: "Pemroses",
  verifikator: "Verifikator",
  branch_manager: "Branch Manager",
  bbc: "BBC",
};

export interface TutorialStep {
  /** Short action, written as an instruction. */
  title: string;
  /** Where to click and what happens next. */
  detail: string;
  /** Screenshot under public/, made by `npm run guide:capture`. */
  image?: string;
}

export interface RoleTutorial {
  role: AppRole;
  title: string;
  steps: readonly TutorialStep[];
}

export const ROLE_TUTORIALS: readonly RoleTutorial[] = [
  {
    role: "perujuk",
    title: "Perujuk (semua staf)",
    steps: [
      {
        title: "Catat lead",
        detail:
          "Menu Catat lead: pilih produk, isi nama panggilan, no. HP atau CIF nasabah, pilih pemroses tujuan, lalu Simpan lead. Status menjadi Lead.",
        image: "/guide/perujuk-1.png",
      },
      {
        title: "Jika ditolak karena duplikat",
        detail:
          "Form menampilkan perujuk pertama. Klik Ajukan sengketa, isi alasan, lalu Kirim sengketa. Branch Manager yang memutuskan.",
      },
      {
        title: "Pantau status",
        detail:
          "Menu Referral saya, tab Sebagai perujuk. Alurnya: Lead → Diproses → Booked → Terverifikasi.",
        image: "/guide/perujuk-3.png",
      },
      {
        title: "Ubah selama masih Lead",
        detail:
          "Buka detail referral untuk Ganti pemroses, atau Batalkan (alasan wajib) bila nasabah tidak jadi.",
        image: "/guide/perujuk-4.png",
      },
      {
        title: "Cek poin",
        detail: "Menu Reward saya. Poin masuk setelah referral Terverifikasi, pada periode bulan verifikasi.",
        image: "/guide/perujuk-5.png",
      },
    ],
  },
  {
    role: "pemroses",
    title: "Pemroses (CSR / Teller)",
    steps: [
      {
        title: "Lihat lead masuk",
        detail: "Menu Referral saya, tab Sebagai pemroses. Angka di menu menunjukkan lead yang menunggu Anda.",
        image: "/guide/pemroses-1.png",
      },
      {
        title: "Ambil lead",
        detail:
          "Buka detail, klik Ambil lead. Status menjadi Diproses. Bila produk sudah dibuka, pakai Ambil & Tandai Booked.",
        image: "/guide/pemroses-2.png",
      },
      {
        title: "Tandai Booked",
        detail:
          "Setelah produk dibuka, klik Tandai Booked dan isi minimal satu: no. rekening, CIF, atau no. aplikasi.",
        image: "/guide/pemroses-3.png",
      },
      {
        title: "Unggah bukti",
        detail:
          "Di bagian Bukti pada detail referral, unggah maks. 3 file (5 MB per file). Referral masuk antrean verifikator.",
        image: "/guide/pemroses-4.png",
      },
      {
        title: "Tangani revisi",
        detail:
          "Bila status Revisi, baca alasan di Riwayat status, perbaiki data atau bukti, lalu Kirim ulang ke verifikator.",
      },
    ],
  },
  {
    role: "verifikator",
    title: "Verifikator (BOS)",
    steps: [
      {
        title: "Buka antrean",
        detail:
          "Menu Antrean verifikasi berisi referral Booked yang ditugaskan ke Anda. Dahulukan yang bertanda Lewat SLA.",
        image: "/guide/verifikator-1.png",
      },
      {
        title: "Periksa data dan bukti",
        detail:
          "Buka detail, cocokkan produk dan no. rekening/CIF/no. aplikasi dengan bukti. Cek tanda Kemungkinan duplikat.",
        image: "/guide/verifikator-2.png",
      },
      {
        title: "Setujui",
        detail: "Bila sesuai, klik Setujui. Status menjadi Terverifikasi dan poin masuk ke perujuk dan pemroses.",
        image: "/guide/verifikator-3.png",
      },
      {
        title: "Atau minta revisi",
        detail:
          "Bila belum sesuai, klik Minta revisi dan tulis alasannya. Setelah diperbaiki, referral kembali ke antrean Anda.",
        image: "/guide/verifikator-4.png",
      },
      {
        title: "Batas kewenangan",
        detail:
          "Referral di mana Anda perujuk atau pemroses tidak bisa Anda verifikasi; sistem mengalihkannya ke Branch Manager.",
      },
    ],
  },
  {
    role: "branch_manager",
    title: "Branch Manager",
    steps: [
      {
        title: "Pantau cabang",
        detail: "Menu Dashboard cabang: rekap per personel, jabatan, produk, dan status, serta antrean lewat SLA.",
        image: "/guide/branch_manager-1.png",
      },
      {
        title: "Putuskan sengketa",
        detail:
          "Menu Sengketa: baca alasan pengaju, klik Putuskan, lalu pilih tetap ke perujuk pertama atau pindahkan ke pengaju.",
        image: "/guide/branch_manager-2.png",
      },
      {
        title: "Alihkan verifikator",
        detail:
          "Bila antrean macet, buka detail referral Booked dan klik Alihkan verifikator ke verifikator lain yang memenuhi syarat.",
        image: "/guide/branch_manager-3.png",
      },
      {
        title: "Verifikasi pengganti",
        detail:
          "Di Antrean verifikasi, verifikasi referral yang BOS ikut menjadi perujuk atau pemroses.",
        image: "/guide/branch_manager-4.png",
      },
      {
        title: "Batalkan bila perlu",
        detail:
          "Referral Terverifikasi yang produknya ditutup bisa Dibatalkan (alasan wajib); dalam masa retensi, poin ditarik otomatis.",
      },
    ],
  },
  {
    role: "bbc",
    title: "BBC (Admin)",
    steps: [
      {
        title: "Tambah personel",
        detail: "Menu Personel, klik Tambah personel, isi data dan peran. Akun langsung bisa login dengan password awal.",
        image: "/guide/bbc-1.png",
      },
      {
        title: "Kelola produk",
        detail: "Menu Produk: atur daftar produk yang bisa direferralkan.",
        image: "/guide/bbc-2.png",
      },
      {
        title: "Atur konfigurasi",
        detail: "Menu Konfigurasi: poin reward, batas lampiran, dan pengaturan verifikasi.",
        image: "/guide/bbc-3.png",
      },
      {
        title: "Pantau",
        detail: "Lihat Papan peringkat dan Audit log. BBC tidak bisa mengubah status referral.",
        image: "/guide/bbc-4.png",
      },
    ],
  },
];

/** Returns the demo password only when demo login is explicitly enabled. */
export function demoPassword(env: Record<string, string | undefined>): string | null {
  if (env.DEMO_LOGIN !== "true") return null;
  const password = env.SEED_PASSWORD;
  return password && password.length >= 8 ? password : null;
}
