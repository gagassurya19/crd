# BranchX — Akun seed (data dummy)

Semua akun dibuat oleh `npm run db:seed` (`scripts/seed.ts`). Semua data dummy:
nama berupa jabatan + nomor, email `@branchx.test`, no. HP berawalan `0800`,
no. rekening dan CIF berawalan `999`.

## Password

Semua akun memakai **satu password yang sama**, yaitu nilai `SEED_PASSWORD` di
file `.env`. Password sengaja tidak ditulis di dokumen ini atau di kode, supaya
tidak ikut ter-commit. Untuk melihatnya:

```bash
grep '^SEED_PASSWORD=' .env
```

Bila `DEMO_LOGIN=true`, halaman `/login` menampilkan tombol login cepat untuk
lima akun demo (Teller 1, CSR 1, BOS, BM, BBC).

Ganti `SEED_PASSWORD` sebelum seed bila database bisa diakses orang lain.
Seed menghapus dan membuat ulang semua user dan data referral.

## Peran per jabatan

Peran aplikasi diturunkan dari jabatan (tabel `position_roles`).

| Peran | Bisa apa |
| --- | --- |
| `perujuk` | Catat lead, pantau referral sendiri, ajukan sengketa, lihat reward |
| `pemroses` | Ambil lead, tandai Booked, unggah bukti, tangani revisi |
| `verifikator` | Setujui atau minta revisi referral Booked di antreannya |
| `branch_manager` | Dashboard cabang, putuskan sengketa, alihkan verifikator, verifikasi pengganti, batalkan referral terverifikasi |
| `bbc` | Admin: personel, produk, konfigurasi, audit log (tidak bisa ubah status referral) |

Rute verifikator: pemroses CSR / CSA / Teller diverifikasi BOS; pemroses BFTS / PLA 1 / BFTM
diverifikasi BFTM. Bila verifikator default adalah perujuk atau pemroses, referral
dialihkan ke Branch Manager.

## Daftar akun (23)

| Kode | Nama tampilan | Email | Jabatan | Status | Peran |
| --- | --- | --- | --- | --- | --- |
| KCP-001 | Branch Manager | `bm@branchx.test` | BM | Organik | perujuk, branch_manager |
| KCP-002 | BOS | `bos@branchx.test` | BOS | Organik | perujuk, verifikator |
| KCP-003 | BBC | `bbc@branchx.test` | BBC | Organik | perujuk, bbc |
| KCP-004 | BFTM | `bftm@branchx.test` | BFTM | Organik | perujuk, pemroses, verifikator |
| KCP-005 | BFTS | `bfts@branchx.test` | BFTS | Organik | perujuk, pemroses |
| KCP-006 | PLA 1 | `pla1@branchx.test` | PLA1 | Organik | perujuk, pemroses |
| KCP-007 | CSR 1 | `csr1@branchx.test` | CSR | Organik | perujuk, pemroses |
| KCP-008 | CSR 2 | `csr2@branchx.test` | CSR | Organik | perujuk, pemroses |
| KCP-009 | CSA | `csa@branchx.test` | CSA | Organik | perujuk, pemroses |
| KCP-010 | Teller 1 | `teller1@branchx.test` | TELLER | Organik | perujuk, pemroses |
| KCP-011 | Teller 2 | `teller2@branchx.test` | TELLER | Organik | perujuk, pemroses |
| KCP-012 | Teller 3 | `teller3@branchx.test` | TELLER | Organik | perujuk, pemroses |
| KCP-013 | Security 1 | `security1@branchx.test` | SECURITY | Non-organik | perujuk |
| KCP-014 | Security 2 | `security2@branchx.test` | SECURITY | Non-organik | perujuk |
| KCP-015 | Security 3 | `security3@branchx.test` | SECURITY | Non-organik | perujuk |
| KCP-016 | Security 4 | `security4@branchx.test` | SECURITY | Non-organik | perujuk |
| KCP-017 | Security 5 | `security5@branchx.test` | SECURITY | Non-organik | perujuk |
| KCP-018 | OB 1 | `ob1@branchx.test` | OB | Non-organik | perujuk |
| KCP-019 | OB 2 | `ob2@branchx.test` | OB | Non-organik | perujuk |
| KCP-020 | OB 3 | `ob3@branchx.test` | OB | Non-organik | perujuk |
| KCP-021 | OB 4 | `ob4@branchx.test` | OB | Non-organik | perujuk |
| KCP-022 | Driver 1 | `driver1@branchx.test` | DRIVER | Non-organik | perujuk |
| KCP-023 | Driver 2 | `driver2@branchx.test` | DRIVER | Non-organik | perujuk |

## Isi data referral

176 referral dalam 3 bulan terakhir:

| Status | Jumlah |
| --- | --- |
| LEAD | 30 |
| DIPROSES | 20 |
| BOOKED | 20 (3 lewat SLA) |
| REVISI | 10 |
| TERVERIFIKASI | 81 (36 di antaranya diverifikasi bulan berjalan untuk mengisi liga; sebagian pernah direvisi sekali) |
| BATAL | 15 (1 dibatalkan setelah terverifikasi, dengan clawback) |

Perujuk, pemroses, produk (8 produk), alasan revisi/batal, dan catatan nasabah
bervariasi. Setiap akun kecuali BOS punya minimal satu referral sebagai perujuk
atau pemroses; BOS dan BFTM mengisi antrean verifikasi.

## Liga (papan peringkat bulan berjalan)

Liga dihitung dari poin bulan berjalan (hak dikurangi clawback): Perunggu 0 · Perak 20 ·
Emas 50 · Berlian 100 poin. Tiap referral terverifikasi memberi 5 poin ke perujuk dan 5
poin ke pemroses. Seed menambah referral terverifikasi di bulan berjalan supaya semua
liga terisi. Contoh hasil bila seed dijalankan 9 Desember:

| Liga | Akun | Poin |
| --- | --- | --- |
| Berlian | `security1@` (perujuk), `csr2@` (pemroses) | 110 |
| Emas | `teller1@` (pemroses), `ob2@` (perujuk) | 60, 55 |
| Perak | `driver1@` (perujuk), `bfts@` (pemroses) | 20 |
| Perunggu | akun lainnya | 0–5 |

Poin pasti untuk akun lain bisa berbeda sedikit tergantung tanggal seed dijalankan,
tetapi keenam akun di atas selalu berada di liganya. Liga ikut bulan saat seed
dijalankan, jadi jalankan ulang seed di awal bulan baru agar papan tidak kosong.

## Akun untuk kasus tertentu

| Kasus | Akun yang dipakai |
| --- | --- |
| Sengketa terbuka (duplikat) | Perujuk `driver1@`, pengaju `ob2@`, diputuskan `bm@` |
| Sengketa diputus: tetap ke perujuk pertama | Perujuk `security5@`, pengaju `driver2@` |
| Sengketa diputus: dipindah ke pengaju | Semula `teller2@`, kini `ob4@`; pemroses `teller1@` |
| Kemungkinan duplikat (CIF sama) | Perujuk `security3@`, pemroses `teller3@` |
| Perujuk = pemroses (poin 100%) | `teller1@` |
| Lead dicatat CSR atas nama Security | `csr1@` untuk `security1@` dan `security2@` |
| BOS perujuk, dialihkan ke BM | Perujuk `bos@`, pemroses `csr2@`, verifikator `bm@` |
| Clawback (batal dalam masa retensi) | Perujuk `ob1@`, pemroses `teller2@` |
| Booked lewat SLA | `security4@`/`teller3@`, `ob3@`/`csa@`, `driver2@`/`bfts@` |
