# Rancangan: Kawatt (v2)

Status: disetujui. Tanggal: 28 Desember 2026.
Nama: Kawatt, dari "kawat" + "watt". Tagline: "Machine-level energy monitoring for factories."
Tampilan web, README, dan kode memakai bahasa Inggris. Contoh layar di bawah ditulis dalam bahasa Indonesia
hanya supaya mudah dibaca saat merancang.

Tanda **[usulan]** berarti keputusan yang gw ambil dan boleh lu ubah.

## 1. Tujuan

Web yang menjawab tiga pertanyaan orang pabrik:

1. Mesin mana yang paling banyak memakai listrik?
2. Ada yang nggak wajar sekarang?
3. Besok kira-kira habis berapa kWh?

Tujuan utamanya adalah portfolio software engineer. Recruiter harus bisa membuka
demo tanpa daftar, dan lu harus bisa menjelaskan setiap bagiannya.

**Berhasil kalau:**

- Demo online dan terisi data tanpa login.
- Data yang terkirim dua kali tidak mengubah total kWh.
- Bolongnya data terlihat sebagai bolong, bukan sebagai nol.
- Semua angka akurasi di README bisa dihasilkan ulang dengan satu perintah.

**Gagal walaupun jalan kalau:** data buatan terlihat seperti data asli, atau
project ini dikenalkan sebagai "AI akurat".

**Tidak dikerjakan:** prediksi getaran atau kerusakan, prediksi per order atau produk,
prediksi bulanan, akun pengguna, sensor fisik, microservices, deep learning.

## 2. Data

Sumber: IMDELD, pabrik pakan unggas di Minas Gerais, Brasil.
Lisensi Creative Commons Attribution, DOI 10.21227/cg5v-dk02. Wajib dicantumkan di web dan README.

Hasil pemeriksaan terhadap `Appliances.zip`:

| Hal | Temuan | Akibat ke rancangan |
|---|---|---|
| Rentang | 30 Okt 2017 – 3 Apr 2018, 155 hari | – |
| Terisi | 77 hari ada datanya, sekitar 40% dari seluruh detik | Data bolong harus jadi status tersendiri |
| Penggiling 1 & 2 | Hanya 17–19 hari | Tidak dipakai |
| Fase | Hanya satu dari tiga fase direkam. Pembuat data menyebut beban pabrik seimbang | Total = nilai rekaman × 3, diberi label "perkiraan 3 fase" |
| Zona waktu | Berubah dari UTC−2 ke UTC−3 pada 18 Feb 2018 | Simpan UTC, hitung pola dengan jam lokal pabrik |
| Baris dobel | Ada di semua mesin | Buang waktu yang sama |
| Lonjakan | Ada nilai per detik jauh di atas normal, juga nilai negatif | Dirapikan saat persiapan, jumlahnya dilaporkan |

Pola pabrik: mati sekitar pukul 17.00–22.00 di hari kerja karena listrik lebih mahal.

**Enam mesin:** Pembuat Pelet 1 & 2, Kipas 1 & 2, Double-pole Contactor 1 & 2.

## 3. Pilihan yang dipertimbangkan

**Data:** (A) per mesin dari pabrik pakan, (B) total satu pabrik baja, (C) simulasi.
Dipilih A: satu-satunya yang asli dan per mesin. Kekurangannya, datanya bolong dan tanpa data order.

**Cara menghidupkan demo:**

| Cara | Untung-rugi |
|---|---|
| **Program pemutar mengirim lewat API** [usulan] | Jalurnya sama dengan sensor asli, tapi ada satu proses tambahan |
| Web membaca file jadi | Paling murah, tapi hampir tidak menunjukkan kemampuan backend |
| Kafka/MQTT | Mirip industri besar, tapi berlebihan untuk enam mesin |

## 4. Gambaran sistem

```
CSV asli → [Persiapan] → data per menit
                             │
                       [Pemutar data] ──POST + API key──► [API FastAPI] ◄──► [PostgreSQL]
                                                             │
                                                 kWh, peringatan, prediksi
                                                             │
                                                      [Web React] (hanya baca)
```

- **Persiapan** (Python, dijalankan sekali): bersihkan data, ringkas ke rata-rata per menit.
- **Pemutar data** (Python): mengirim 15 menit data pabrik setiap 5 detik.
- **API** (FastAPI): menerima data, menghitung slot 15 menit, menjalankan aturan peringatan.
- **Web** (React, TypeScript, Tailwind, shadcn/ui).

Satu repo dengan folder `backend/`, `replayer/`, `web/`, dan `analysis/`.

**Tampilan ditulis baru [usulan].** Gaya v1 boleh jadi acuan, tapi kodenya tidak disalin:
v1 adalah kerja tim, sedangkan v2 perlu jelas sebagai kerjaan lu sendiri.

## 5. Isi demo

- Riwayat Oktober–Februari diisi dari awal sebagai slot 15 menit.
- Yang diputar: 26 Maret – 3 April 2018. Satu putaran sekitar satu jam, lalu mulai lagi.
- Di rentang itu ada bolong asli sekitar enam jam pada 2 April, jadi status sensor mati muncul dari data asli.
- Kedua kipas juga punya kenaikan daya asli pada 27 Maret dan 2 April, jadi sebagian peringatan berasal dari data asli.
- Pemakaian 30 Maret – 1 April turun, bertepatan dengan libur Paskah. Prediksi kemungkinan meleset di hari-hari itu dan tidak disembunyikan.
- Dua kejadian buatan disisipkan pada jadwal tetap: pemakaian Pembuat Pelet 1 naik 30% selama dua jam,
  dan Kipas 2 menyala pukul 18.00 di hari kerja. Keduanya selalu berlabel **"Skenario buatan"**.
- Banner tetap di atas: "Data publik pabrik di Brasil, diputar ulang. Bukan data live."

Pengunjung tidak bisa mengubah apa pun, sehingga satu orang tidak merusak demo orang lain.

## 6. Halaman

**Ringkasan**
```
[Data publik, diputar ulang]          Waktu pabrik: Rab 28 Mar, 14.15

Hari ini  X kWh      Besok  X–Y kWh       Peringatan aktif  1
          data 96% lengkap

Mesin             Sekarang   Biasanya    Status
Pembuat Pelet 1   X kW       X kW        Pemakaian tinggi
Kipas 1           X kW       X kW        Normal
Kipas 2           –          X kW        Sensor tidak mengirim data
```

**Detail mesin:** grafik daya dengan rentang normal, kWh per hari, prediksi besok, dan daftar peringatan.
Bagian tanpa data tampil sebagai celah pada grafik.

**Peringatan:** daftar dengan filter mesin dan jenis. Tiap baris berisi waktu, alasan dalam kalimat biasa,
nilai sekarang, nilai biasanya, dan label kalau berasal dari skenario buatan.

**Tentang data:** sumber, cara menghitung, hasil uji, dan keterbatasan.

Status mesin: `Normal`, `Mati`, `Pemakaian tinggi`, `Nyala di jam tutup`, `Sensor tidak mengirim data`.

Rupiah hanya muncul sebagai estimasi, dengan tarif yang bisa diatur dan tertulis di layar.
Tarif bawaannya harus dicek ke sumber resmi sebelum demo online.

## 7. Database

| Tabel | Isi | Aturan penting |
|---|---|---|
| `machines` | nama, jenis, batas nyala, aturan pemakaian tinggi aktif atau tidak | – |
| `replay_runs` | putaran demo, mulai, status | Hanya satu yang aktif |
| `readings` | daya per menit satu fase, waktu UTC, penanda skenario | Unik: putaran + mesin + waktu |
| `energy_slots` | per 15 menit: rata-rata kW, kWh, jumlah menit terisi | Unik: putaran + mesin + waktu |
| `alerts` | jenis, mulai, selesai, nilai, nilai biasanya, penanda skenario | Satu peringatan aktif per mesin dan jenis |
| `forecasts` | hari, perkiraan, batas bawah dan atas, versi model | Unik: mesin + hari + versi |

Riwayat memakai satu putaran khusus yang tidak pernah dihapus. Putaran demo lama dihapus setelah putaran baru aktif.
Pola normal dan prediksi membaca gabungan riwayat dan putaran aktif, supaya demo langsung punya pembanding
sejak menit pertama. Data putaran lain tidak pernah ikut terbaca.

**Hitungan energi:** `kWh = rata-rata kW satu fase × 3 × 0,25 jam`.
Slot dihitung hanya jika minimal 10 dari 15 menit terisi. Total selalu disertai persentase kelengkapan.
Daya disimpan sesuai rekaman. Pengali 3 hanya diterapkan di satu tempat.

## 8. API

| Alamat | Fungsi |
|---|---|
| `POST /ingest` | Menerima paket data. Butuh API key |
| `GET /summary` | Isi halaman Ringkasan |
| `GET /machines/{id}/series` | Grafik satu mesin, rentang waktu dibatasi |
| `GET /alerts` | Daftar peringatan, dibagi per halaman |
| `GET /forecasts` | Prediksi besok |
| `GET /health` | Status API, database, dan data terakhir masuk |

Web mengambil data baru setiap 5 detik. WebSocket tidak perlu untuk skala ini.

**Saat ada masalah**

- Paket yang sama terkirim ulang: diterima, tanpa baris atau peringatan baru.
- Satu baris salah: seluruh paket ditolak dengan alasan yang jelas, tidak tersimpan sebagian.
- Data datang terlambat: slot terkait dihitung ulang.
- API mati: pemutar mencoba lagi dengan jeda yang makin panjang.
- Pemutar mati: web menulis "Demo sedang berhenti" dan waktu data terakhir.

## 9. Aturan peringatan

| Jenis | Aturan awal | Selesai kalau |
|---|---|---|
| Pemakaian tinggi | Dua slot berturut-turut >15% di atas median **dan** melewati 3× variasi normal, dibanding 480 slot nyala sebelumnya | Dua slot kembali normal |
| Nyala di jam tutup | Senin–Jumat, 17.00–21.00, daya di atas batas nyala | Mesin mati |
| Sensor mati | Tidak ada data selama 30 menit waktu pabrik | Data masuk lagi |

Kalau semua sensor mati bersamaan, muncul satu peringatan gabungan, bukan enam.
Slot yang sedang diberi peringatan tidak ikut menghitung pola normal. Kalau pemakaian tinggi bertahan lebih dari
tiga hari, slotnya mulai ikut dihitung, supaya perubahan permanen tidak memicu peringatan selamanya **[usulan]**.

**Uji awal, dengan kenaikan buatan selama dua jam:**

| Mesin | Naik 20% | Naik 30% | Naik 50% |
|---|---|---|---|
| Pembuat Pelet 1 | 98% | 98% | 99% |
| Pembuat Pelet 2 | 68% | 90% | 96% |
| Kipas 1 | 80% | 90% | 98% |
| Kipas 2 | 95% | 98% | 98% |
| Contactor 1 | 8% | 26% | 87% |
| Contactor 2 | 14% | 44% | 94% |

Akibatnya:

- Aturan pemakaian tinggi **dimatikan untuk kedua contactor**. Dua aturan lain tetap berlaku.
- Aturan jam tutup **tidak berlaku hari Sabtu**. Semua kejadian mesin nyala di jam itu jatuh pada hari Sabtu,
  jadi itu kemungkinan lembur, bukan masalah.
- Kedua kipas masing-masing punya enam kejadian tinggi di data asli. Penyebabnya tidak diketahui.

Uji ini memakai seluruh periode data dan belum mengeluarkan slot berperingatan dari pola normal.
Angka finalnya harus diuji ulang hanya di periode yang tidak dipakai menentukan aturan.

## 10. Prediksi besok

Hasil uji awal per jam, tiga blok berisi delapan hari terakhir:

| Cara | Rata-rata meleset per mesin |
|---|---|
| Sama seperti kemarin | 45–57% |
| Rata-rata per hari dan jam | 24–36% |
| Gradient boosting | 22–35% |

**Keputusan [usulan]:** pakai rata-rata per hari dan jam. Hasilnya hampir sama dengan gradient boosting,
tapi jauh lebih mudah dijelaskan. Gradient boosting tetap ada di `analysis/` sebagai pembanding.

Yang tampil adalah total kWh harian dalam bentuk rentang dari kesalahan di masa lalu, dengan target mencakup
80% hari uji. Kalau target tidak tercapai, tulis cakupan sebenarnya. Prediksi hanya memakai data sebelum
hari yang diprediksi. Hari libur diketahui sebagai kelemahan.

## 11. Pengujian

- **Hitungan:** kWh, pengali fase, slot tidak lengkap, dan pergantian zona waktu.
- **API dengan PostgreSQL asli:** paket dobel, paket salah, data terlambat, API key salah.
- **Peringatan:** mulai, berlanjut, selesai, hari Sabtu, semua sensor mati, dan penanda skenario.
- **Web:** satu alur dari Ringkasan ke detail mesin, termasuk tampilan data kosong dan demo berhenti.
- **Analisis:** satu perintah membuat ulang tabel di bagian 9 dan 10.

GitHub Actions menjalankan semua tes, kecuali analisis penuh, setiap ada push.

## 12. Online

- `docker compose up` menjalankan semuanya di laptop.
- Web di Vercel. API, pemutar, dan PostgreSQL di layanan yang bisa menjalankan proses terus-menerus.
  Layanannya dipilih saat tahap 5 setelah harga dan batas gratisnya dicek.
- API key dan alamat database hanya lewat environment variable. CORS hanya untuk alamat web.
- CSV asli tidak masuk repo. README menjelaskan cara mengunduhnya. Data ringkas untuk demo boleh masuk
  dengan mencantumkan sumber.

## 13. Urutan pengerjaan

1. Persiapan data dan analisis yang bisa diulang.
2. Database, `POST /ingest`, dan hitungan kWh.
3. Pemutar data, peringatan, dan prediksi.
4. Empat halaman web.
5. Demo online, README, dan diagram.

Setiap tahap berakhir dengan sesuatu yang bisa dijalankan dan dites.
