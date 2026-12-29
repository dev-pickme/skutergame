# Blender untuk Sirkuit Kilat

Server MCP lokal memakai Node.js dan Blender dalam mode background. Server membaca
hasil simpan terakhir, tanpa mengubah jendela Blender. Gunakan berkas tepercaya.
Tidak ada port jaringan yang dibuka.

## Mengaktifkan di Codex

Dari PowerShell di folder proyek, bila belum ada konfigurasi proyek, jalankan

```powershell
New-Item -ItemType Directory -Force .codex | Out-Null
if (!(Test-Path .codex/config.toml)) {
  Copy-Item blender/config.toml .codex/config.toml
}
```

Jika konfigurasi sudah ada, gabungkan bagian dari [config.toml](config.toml)
sekali saja. Sesuaikan jalur absolut jika folder proyek berpindah. Blender
bawaan ada di D:/Blender/blender.exe. Untuk lokasi lain tambahkan
`env = { BLENDER_EXE = "C:/lokasi/blender.exe" }` dalam bagian server.
Buka kembali proyek tepercaya di Codex dan coba minta Codex menjalankan
`blender_info`. Untuk klien MCP lain gunakan transport stdio, perintah
`node` dengan argumen jalur absolut ke mcp.mjs.

## Alur kerja

1. Buat dekorasi statis dan simpan sebagai `blender/arena-A.blend` (Dermaga)
   atau `blender/arena-B.blend` (Neon Ridge). Gunakan 1 unit per meter.
   Koordinat Blender (X, Y, Z) menjadi (X, Z, -Y) dalam game. Permukaan
   tanah berada di Z = 0. Sembunyikan mesh referensi sebelum mengekspor.
2. Minta Codex menjalankan `blender_inspect` dengan arena A atau B.
3. Jalankan `blender_export` dengan arena yang sama. Ekspor mengganti
   `public/arena-A.glb` atau `public/arena-B.glb`. Simpan pekerjaan sebelum
   ekspor. Animasi dan kamera tidak disertakan.
4. Jalankan `npm.cmd ci` sekali untuk dependensi game, lalu `npm.cmd start`.
   Jika server sudah berjalan, jalankan `npm.cmd run build` dan muat ulang.
   Untuk memperbarui HTML mandiri, jalankan `npm.cmd run offline`.
   Dekorasi hanya muncul di arena terkait dan tidak mengubah fisika lintasan.

Uji koneksi dan ekspor dengan `node blender/test.mjs`. Pengujian memakai
scene bawaan Blender di direktori sementara dan tidak memerlukan npm ci.
