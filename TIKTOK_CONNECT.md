# Koneksi TikTok LIVE ke Skuterran

Dokumen ini menjelaskan cara menghubungkan komentar dan Gift TikTok LIVE ke game
balap skuter listrik.

## TikFinity Desktop dan OBS

Jalur ini menggunakan Event API dari [TikFinity Desktop](https://tikfinity.zerody.one/). Game tidak meminta aplikasi TikTok Developer, client key, cookie, kata sandi atau token TikTok. Host tetap perlu akses LIVE, akun TikFinity dan izin untuk jenis siaran yang dipakai. Pastikan mekanisme interaktif termasuk Gift sesuai ketentuan platform dan hak atas konten. Lihat [TikTok for Gaming](https://cp-game.tiktok.com/interactive-game-registration).

1. Gunakan Node.js 22.4+ dengan WebSocket bawaan (diuji dengan Node.js 24). Jalankan **Jalankan.cmd** di PC siaran.
2. Buka TikFinity Desktop di PC yang sama. Selesaikan Setup dan hubungkan ke siaran TikTok LIVE yang berwenang. Gunakan aplikasi resmi untuk autentikasi.
3. Buka [Admin](http://127.0.0.1:5187/admin) → Pengaturan → Monitor sesi. Pilih **LIVE · TikFinity Desktop**. Server akan terhubung ke `ws://localhost:21213/` dan mencoba lagi jika aplikasi terputus. Status tersambung hanya membuktikan koneksi ke aplikasi.
4. Salin URL OBS di monitor. Pada OBS pilih Sources → + → [Browser](https://obsproject.com/kb/browser-source). Matikan Local file. Masukkan `http://127.0.0.1:5187/overlay`, ukuran 1080 × 1920, 60 FPS. Pastikan kanvas dan posisi sumber cocok. Sumber ini menampilkan balapan dan tidak memulai siaran atau menyediakan akses streaming ke TikTok.
5. Coba komentar `!akubang` dari siaran uji. Periksa waktu event, nama di grid, dan tampilan OBS. Coba vote sebelum menguji Gift. Uji efek NOS gratis lewat simulasi admin. Jangan mengirim Gift berbayar hanya untuk pengujian.
6. Seusai siaran pilih **Offline** untuk menghentikan koneksi lalu kosongkan sesi. Semua kontrol hanya untuk mesin lokal. Jangan publikasikan port 5187 atau 21213.

Satu koneksi server menerima chat dan Gift untuk semua overlay. Pilih hanya satu sumber. Mode TikFinity menolak POST eksternal agar satu Gift tidak masuk dua kali. Untuk konektor HTTP di bawah ini, pilih **LIVE · Relai + simulasi**.

## Format event dari connector

Connector mengirim `POST` ke `http://127.0.0.1:5187/events` dengan header
`Content-Type: application/json`.

### Komentar

```json
{
  "eventId": "comment-001",
  "type": "comment",
  "userId": "7123456789",
  "username": "rani_live",
  "name": "Rani",
  "comment":"!akubang"
}
```

Hanya komentar persis `!akubang` yang memasukkan pemain ke grid (selama 60 detik pendaftaran) atau antrean pit (jika grid penuh atau pendaftaran sudah ditutup menuju fase vote/balapan). `username` adalah nama yang ditampilkan di atas pembalap.

Setelah fase pendaftaran 60 detik selesai, game masuk ke fase vote Arena lalu vote jumlah LAP. Saat fase vote aktif, hanya pemain di grid yang boleh memilih. Gunakan `A` atau `B` untuk arena, lalu `3`, `5`, atau `10` untuk jumlah LAP. Teks seperti `vote B` dan `lap 5` juga diterima. Satu user memiliki satu suara pada setiap tahap dan suara terakhirnya yang dipakai. Setiap tahap berlangsung 10 detik. Jika semua suara kosong, pilihan diambil secara acak.

### Gift

```json
{
  "eventId": "gift-001",
  "type": "gift",
  "userId": "7123456789",
  "username": "rani_live",
  "name": "Rani",
  "giftName": "Galaxy",
  "count": 1
}
```

Batas kecepatan dasar 120 km/jam. Setiap unit Gift memberi NOS sesuai nama yang dikirim konektor. Rose 130 km/jam selama 5 detik, Heart Me 140 km/jam selama 8 detik, Galaxy 155 km/jam selama 12 detik, dan Lion 170 km/jam selama 18 detik. Nama lain diperlakukan sebagai Rose.

Gunakan `eventId` yang stabil. Untuk Gift berturut-turut, kirim ID berbeda saat jumlah
Gift bertambah. Jika connector mengirim jumlah kumulatif, sertakan `streakId` dan
`count` agar game tidak menggandakan aktivasi.

## Adapter connector sederhana

Nama callback di setiap connector berbeda. Bagian berikut adalah pola umum, bukan nama
API TikTok tertentu.

```js
const GAME_EVENTS = 'http://127.0.0.1:5187/events';

async function sendToGame(event) {
  const response = await fetch(GAME_EVENTS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(event)
  });

  if (!response.ok) {
    throw new Error(`Game relay returned ${response.status}`);
  }
}

// Hubungkan fungsi ini ke callback komentar dari connector Anda.
function onTikTokComment(comment) {
  return sendToGame({
    eventId: comment.eventId,
    type: 'comment',
    userId: String(comment.userId ?? comment.uniqueId),
    username: comment.uniqueId,
    name: comment.nickname ?? comment.uniqueId,
    comment: comment.text ?? ''
  });
}

// Hubungkan fungsi ini ke callback Gift dari connector Anda.
function onTikTokGift(gift) {
  return sendToGame({
    eventId: gift.eventId,
    type: 'gift',
    userId: String(gift.userId ?? gift.uniqueId),
    username: gift.uniqueId,
    name: gift.nickname ?? gift.uniqueId,
    giftName: gift.giftName,
    count: gift.repeatCount ?? 1,
    streakId: gift.streakId
  });
}
```

## Uji tanpa TikTok

Setelah game terbuka, uji relay dari PowerShell.

```powershell
$url = 'http://127.0.0.1:5187/events'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"test-comment-001","type":"comment","userId":"u-17","username":"rani_live","name":"Rani","comment":"!akubang"}'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"test-gift-001","type":"gift","userId":"u-17","username":"rani_live","giftName":"Galaxy","count":1}'
```

HTTP `202` berarti server menerima event untuk diproses, termasuk saat overlay belum terbuka. HTTP `409` berarti mode Offline atau TikFinity aktif. Buka http://127.0.0.1:5187/admin → Pengaturan → Monitor sesi untuk mengaktifkan LIVE dan memeriksa waktu event terakhir serta jumlah overlay. Gunakan komputer yang sama untuk admin, konektor dan overlay.

## Troubleshooting

- Overlay tidak berubah: pastikan URL memakai `/overlay`, port `5187` benar, dan
  connector berjalan pada komputer yang sama.
- Username kosong: kirim `username` atau `uniqueId` bersama setiap event.
- Gift memicu NOS berkali-kali: gunakan `eventId` unik untuk setiap kenaikan jumlah,
  atau gunakan `streakId` untuk jumlah kumulatif.
- Suara tidak terdengar: klik ikon speaker di overlay sekali. Browser memblokir audio
  sampai ada interaksi pengguna.
- TikTok belum memberi event: selesaikan persetujuan connector dan akses LIVE lebih
  dulu. Relay game tidak dapat memberikan akses TikTok dengan sendirinya.

