# Koneksi TikTok LIVE ke Sirkuit Kilat

Dokumen ini menjelaskan cara menghubungkan komentar dan Gift TikTok LIVE ke game
balap skuter listrik.

## Status integrasi

Game sudah menyediakan relay lokal dan overlay vertikal. Akses TikTok LIVE asli
memerlukan connector atau API/SDK yang diizinkan TikTok. Login TikTok, token, dan
cookie tidak ditaruh di halaman game.

Arsitektur koneksinya adalah

```text
TikTok LIVE
    ↓ komentar / Gift
Connector yang disetujui TikTok
    ↓ POST JSON
http://127.0.0.1:5187/events
    ↓ SSE
Sirkuit Kilat
    ↓
Overlay 9:16 di TikTok LIVE Studio atau OBS
```

## Jalur resmi TikTok

1. Daftarkan game di [TikTok LIVE Interactive Games](https://cp-game.tiktok.com/interactive-game-registration).
   Program ini memang ditujukan untuk menghubungkan Gift LIVE dengan aksi di dalam game.
2. Buat aplikasi pada [TikTok for Developers](https://developers.tiktok.com/docs/en/getting-started-create-an-app)
   dan ajukan akses produk yang diperlukan.
3. Uji integrasi di Sandbox jika tersedia, lalu siapkan demo end-to-end, URL kebijakan
   privasi, dan akun demo untuk proses review. Integrasi LIVE TikTok harus disetujui
   sebelum digunakan pada produksi.
4. Setelah connector mendapat event LIVE, kirim event tersebut ke relay lokal game.

Jangan melakukan scraping halaman LIVE atau memasukkan password, cookie, maupun token
TikTok ke browser source. Gunakan connector yang memiliki akses resmi atau layanan
integrasi yang sudah disetujui.

## Menjalankan game

Di folder proyek, jalankan

```powershell
.\Jalankan.cmd
```

Kemudian tambahkan alamat berikut sebagai Browser Source di TikTok LIVE Studio atau
OBS.

```text
http://127.0.0.1:5187/overlay
```

Gunakan ukuran `1080 × 1920` dan target `60 FPS`. Biarkan proses game dan connector
berjalan pada komputer yang sama karena relay saat ini hanya menerima koneksi dari
`127.0.0.1`.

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
  "comment": "gas"
}
```

Komentar pertama dari user memasukkan user tersebut ke grid. `username` adalah nama
yang ditampilkan di atas pembalap.

Saat fase vote aktif, isi `comment` menentukan pilihan. Gunakan `A` atau `B` untuk
arena, lalu `3`, `5`, atau `10` untuk jumlah LAP. Teks seperti `vote B` dan `lap 5`
juga diterima. Satu user memiliki satu suara pada setiap tahap dan suara terakhirnya
yang dipakai. Setiap tahap berlangsung 10 detik. Jika semua suara kosong, pilihan
diambil secara acak.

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

Game memetakan Gift ke NOS selama 5 detik. Nama yang dipakai game adalah `Rose`,
`Heart Me`, `Galaxy`, dan `Lion`. Nama Gift lain tetap diterima dan memakai kekuatan
dasar `Rose`.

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
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"test-comment-001","type":"comment","userId":"u-17","username":"rani_live","name":"Rani","comment":"gas"}'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"test-gift-001","type":"gift","userId":"u-17","username":"rani_live","giftName":"Galaxy","count":1}'
```

HTTP `202` berarti event diteruskan ke overlay yang sedang tersambung. HTTP `503`
berarti belum ada halaman game atau overlay yang tersambung, jadi buka `/overlay`
lebih dulu lalu kirim ulang event.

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

