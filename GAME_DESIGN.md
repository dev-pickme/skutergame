# Sirkuit Kilat

**Balap skuter listrik 3D untuk TikTok LIVE** · Dokumen desain game · Versi 1.0

> **Komen apa saja untuk ikut balapan.** Namamu muncul di atas pembalap. Setiap Gift yang kamu kirim mengaktifkan NOS selama **5 detik** untuk skutermu. Jenis Gift menentukan kekuatan NOS.

Kamera mengikuti dua pembalap yang keluar dari tikungan terakhir. Di aspal yang masih basah, pantulan lampu pit memanjang di bawah roda. Pembalap di posisi kedua mengaktifkan NOS, merunduk di balik setang, lalu keluar dari belakang lawan untuk menyalip. Kamera di garis finis memperlihatkan roda depan siapa yang lebih dulu melintas.

## 1. Cara mengikuti balapan

Penonton cukup berkomentar satu kali. Game mengendalikan gas, rem, kemudi, dan manuver menyalip secara otomatis. Semua peserta memakai skuter dengan spesifikasi dasar yang sama dan bisa menang tanpa mengirim Gift.

| Momen | Yang terjadi di layar |
|---|---|
| Komentar pertama masuk | Pembalap muncul di grid dengan nama tampilan, nomor start, serta warna helm dan skuter yang serasi. |
| Akun yang sama berkomentar lagi | Nama pembalapnya disorot sebentar. Posisi, kecepatan, dan jumlah pembalap tetap sama. |
| Lampu start padam | Semua pembalap mulai berakselerasi. Papan posisi dan penghitung putaran muncul. |
| Penonton baru berkomentar saat balapan | Pembalapnya langsung terlihat di area pit dengan label **Start berikutnya**. Ia mendapat tempat di antrean ronde berikutnya. |
| Gift diterima | Pembalap milik pengirim mendapat NOS. Ikon petir, nama, dan sisa waktu tampil di atasnya. |
| Balapan selesai | Tiga pembalap teratas naik podium. Tampilkan catatan waktu pemenang dan selisih waktu pesaing terdekat. |

### Alur satu ronde

1. **Vote Arena · 10 detik.** Setelah peserta pertama masuk, terima suara `A` untuk **Sirkuit Dermaga** atau `B` untuk **Neon Ridge**. Setiap akun memiliki satu suara yang dapat diperbarui. Jika tidak ada suara, pilih arena secara acak.
2. **Vote LAP · 10 detik.** Terima suara `3`, `5`, atau `10`. Jika tidak ada suara, pilih jumlah putaran secara acak.
3. **Pendaftaran · 30 detik.** Setelah vote selesai, buka grid maksimal 16 tempat menurut urutan masuk. Tampilkan nomor antrean jika grid penuh. Tiga detik terakhir memakai beep 3, 2, 1, lalu GO setelah lampu start padam.
4. **Start · 3 detik.** Kunci grid, nyalakan tiga lampu merah secara berurutan, lalu padamkan semuanya bersamaan. Jika hanya ada satu peserta, tambahkan tiga lawan komputer berlabel **CPU**.
5. **Balapan.** Tempuh jumlah putaran yang dipilih di lintasan sepanjang 550 meter per putaran. Perbarui posisi berdasarkan putaran, urutan pos pemeriksaan, dan jarak tempuh di lintasan.
6. **Finis.** Catat waktu saat ujung roda depan melewati garis setelah semua pos pemeriksaan dilalui. Beri peserta lain 15 detik untuk menyelesaikan balapan. Urutkan yang belum finis berdasarkan jarak tempuh dan beri label **DNF**.
7. **Podium · 8 detik.** Tampilkan hasil, lalu pindahkan antrean terdepan ke grid. Peserta yang baru selesai bisa berkomentar lagi untuk mengikuti ronde berikutnya.

## 2. Gift dan NOS

**Satu aktivasi NOS berlangsung tepat 5,0 detik waktu simulasi.** Pada skuter listrik, NOS digambarkan sebagai lonjakan daya motor. Tambahan torsi terasa saat keluar tikungan, sedangkan kenaikan batas kecepatan paling terasa di lintasan lurus.

Contoh pengaturan awal dengan kecepatan dasar maksimum **60 km/jam**. Nama Gift di bawah merupakan contoh untuk prototipe. Cocokkan ID dan nama Gift dengan katalog yang tersedia saat integrasi.

| Contoh Gift | Tambahan torsi | Batas kecepatan | Durasi | Ciri visual |
|---|---:|---:|---:|---|
| Rose | +10% | 63 km/jam | 5 detik | Satu garis cahaya biru di dek |
| Heart Me | +18% | 66 km/jam | 5 detik | Dua garis sian dan percikan air lebih lebar |
| Galaxy | +28% | 69 km/jam | 5 detik | Jejak ungu pendek dan kilau pada pelek |
| Lion | +40% | 72 km/jam | 5 detik | Garis emas, kilatan awal, dan jejak cahaya paling terang |
| Gift lain | +10% | 63 km/jam | 5 detik | Efek standar biru |

### Aturan aktivasi

- **Penerima.** Cocokkan ID akun pengirim Gift dengan ID pemilik pembalap. Dua akun dengan nama tampilan yang sama tetap memiliki skuter terpisah.
- **Sebelum start.** Simpan aktivasi sampai lampu padam. Jika pengirim belum pernah berkomentar, simpan NOS untuk sesi LIVE tersebut dan tampilkan **NOS siap · Komen untuk ikut**.
- **Saat balapan.** Mulai NOS pada langkah simulasi berikutnya. Naikkan daya secara halus selama 0,2 detik pertama. Ketika waktu habis, kembalikan torsi ke nilai dasar dan biarkan hambatan udara mengurangi kecepatan secara alami.
- **Gift beruntun.** Setiap unit Gift memberi satu aktivasi. Jalankan sesuai urutan masuk tanpa menjumlahkan kekuatan. Tampilkan jumlah aktivasi yang menunggu di samping ikon petir.
- **Saat finis.** Kunci hasil pembalap. Simpan sisa detik dan aktivasi yang belum terpakai untuk balapan berikutnya dalam LIVE yang sama. Hapus saldo sesi saat LIVE berakhir.

**Contoh kejadian**  
Pada detik ke-12, Rani mengirim Rose. Pada detik ke-14, ia mengirim Galaxy. Rose aktif dari detik ke-12 hingga ke-17, lalu Galaxy aktif hingga detik ke-22. Selama itu, Dimas yang berada di samping Rani tetap memakai tenaga dasar.

## 3. Lintasan dan perilaku skuter

**Sirkuit Dermaga** adalah lintasan tertutup di tepi pelabuhan menjelang matahari terbenam. **Neon Ridge** menambah layout pegunungan berkelok dengan papan LED sian. Hujan baru reda. Jalur balap mulai kering, sementara tepi lintasan masih menyimpan genangan dangkal.

| Bagian lintasan | Panjang | Peluang balap |
|---|---:|---|
| Lurus utama dan garis finis | 160 m | Membuntuti lawan untuk mengurangi hambatan udara, lalu keluar dari belakangnya untuk menyalip. |
| Tikungan balik dekat gudang | 90 m | Mengerem keras, memilih jalur dalam, lalu membuka gas saat skuter mulai tegak. |
| Dua tikungan S di antara kontainer | 120 m | Memindahkan berat tubuh dari satu sisi ke sisi lain sambil menjaga traksi. |
| Lurus pendek di tepi air | 100 m | Memanfaatkan NOS untuk melewati lawan sebelum zona pengereman. |
| Tikungan panjang menuju tribune | 80 m | Menjaga kecepatan keluar tikungan untuk berebut posisi di garis finis. |

### Gerak dan fisika

- Gunakan skuter listrik balap **model berdiri** dengan dek lebar, dua roda kecil, rem cakram, dan suspensi depan serta belakang. Pembalap memakai helm tertutup, sarung tangan, dan baju balap.
- Saat akselerasi, pembalap menekuk lutut dan mencondongkan badan ke depan. Saat mengerem, pinggul bergeser ke belakang dan suspensi depan tertekan. Kedua tangan tetap menggenggam setang dan kedua kaki bertumpu pada dek.
- Sesuaikan sudut kemiringan dengan kecepatan dan radius tikungan. Hitung putaran roda dari jarak tempuh dan jari-jari ban. Roda harus tetap mengikuti permukaan aspal saat melintasi sambungan jalan.
- Batasi tenaga berdasarkan cengkeraman ban. NOS tetap berjalan saat menikung, tetapi pengendali mengurangi gas jika ban mulai selip. Jalur basah memperpanjang jarak pengereman.
- Setiap pembalap membaca tikungan di depan, memperkirakan jarak pengereman, lalu mencari ruang kosong di kiri atau kanan lawan. Batalkan manuver jika celah menutup. Sentuhan ringan mengurangi laju dan menggeser skuter sesuai arah benturan.

## 4. Arahan visual 3D realistis

Gunakan pencahayaan sore yang hangat dari samping dan pantulan langit kebiruan pada permukaan basah. Pertahankan detail tekstur saat kamera berada dekat roda. Warna helm, nomor start, dan lampu dek membantu penonton mengenali pembalap dari jauh.

| Teknik | Penerapan di lintasan |
|---|---|
| Tekstur foto (*photo textures*) | Gunakan foto aspal, beton, marka aus, karet, dan logam berlisensi. Hilangkan bayangan bawaan foto dan variasikan pola agar pengulangan tekstur tidak terlihat. |
| Normal map | Tonjolkan butiran aspal, alur ban, sambungan dek, dan serat pakaian saat terkena cahaya dari samping. |
| Roughness map | Bedakan pantulan tajam pada genangan, pantulan lembut pada aspal lembap, serta permukaan kusam pada karet dan kain. |
| Ambient occlusion | Pertegas celah di bawah dek, sela suspensi, sambungan rangka, dan lipatan pakaian. Jaga detail bagian gelap tetap terbaca. |
| Langit HDRI (*HDR sky*) | Pakai panorama langit berentang dinamis tinggi untuk cahaya lingkungan dan pantulan di visor. Selaraskan arah matahari dengan bayangan lintasan. |
| Bayangan lembut (*soft shadows*) | Pertahankan bayangan tajam tepat di titik kontak ban dan buat tepinya makin lembut seiring jarak dari objek. |
| Translusensi (*translucency*) | Biarkan cahaya menembus tipis bendera marshal dan penutup lampu belakang. Gunakan material transparan reflektif untuk visor. |
| Screen-space reflections (SSR) | Pantulkan pembalap, lampu pit, dan marka di aspal basah. Gunakan *reflection probe* saat objek keluar dari layar agar pantulan tidak hilang mendadak. |
| Partikel (*particles*) | Semprotkan butiran air dari titik kontak ban sesuai kecepatan dan kadar air. Kurangi semprotan saat ban kembali ke jalur kering. |
| Bloom | Beri pendar tipis pada lampu start, LED skuter, dan garis NOS. Nomor balap harus tetap tajam. |
| Motion blur | Fokuskan efek pada roda dan latar yang melintas cepat. Kecualikan nama, papan posisi, serta penghitung NOS. |
| Color grading | Gunakan cahaya keemasan, bayangan biru lembut, dan warna kulit alami. Jaga detail langit dan marka putih setelah video dikompresi. |

## 5. Kamera, suara, dan layar TikTok LIVE

**Target siaran vertikal 9:16 · 1080 × 1920 · 60 fps.** Periksa keterbacaan pada layar ponsel dengan komentar dan tombol LIVE terlihat.

- **Kamera utama** mengikuti dari belakang pada ketinggian sekitar 1,2 meter. Sisakan ruang pandang ke arah tikungan agar penonton bisa melihat peluang menyalip.
- **Kamera duel** berpindah ke sisi lintasan ketika dua skuter sejajar. Tahan gambar minimal tiga detik. Jika beberapa NOS menyala bersamaan, pertahankan kamera pada duel terdekat.
- **Kamera finis** berada tegak lurus garis finis. Jika selisih dua terdepan di bawah 0,15 detik, putar ulang momen roda depan melintasi garis dalam gerak lambat saat podium.
- **Tampilan layar** menempatkan putaran dan lima posisi teratas di kiri atas, nama serta nomor di atas helm, dan indikator NOS di dekat pembalap. Kosongkan tepi kanan dan bagian bawah untuk antarmuka LIVE. Saat nama bertumpuk, prioritaskan pembalap yang sedang disorot.
- **Suara** memadukan dengung motor listrik yang mengikuti putaran roda, desis ban di aspal basah, terpaan angin, dan sorak tribune. Saat NOS aktif, naikkan nada motor dan tambahkan satu bunyi pendek yang terdengar jelas di speaker ponsel.

## 6. Integrasi dan pengujian

Mulai dengan simulator komentar dan Gift lokal agar seluruh balapan bisa diuji tanpa transaksi. Untuk siaran sungguhan, verifikasi akses peristiwa komentar dan Gift melalui jalur integrasi yang tersedia bagi akun penyelenggara. [TikTok for Gaming](https://cp-game.tiktok.com/interactive-game-registration) menjelaskan penggunaan Gift untuk memicu aksi di dalam game. Ketersediaan Gift mengikuti [ketentuan Hadiah TikTok](https://support.tiktok.com/id/live-gifts-wallet/gifts/gifts).

Pisahkan penerima data LIVE dari simulasi balapan. Gunakan ID peristiwa untuk mengabaikan kiriman ulang. Jika konektor melaporkan jumlah Gift dalam satu rangkaian secara kumulatif, tambahkan hanya kenaikannya. Urutan laporan `1 → 2 → 3 → 3` menghasilkan tiga aktivasi. Saat koneksi terputus, lanjutkan balapan dan tampilkan status koneksi kepada operator.

### Kriteria penerimaan prototipe

- [ ] Komentar pertama menampilkan pembalap atau status antrean dalam satu detik sejak data diterima game. Sepuluh komentar dari satu akun tetap menghasilkan satu pembalap.
- [ ] Semua jenis Gift mengaktifkan tenaga sesuai tabel selama 5,0 detik, dengan toleransi satu langkah simulasi pada 30 maupun 60 fps.
- [ ] Dua Gift yang berurutan memberi dua periode NOS terpisah. Pengiriman ulang peristiwa yang sama setelah koneksi pulih tidak memberi NOS tambahan.
- [ ] Pembalap yang masuk saat balapan terlihat di pit dan mendapat giliran sesuai antrean tanpa mengubah hasil ronde berjalan.
- [ ] Dua putaran lengkap diperlukan untuk finis. Hasil balapan rapat sesuai urutan roda depan yang terlihat di kamera finis.
- [ ] Dengan 16 pembalap, kamera dekat memperlihatkan ban menempel di aspal, perpindahan berat badan, dan pantulan basah. Nama serta waktu NOS tetap terbaca ketika semua pembalap mengaktifkan NOS.
- [ ] Uji rekam bersama perangkat lunak siaran pada PC target. Ukur waktu per frame terhadap anggaran 16,7 ms. Jika terlewati, kurangi resolusi SSR, jarak bayangan, dan jumlah partikel secara bertahap.
