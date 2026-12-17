# Kalkulator Telur

PWA kalkulator harga telur. HTML/CSS/JS murni, tanpa framework, offline penuh.

## Deploy ke GitHub Pages
1. Unggah semua file folder ini ke repo (boleh di root atau subfolder).
2. Settings → Pages → pilih branch.
3. Buka sekali dalam keadaan online; setelah itu aplikasi jalan offline.

## Saat mengubah kode
Naikkan `VERSI` di `sw.js` (dan `VERSI_APP` di `js/app.js`) setiap kali ada
file yang diubah. Tanpa itu HP pengguna tetap memakai versi lama dari cache.
Pengguna akan melihat banner "Versi baru tersedia — Muat ulang".

Data (harga, qty, uang diterima) ada di IndexedDB dan tidak ikut tertimpa saat
update. Data awal hanya diisi sekali saat aplikasi pertama dibuka.

Jika menambah file baru, daftarkan juga di array `FILE` di `sw.js`.

## Uji
Buka `tests.html` lewat server (bukan `file://`) untuk menjalankan uji perhitungan.
