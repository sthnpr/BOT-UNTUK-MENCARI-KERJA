# LamarFlow — Autonomous AI Job Hunter & CV Tailor

Web aplikasi full-stack untuk mengotomasi pencarian kerja di pasar kerja Indonesia & remote global: unggah master CV, tentukan bidang & kota target, sambungkan API AI pilihanmu (**DeepSeek, Google Gemini, OpenAI, OpenRouter, Groq, Anthropic Claude, atau Ollama/Custom**), temukan email HR perusahaan, poles CV menjadi PDF ATS-friendly khusus tiap lowongan, lalu kirim **1-klik ("Tinggal Kirim")** atau **Auto-Apply otomatis** dengan jadwal **24 jam non-stop**, **1x per minggu**, atau **4x dalam 1 minggu secara terus-menerus**.

---

## Fitur Utama

1. **Master CV Parser & Profil Target Kerja**
   - Upload CV format `.pdf`, `.docx`, `.txt`, atau `.md` — teks diekstrak otomatis ke profil terstruktur.
   - Multi-role & multi-lokasi Indonesia (`Jakarta`, `Bandung`, `Surabaya`, `Yogyakarta`, `Bali`, `Tangerang`, `Bekasi`, `Remote Indonesia`, `Remote Worldwide`).
   - Penilaian kecocokan ATS (*Match Score*) otomatis untuk setiap lowongan.

2. **Pencarian Lowongan Multi-Sumber + Import Manual/CSV**
   - **Gratis langsung aktif**: LinkedIn Public Job Search (Indonesia & Global), Remotive, Jobicy, Himalayas, dan Arbeitnow.
   - **Booster opsional (BYOK)**: SerpAPI Google Jobs Indonesia (menjangkau **JobStreet, Glints, Kalibrr, Dealls, LinkedIn Indonesia**), RapidAPI JSearch, dan Jooble.
   - **Import Bebas**: Tempel URL lowongan, teks loker (dari JobStreet/Glints/WhatsApp/Telegram), atau batch CSV daftar perusahaan & email HR.

3. **Pencari & Verifikasi Email HR (`hrEmailFinder`)**
   - Ekstrak email HR langsung dari deskripsi lowongan (*verified JD*).
   - Integrasi opsional **Hunter.io API**.
   - Pemeriksaan halaman kontak/karir publik perusahaan + validasi **DNS MX Record** untuk memastikan domain email perusahaan aktif beserta rekomendasi alias HR standar (`recruitment@`, `hrd@`, `hr@`, `careers@`, `talent@`).

4. **BYOK AI CV Tailor Studio & Generator PDF ATS**
   - Pasang API Key langsung dari halaman **API AI & Email SMTP** (disimpan terenkripsi **AES-256-GCM** di SQLite lokal):
     - **DeepSeek** (`deepseek-chat`, `deepseek-reasoner`)
     - **Google Gemini** (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`)
     - **OpenAI** (`gpt-4o-mini`, `gpt-4o`, `gpt-4.1-mini`)
     - **OpenRouter**, **Groq**, **Anthropic Claude**, atau **Custom OpenAI-Compatible** (Ollama, Qwen, Mistral, Together).
   - Aturan ketat **tanpa fabrikasi data** (AI hanya memoles, mengurutkan ulang, dan menonjolkan pengalaman nyata agar lolos ATS).
   - Otomatis membuat **file PDF CV ATS-friendly**, **Cover Letter**, dan **Draft Email HR** (Bahasa Indonesia / Inggris otomatis sesuai lowongan).

5. **2 Mode Pengiriman: "Tinggal Kirim" & "Full Auto-Apply"**
   - **Mode Review (Tinggal Kirim)**: Tinjau hasil poles CV PDF + edit email HR -> klik **Kirim Lamaran ke HR Sekarang** (via SMTP) atau buka langsung di Gmail (`mailto:`) / Portal Apply asli.
   - **Mode Full Auto-Apply**: Bot otomatis mencari lowongan, memoles CV PDF dengan AI, dan mengirim email lamaran via SMTP sesuai kuota & filter keamanan (blacklist kantor sendiri, cooldown perusahaan sama, minimum skor ATS, dan mode simulasi *Dry-Run*).

6. **Penjadwalan 24/7 Non-Stop, Mingguan, atau 4x per Minggu + Notifikasi**
   - `24/7 Non-Stop` (interval 15 menit – 6 jam)
   - `Target N-kali per Minggu` (misal **4x dalam 1 minggu** pada Senin, Selasa, Kamis, Jumat jam 09:00 WIB)
   - `Increment 1x per Minggu` atau `Custom Cron (Asia/Jakarta)`
   - Live log real-time (SSE) + notifikasi opsional ke **Telegram Bot** atau **Discord Webhook**.

---

## Cara Menjalankan (Local Development)

Prasyarat: **Node.js 22+** (menggunakan built-in `node:sqlite`, tanpa perlu compile native C++ addon).

```bash
# 1. Install dependensi backend & frontend
npm run install:all

# 2. (Opsional) Salin file env bila ingin konfigurasi lewat .env
cp .env.example .env

# 3. Jalankan backend (port 3001) + frontend Vite (port 5173) bersamaan
npm run dev
```

Buka browser ke `http://localhost:5173`.

---

## Menjalankan 24/7 di VPS / Docker (Production)

```bash
docker compose up -d --build
```

Aplikasi akan berjalan non-stop di port `3001` dengan timezone `Asia/Jakarta` (WIB) dan data persisten di folder `./data`.

---

## Catatan Pengaturan Gmail SMTP (App Password)

Untuk mengaktifkan fitur **Kirim 1-Klik** dan **Auto-Apply Otomatis** via Gmail:
1. Aktifkan **2-Step Verification** di akun Google Anda.
2. Buka [Google App Passwords](https://myaccount.google.com/apppasswords), buat App Password baru bernama `LamarFlow`.
3. Di menu **API AI & Email SMTP**, klik preset **Gmail (App Password)**, masukkan email Gmail Anda & 16-digit App Password, lalu klik **Kirim Email Tes ke Diri Sendiri**.
