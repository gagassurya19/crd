# Tech Spec — BranchX Referral & Reward (untuk AI agent)

Dec 6, 2026 · @Gagas Surya Laksana

Dokumen ini melengkapi PRD BranchX dengan keputusan, aturan presisi, dan urutan kerja yang siap dieksekusi AI agent. Jika PRD dan dokumen ini berbeda, dokumen ini yang berlaku untuk implementasi.

## Keputusan default

Semua pertanyaan terbuka di PRD diberi nilai default di bawah ini. Agent wajib memakai nilai ini dan menyimpannya di tabel konfigurasi atau seed, bukan di kode, supaya bisa diganti tanpa deploy ulang.

| Keputusan | Default | Diubah lewat |
| --- | --- | --- |
| Produk MVP | 8 produk: Tabungan, Giro, Deposito, Livin', Livin' Merchant, EDC Merchant, Kartu Kredit, KSM | Menu Produk (BBC) |
| Tipe reward | Poin, 10 poin per referral terverifikasi untuk semua produk | Menu Aturan Reward (BBC) |
| Porsi reward | 50% perujuk, 50% pemroses; 100% jika orangnya sama | Aturan reward per produk |
| Periode reward | Bulan kalender, berdasarkan tanggal referral menjadi Terverifikasi | Tetap di MVP |
| Masa retensi (clawback) | 3 bulan sejak Terverifikasi | Per produk |
| SLA verifikasi | 3 hari kerja (Senin–Jumat; libur nasional belum dihitung) | Konfigurasi aplikasi |
| Kunci duplikat | CIF jika ada; jika kosong, no. HP nasabah yang dinormalisasi; digabung dengan produk | Tetap di MVP |
| Data nasabah di lead | Nama panggilan (opsional), no. HP (wajib jika CIF kosong), CIF (opsional) | Tetap di MVP |
| Login | Email + password (Better Auth); akun dibuat BBC; tidak ada registrasi mandiri | Tetap di MVP |
| Lampiran bukti | Opsional; JPG, PNG, atau PDF; maksimal 5 MB per file, 3 file per referral | Konfigurasi aplikasi |
| Zona waktu | Asia/Jakarta untuk semua tanggal dan periode | Tetap |
| Bahasa antarmuka | Bahasa Indonesia | Tetap |
| Nilai rupiah | Tidak ada di MVP; semua reward berupa poin | Fase berikutnya |

## State machine referral

Referral punya enam status. Hanya transisi di tabel ini yang boleh terjadi; transisi lain ditolak server dengan error 409.

&#91;embedded content: state machine referral · 6 status, transisi T2–T9\]

REVISI berputar kembali ke BOOKED sampai bukti diterima; BATAL bisa dicapai dari LEAD, DIPROSES, atau TERVERIFIKASI, tetapi tidak dari BOOKED.

| # | Dari | Ke | Siapa | Syarat dan efek |
| --- | --- | --- | --- | --- |
| T1 | (baru) | LEAD | Perujuk, pemroses atas nama perujuk (bila diproses sendiri), atau admin (bbc) atas nama perujuk | Lolos cek duplikat; perujuk = pencatat (kecuali dicatat pemroses/bbc atas nama lain); pemroses boleh dipilih, default = pencatat bila berperan pemroses, selain itu BFTM aktif pertama |
| T2 | LEAD | DIPROSES | Pemroses tujuan | — |
| T3 | LEAD | LEAD (ganti pemroses) | Perujuk atau Branch Manager | Pemroses baru harus berperan pemroses |
| T4 | LEAD, DIPROSES | BATAL | Perujuk, pemroses, atau Branch Manager | Alasan wajib |
| T5 | DIPROSES | BOOKED | Pemroses | Minimal satu dari no. rekening, CIF, atau no. aplikasi; produk final dikonfirmasi |
| T6 | BOOKED | TERVERIFIKASI | Verifikator yang berwenang | Verifikator bukan perujuk dan bukan pemroses; mencatat baris di verifications; membuat baris reward\_ledger |
| T7 | BOOKED | REVISI | Verifikator yang berwenang | Alasan wajib; mencatat baris di verifications |
| T8 | REVISI | BOOKED | Pemroses | Bukti diperbaiki; masuk lagi ke antrean verifikasi |
| T9 | TERVERIFIKASI | BATAL | Pemroses atau Branch Manager | Alasan wajib; jika masih dalam masa retensi, buat baris clawback di reward\_ledger |

- BATAL adalah status akhir; referral BATAL tidak bisa dibuka lagi.
- Setiap transisi menulis satu baris di referral\_status\_logs dan audit\_logs dalam transaksi database yang sama.

## Aturan bisnis

Aturan di bagian ini wajib ditegakkan di server dan masing-masing punya test.

### Cek duplikat

1. Normalisasi no. HP: hapus spasi, titik, dan tanda hubung; awalan `+62` atau `62` diganti `0`.
2. Kunci nasabah = CIF jika diisi, selain itu no. HP yang sudah dinormalisasi.
3. Referral dianggap duplikat jika sudah ada referral lain dengan kunci nasabah dan produk yang sama, dengan status apa pun selain BATAL.
4. Saat duplikat, form menampilkan nama perujuk pertama dan tanggalnya, lalu menawarkan tombol **Ajukan sengketa** yang membuat baris di disputes.
5. Branch Manager memutus sengketa: tetap ke perujuk pertama, atau pindahkan ke pengaju (perujuk\_id diganti, tercatat di audit log).
6. Jika CIF baru diisi saat T5 dan ternyata cocok dengan referral lain, referral ditandai `kemungkinan_duplikat` dan peringatan ditampilkan ke verifikator.

### Penentuan verifikator

1. Verifikator default ditentukan dari jabatan pemroses, lewat tabel konfigurasi: CSR, CSA, Teller → BOS; BFTS, PLA, BFTM → BFTM.
2. Jika verifikator default adalah perujuk atau pemroses referral itu, sistem mencoba berurutan: Branch Manager, BOS, BFTM. Yang dipilih adalah orang pertama yang bukan perujuk dan bukan pemroses.
3. Verifikator ditetapkan saat T5 dan disimpan di referral; Branch Manager boleh mengalihkan ke verifikator lain yang memenuhi syarat.

### Clawback

1. Clawback hanya dipicu oleh T9 yang dilakukan manual, karena aplikasi tidak terhubung ke core banking.
2. Jika tanggal T9 masih dalam masa retensi produk sejak tanggal Terverifikasi, sistem menambah baris negatif di reward\_ledger senilai baris asli, pada periode bulan T9.
3. Setelah masa retensi lewat, T9 tetap boleh, tetapi tidak ada clawback.

### Rumus reward

1. Reward dihitung sekali, saat T6, dengan aturan yang aktif untuk produk itu pada tanggal T6.
2. Nilai dasar per tipe:
   - Poin dan Flat: nilai aturan.
   - Persentase: nominal × persen, dibatasi batas atas.
   - Berjenjang: nilai normal, atau nilai jenjang jika jumlah referral Terverifikasi personel itu untuk produk yang sama di periode yang sama sudah mencapai ambang.
3. Pembagian: jika perujuk = pemroses, satu baris 100%. Jika berbeda, dua baris: nilai dasar × porsi perujuk, dan nilai dasar × porsi pemroses.
4. Nilai disimpan sebagai numeric(14,2); poin ditampilkan dibulatkan ke bilangan bulat terdekat.
5. Setiap baris ledger menyimpan rule\_id dan nilai yang dipakai, sehingga perubahan aturan tidak mengubah reward yang sudah tercatat.
6. reward\_ledger hanya boleh ditambah (insert-only); koreksi selalu berupa baris baru.

## Matriks hak akses

Aplikasi punya lima peran. Satu user bisa memegang beberapa peran sekaligus, dan setiap sel matriks di bawah wajib punya satu test otomatis.

**Pemetaan jabatan ke peran (disimpan di tabel konfigurasi)**

| Jabatan | Peran aplikasi |
| --- | --- |
| Branch Manager | perujuk, branch\_manager |
| Branch Operation Supervisor | perujuk, verifikator |
| BFTM | perujuk, pemroses, verifikator |
| BFTS, PLA 1 | perujuk, pemroses |
| CSR, CSA, Teller | perujuk, pemroses |
| Branch Business Control | perujuk, bbc |
| Security, OB, Driver | perujuk |

**Matriks aksi**

| Aksi | perujuk | pemroses | verifikator | branch\_manager | bbc |
| --- | --- | --- | --- | --- | --- |
| Catat lead atas nama sendiri (T1) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Catat lead atas nama perujuk lain (T1) | ✗ | ✓ (harus diproses sendiri) | ✗ | ✗ | ✓ |
| Lihat referral | Sebagai perujuk | + yang ia proses | + yang ditugaskan kepadanya | Semua | Semua (baca saja) |
| Ambil lead, Booked, perbaiki bukti (T2, T5, T8) | ✗ | Hanya sebagai pemroses | ✗ | ✗ | ✗ |
| Ganti pemroses (T3) | Hanya miliknya | ✗ | ✗ | ✓ | ✗ |
| Batalkan sebelum Booked (T4) | Hanya miliknya | Hanya sebagai pemroses | ✗ | ✓ | ✗ |
| Verifikasi atau minta revisi (T6, T7) | ✗ | ✗ | Hanya yang ditugaskan, bukan miliknya | Hanya yang ditugaskan, bukan miliknya | ✗ |
| Batalkan setelah Terverifikasi (T9) | ✗ | Hanya sebagai pemroses | ✗ | ✓ | ✗ |
| Ajukan sengketa | ✓ | ✓ | ✓ | ✓ | ✓ |
| Putus sengketa, alihkan verifikator | ✗ | ✗ | ✗ | ✓ | ✗ |
| Ekspor paket klaim | ✗ | ✗ | ✗ | ✓ | ✗ |
| Ekspor data referral (rekonsiliasi pusat) | ✗ | ✗ | ✗ | ✓ | ✓ |
| Lihat reward | Miliknya | Miliknya | Miliknya | Semua | Semua |
| Kelola user, produk, aturan reward, konfigurasi | ✗ | ✗ | ✗ | ✗ | ✓ |
| Lihat audit log | ✗ | ✗ | ✗ | ✓ | ✓ |

**Penegakan**

- Setiap request menjalankan query di dalam transaksi yang diawali `SET LOCAL app.user_id = '<id>'`; RLS policy membaca nilai itu lewat `current_setting('app.user_id')`.
- Aplikasi terhubung ke database dengan role non-superuser yang tidak punya atribut BYPASSRLS.
- RLS menjaga hak baca dan tulis per baris; aturan transisi status dicek di service layer server, dalam transaksi yang sama.
- Peran pada “Hanya sebagai pemroses” atau “bukan miliknya” dicek terhadap perujuk\_id, pemroses\_id, dan verifikator\_id di baris referral, bukan dari input form.

## Daftar layar

Layar aplikasi dirancang mobile-first, dengan navigasi bawah di HP dan sidebar di desktop. Menu hanya menampilkan layar yang boleh diakses peran user.

| Layar | Route | Peran | Fase | Isi utama |
| --- | --- | --- | --- | --- |
| Login | `/login` | Semua | 1 | Email dan password |
| Beranda | `/` | Semua | 1 | Ringkasan referral saya per status; untuk verifikator, jumlah antrean |
| Catat lead | `/referral/baru` | Semua | 1 | Produk, nama panggilan, no. HP, CIF, pemroses tujuan, catatan; pemroses bisa memilih perujuk lain |
| Referral saya | `/referral` | Semua | 1 | Tab “Sebagai perujuk” dan “Sebagai pemroses”; filter status dan produk |
| Detail referral | `/referral/[id]` | Yang berhak melihat | 1 | Data, timeline status, bukti, tombol aksi sesuai peran dan status |
| Antrean verifikasi | `/verifikasi` | verifikator, branch\_manager | 1 | Referral BOOKED yang ditugaskan; umur antrean; tanda lewat SLA dan kemungkinan duplikat |
| Dashboard cabang | `/dashboard` | branch\_manager | 1 | Referral per personel, jabatan, produk, dan status; antrean lewat SLA |
| Sengketa | `/sengketa` | branch\_manager | 1 | Daftar sengketa terbuka dan keputusan |
| Reward saya | `/reward` | Semua | 2 | Hak reward per periode, rincian per referral, clawback |
| Rekap reward | `/reward/rekap` | branch\_manager, bbc | 2 | Reward per personel per periode; ekspor Excel |
| Paket klaim | `/klaim` | branch\_manager | 3 | Pilih referral terverifikasi, ekspor Excel/PDF, status klaim |
| Ekspor referral | `/ekspor` | branch\_manager, bbc | 2 | Unduh CSV referral per minggu (Senin–Minggu), bulan, atau tahun berdasarkan tanggal lead atau tanggal terverifikasi; filter status; data nasabah disamarkan kecuali dicentang "lengkap"; setiap unduhan tercatat di audit log |
| Admin | `/admin/user`, `/admin/produk`, `/admin/aturan-reward`, `/admin/konfigurasi` | bbc | 1 (aturan reward: 2) | Kelola personel dan peran, produk, aturan reward dengan simulasi, konfigurasi |
| Audit log | `/admin/audit` | bbc, branch\_manager | 1 | Daftar aksi dengan filter user, aksi, dan tanggal |

- No. rekening, CIF, dan no. HP disamarkan di semua daftar (contoh: `••••1234`); nilai lengkap hanya di layar detail untuk yang berhak.
- Semua aksi yang mengubah status memakai dialog konfirmasi, dan aksi yang butuh alasan wajib mengisi kolom alasan.

## Struktur repo, perintah, dan konvensi

Satu repo Next.js dengan Postgres di Docker; logika bisnis dipisah dari UI supaya bisa dites tanpa browser.

```
branchx/
├── AGENTS.md                 # aturan kerja untuk AI agent
├── docs/
│   ├── PRD.md
│   └── TECH_SPEC.md
├── docker-compose.yml        # postgres:16
├── .env.example
├── drizzle/                  # migrasi SQL, termasuk RLS policy
├── scripts/seed.ts
├── storage/                  # lampiran bukti, di luar public/, di-.gitignore
└── src/
    ├── app/                  # route Next.js (App Router)
    ├── components/           # UI (shadcn/ui)
    ├── db/
    │   ├── schema.ts         # skema Drizzle
    │   └── client.ts         # withUser(userId, fn): transaksi + SET LOCAL
    ├── domain/
    │   ├── referral/         # state machine, dedupe, routing verifikator
    │   └── reward/           # rumus reward, clawback
    ├── server/actions/       # server actions; validasi Zod di sini
    └── lib/                  # auth (Better Auth), util, masking
tests/
├── domain/                   # unit test aturan bisnis
└── access/                   # satu test per sel matriks akses, ke database sungguhan
```

**Perintah**

| Perintah | Fungsi |
| --- | --- |
| `docker compose up -d` | Menjalankan Postgres |
| `npm run db:migrate` | Menjalankan migrasi Drizzle, termasuk RLS |
| `npm run db:seed` | Mengisi data dummy |
| `npm run dev` | Menjalankan aplikasi di localhost:3000 |
| `npm test` | Menjalankan semua test (Vitest) |
| `npm run lint` dan `npm run typecheck` | ESLint dan `tsc --noEmit` |

**Konvensi**

- TypeScript strict; tanpa `any` kecuali diberi komentar alasan.
- Nama tabel dan kolom snake\_case; kode TypeScript camelCase; status referral berupa enum Postgres huruf besar (LEAD, DIPROSES, BOOKED, REVISI, TERVERIFIKASI, BATAL).
- Semua input dari user divalidasi Zod di server action, meskipun sudah divalidasi di form.
- Semua query yang membaca atau menulis data bisnis lewat `withUser()`; query tanpa konteks user hanya boleh di script seed dan migrasi.
- Teks antarmuka berbahasa Indonesia; kode, nama variabel, dan pesan commit berbahasa Inggris.
- Commit kecil per task, format Conventional Commits.

## Data seed

Seed membuat data dummy yang meniru struktur KCP TIM tanpa satu pun nama atau data nasabah asli, dan sengaja memuat kasus tepi supaya semua aturan bisa didemokan.

**User (23 orang)**

| Jabatan | Jumlah | Contoh email |
| --- | --- | --- |
| Branch Manager | 1 | `bm@branchx.test` |
| Branch Operation Supervisor | 1 | `bos@branchx.test` |
| Branch Business Control | 1 | `bbc@branchx.test` |
| BFTM | 1 | `bftm@branchx.test` |
| BFTS | 1 | `bfts@branchx.test` |
| PLA 1 | 1 | `pla1@branchx.test` |
| CSR | 2 | `csr1@` … `csr2@branchx.test` |
| CSA | 1 | `csa@branchx.test` |
| Teller | 3 | `teller1@` … `teller3@branchx.test` |
| Security | 5 | `security1@` … `security5@branchx.test` |
| OB | 4 | `ob1@` … `ob4@branchx.test` |
| Driver | 2 | `driver1@` … `driver2@branchx.test` |

- Nama tampilan berupa jabatan + nomor, misalnya “Teller 2”.
- Password semua akun diambil dari `SEED_PASSWORD` di `.env`, tidak ditulis di kode.

**Produk dan aturan:** 8 produk dari Keputusan default, masing-masing dengan aturan Poin 10, porsi 50:50, retensi 3 bulan.

**Referral (176 baris, tersebar dalam 3 bulan terakhir)**

- Status: 30 LEAD, 20 DIPROSES, 20 BOOKED, 10 REVISI, 81 TERVERIFIKASI, 15 BATAL.
- 36 dari referral TERVERIFIKASI diverifikasi di bulan berjalan, supaya setiap liga (Perunggu, Perak, Emas, Berlian) punya anggota.
- Perujuk, pemroses, produk, alasan revisi/batal, dan catatan dibuat beragam; setiap staf (kecuali BOS) punya minimal satu referral.
- Daftar akun dan perannya: `docs/AKUN_SEED.md`.
- No. HP memakai awalan `0800` dan no. rekening memakai awalan `999`, supaya jelas palsu.

**Kasus tepi yang wajib ada**

1. Satu pasang referral duplikat dengan sengketa terbuka.
2. Satu referral dengan perujuk = pemroses (reward 100% ke satu orang).
3. Dua referral dari Security yang dicatat oleh CSR atas nama Security.
4. Satu referral dengan BOS sebagai perujuk dan CSR sebagai pemroses, sehingga verifikator dialihkan ke Branch Manager.
5. Satu referral TERVERIFIKASI yang kemudian BATAL dalam masa retensi, lengkap dengan baris clawback.
6. Tiga referral BOOKED yang sudah lewat SLA 3 hari kerja.
7. Dua sengketa yang sudah diputus Branch Manager: satu tetap ke perujuk pertama, satu dipindah ke pengaju.

## Kriteria penerimaan Fase 1

Fase 1 selesai jika 20 kriteria di bawah lulus sebagai test otomatis; kriteria bertanda (UI) juga dicek manual di HP.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-01 | User tidak login | Membuka halaman mana pun selain `/login` | Diarahkan ke `/login` |
| AC-02 | User berperan perujuk saja (Security) | Membuka `/verifikasi` atau `/admin/*` | Mendapat 403, dan menu tersebut tidak tampil |
| AC-03 | Perujuk login | Mengisi produk, no. HP, dan pemroses tujuan lalu menyimpan | Referral LEAD tercipta dengan perujuk = dirinya |
| AC-04 | Lead tanpa CIF dan tanpa no. HP | Disimpan | Ditolak dengan pesan “Isi CIF atau no. HP nasabah” |
| AC-05 | Sudah ada referral aktif dengan no. HP `+62 812-0000-1111` dan produk Tabungan | User lain mencatat `081200001111` untuk Tabungan | Ditolak sebagai duplikat, nama perujuk pertama dan tanggal tampil, tombol Ajukan sengketa tersedia |
| AC-06 | Referral yang sama berstatus BATAL | User mencatat ulang nasabah dan produk itu | Diterima |
| AC-07 | Admin (BBC) atau pemroses (CSR) login | Mencatat lead atas nama Security 1 | Perujuk = Security 1, dan audit log mencatat pencatat sebagai pembuat |
| AC-08 | Referral DIPROSES | Pemroses menandai BOOKED tanpa no. rekening, CIF, dan no. aplikasi | Ditolak |
| AC-09 | Referral DIPROSES diproses CSR | Pemroses menandai BOOKED dengan no. rekening | Status BOOKED, verifikator = BOS |
| AC-10 | Referral dengan BOS sebagai perujuk dan CSR sebagai pemroses | Menjadi BOOKED | Verifikator = Branch Manager |
| AC-11 | Referral BOOKED dengan verifikator BOS | BOS menyetujui | Status TERVERIFIKASI, baris verifications dan status log tercatat |
| AC-12 | Referral BOOKED dengan BFTM sebagai pemroses | BFTM mencoba memverifikasi lewat request langsung ke server | Ditolak 403, status tidak berubah |
| AC-13 | Referral BOOKED | Verifikator meminta revisi tanpa alasan | Ditolak |
| AC-14 | Referral REVISI | Pemroses memperbaiki bukti | Status BOOKED dan kembali ke antrean verifikator yang sama |
| AC-15 | Referral TERVERIFIKASI | Perujuk mencoba membatalkan | Ditolak 403 |
| AC-16 | Transisi yang tidak ada di tabel (misalnya LEAD ke TERVERIFIKASI) | Dikirim ke server | Ditolak 409 |
| AC-17 | Teller 1 login | Query daftar referral | Hanya referral dengan Teller 1 sebagai perujuk atau pemroses yang kembali, dibuktikan juga dengan query langsung lewat `withUser()` |
| AC-18 | BBC login | Mencoba mengubah status referral mana pun | Ditolak 403 |
| AC-19 | Branch Manager login (UI) | Membuka `/dashboard` | Melihat jumlah referral per personel, jabatan, produk, dan status, serta daftar antrean lewat SLA |
| AC-20 | Form Catat lead dibuka di layar lebar 360 px (UI) | Perujuk mengisi dan menyimpan | Semua kolom terlihat tanpa scroll horizontal dan selesai dalam kurang dari 1 menit |

## Breakdown task Fase 1

Fase 1 dipecah jadi 13 task berurutan. Berikan ke agent satu task per sesi, dan agent harus berhenti di setiap checkpoint sampai lu review.

| ID | Task | Isi | Selesai jika | Checkpoint |
| --- | --- | --- | --- | --- |
| T01 | Setup repo | Next.js + TS strict, ESLint, Vitest, Docker Compose Postgres 16, `.env.example`, `.gitignore` (storage/, .env, \*.xlsx) | `npm run dev`, `npm test`, `npm run lint` jalan | — |
| T02 | Skema dan migrasi | Semua tabel dari PRD (termasuk reward\_rules dan reward\_ledger, tanpa logika), enum status, tabel konfigurasi jabatan–peran dan routing verifikator | Migrasi jalan dari database kosong | — |
| T03 | Isolasi data | Role database non-superuser tanpa BYPASSRLS, `withUser()`, RLS policy semua tabel, harness test akses | Test akses baca per peran lulus | ⛔ Review keamanan |
| T04 | Auth | Better Auth email + password, sesi, proteksi route, menu sesuai peran | AC-01, AC-02 | — |
| T05 | Seed | Script seed sesuai bagian Data seed | Semua kasus tepi muncul di database | — |
| T06 | Domain referral | State machine, dedupe, routing verifikator sebagai fungsi murni + unit test | Unit test semua transisi dan aturan lulus | — |
| T07 | Server actions | Aksi T1–T9 memakai domain + `withUser()` + audit log dalam satu transaksi | AC-03 sampai AC-18 lulus di level server | ⛔ Review logika dan akses |
| T08 | UI referral | Catat lead, Referral saya, Detail referral | AC-20 dan alur pencatatan di HP | — |
| T09 | Lampiran bukti | Upload ke storage/, validasi tipe dan ukuran, nama file acak, unduh hanya lewat route yang cek akses | Unduhan oleh user tak berhak ditolak | ⛔ Review keamanan |
| T10 | Antrean verifikasi | Layar verifikasi, setujui, minta revisi, tanda SLA dan kemungkinan duplikat | AC-11 sampai AC-14 lewat UI | — |
| T11 | Dashboard dan sengketa | Dashboard Branch Manager, layar sengketa, alihkan verifikator | AC-19 | — |
| T12 | Admin dan audit | Kelola user, produk, konfigurasi; layar audit log | BBC bisa menambah user baru dan login sebagai user itu | — |
| T13 | Uji akhir | Jalankan semua AC, perbaiki, tulis skrip demo 10 menit | Semua AC lulus | ⛔ Demo ke Branch Manager atau mentor |

Prompt untuk setiap sesi cukup: “Baca AGENTS.md dan docs/TECH\_SPEC.md. Kerjakan task T0x saja. Berhenti setelah selesai dan laporkan apa yang dibuat, test yang lulus, dan keputusan yang kamu ambil.”

## Definition of Done dan review keamanan

Sebuah task baru dianggap selesai jika semua poin Definition of Done terpenuhi; di checkpoint keamanan, checklist review dikerjakan oleh manusia, bukan agent.

**Definition of Done (setiap task)**

- [ ] `npm run lint`, `npm run typecheck`, dan `npm test` lulus tanpa error.
- [ ] Aturan baru punya test; aturan akses baru punya test di `tests/access/`.
- [ ] Tidak ada secret, password, atau data asli di kode maupun commit.
- [ ] Tidak ada dependency baru tanpa alasan yang ditulis di laporan task.
- [ ] Laporan task berisi: file yang diubah, test yang ditambah, keputusan yang diambil, dan hal yang belum selesai.

**Checklist review keamanan (T03, T07, T09)**

- [ ] Aplikasi terhubung dengan role database yang bukan superuser dan tidak punya BYPASSRLS.
- [ ] Setiap tabel bisnis punya RLS aktif (`ENABLE` dan `FORCE ROW LEVEL SECURITY`) dan policy untuk SELECT, INSERT, UPDATE, DELETE.
- [ ] Tidak ada query data bisnis yang berjalan di luar `withUser()`.
- [ ] `app.user_id` di-set dengan `SET LOCAL` di dalam transaksi, sehingga tidak bocor ke request lain lewat connection pool.
- [ ] Identitas user selalu diambil dari sesi di server, tidak pernah dari input form atau query string.
- [ ] Verifikasi milik sendiri ditolak di server, diuji dengan request langsung tanpa lewat UI.
- [ ] Upload: tipe file dicek dari isi file (magic bytes), bukan hanya ekstensi; ukuran dibatasi; nama file diganti acak; folder storage tidak bisa diakses langsung lewat URL.
- [ ] Halaman detail dan unduhan bukti mengecek hak akses per referral (tidak ada IDOR).
- [ ] Cookie sesi `HttpOnly`, `SameSite=Lax`, dan `Secure` di luar localhost; server actions memakai proteksi CSRF bawaan Next.js.
- [ ] Audit log tidak bisa diubah atau dihapus oleh role aplikasi (hanya INSERT dan SELECT).
- [ ] Pesan error tidak membocorkan detail database atau stack trace ke pengguna.
