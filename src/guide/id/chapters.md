---
title: Bab
summary: Menulis draf, status, jumlah kata, dan riwayat versi.
order: 9
---

# Bab

Bab menyimpan naskah sesungguhnya. Setiap bab punya judul, isi, status (`draft`, `revising`, `done`), posisi, dan jumlah kata.

## Menulis di aplikasi
Setiap bab adalah tumpukan blok paragraf. Tekan **Enter** untuk memecah blok di posisi kursor, tempel teks dengan baris kosong untuk memecahnya menjadi beberapa blok, dan pakai **Tambah paragraf** di akhir naskah. **Simpan** dan simpan otomatis menjaga snapshot teks bab sebelumnya; menerapkan edit AI langsung menyimpan.

Papan punya empat tab kanvas di atas halaman:
- **Pratinjau** merender bab sebagai Markdown yang sudah disanitasi (jadi format kanvas Agent tampil di sini) dan menampilkan skor AI Slop beserta pola yang cocok.
- **Bab** adalah editor blok paragraf dengan diff AI langsung.
- **Kosong** adalah kanvas ketik biasa untuk menulis tangan. Baris kosong memisahkan teks menjadi blok paragraf saat kamu mengetik, dan paragraf di posisi kursor menjadi target AI.
- **Agent** adalah kanvas sumber Markdown dengan tombol toolbar untuk tebal, miring, judul, coret, kutipan, daftar poin, daftar nomor, kode inline, tautan dan pemisah. Formatnya tampil di Pratinjau, dan editor AI diberi tahu bahwa ia bekerja pada Markdown.

**Riwayat** membuka Timeline Revisi bab: semua snapshot tersimpan dan setiap bagian teks yang tergeser oleh edit AI, terbaru dulu. Buka satu baris untuk melihat diff sebelum/sesudah dengan jumlah kata yang ditambah/dihapus, salin salah satu sisi, atau pulihkan. Saat memulihkan snapshot, teks yang sekarang disimpan dulu ke riwayat, jadi pemulihannya masih bisa dibatalkan. **Timeline** di atas halaman Bab menampilkan garis waktu yang sama untuk seluruh naskah, lengkap dengan saringan bab. Board Writing punya tombol yang sama di sebelah Simpan.

## Editor AI paragraf
Editor AI di kanan adalah chat untuk bab yang sedang terbuka. Klik satu blok paragraf untuk menjadikannya target. Pilih **Kritik**, **Humanize**, **De-slop**, **Parafrase**, **Padat**, **Perluas**, **Pendekkan**, **Dramatis**, **Poles** atau **Lanjutkan**, atau tulis permintaanmu sendiri. Setiap permintaan hanya membawa paragraf target dan konteks proyek, jadi model tidak pernah menulis ulang sisa bab.

Saat jawaban mengalir, blok target menampilkan diff kata di tempat: kata yang ditambah berwarna hijau dan bergaris bawah, kata yang dihapus berwarna merah dengan garis coret, dan bloknya mendapat lencana **Ditambah**, **Diedit** atau **Dihapus**. **Ganti paragraf** hanya menukar blok itu dan menyimpan teks yang tergeser ke **Text Dump**; **Sisipkan setelah** menambah blok baru di bawah target; **Sisipkan paragraf** mengisi blok kosong atau memulai blok baru. **Kritik** mengembalikan umpan balik tanpa menyentuh prosa. **Stop** menyimpan hasil sebagian, dan **Sembunyikan pratinjau** mengembalikan paragraf yang bisa diedit. Setiap bab menyimpan percakapannya sendiri selama aplikasi terbuka.

## Kedalaman chat: Sederhana dan Lanjutan
Editor AI terbuka dalam mode **Sederhana**: aksi cepat dan kotak tanya. Pilih **Lanjutan** untuk memilih **Mode** kerja (Rencana, Ide, Tulis atau Edit) untuk pertanyaanmu sendiri, menyalakan atau mematikan **Skill** menulis yang aktif untuk sesi ini, serta mengatur konteks entri Kitab Cerita dan catatan rencana. Pilihan Sederhana atau Lanjutan diingat. Aksi cepat tetap memakai bentuk instruksinya sendiri.

## Thinking di editor AI
**Thinking** ada di bawah aksi cepat. Nyalakan saat bagian panjang perlu direncanakan sebelum ditulis: model bernalar dulu lalu menulis, dan pilihannya diingat untuk sesi berikutnya. Model yang diketahui tidak mendukung reasoning menyembunyikan tombol ini atau menampilkannya nonaktif, mengikuti pengaturan visibilitas thinking di Settings → Chat. Tanda `?` menandai model yang dukungan reasoning-nya belum terverifikasi.

## Skor AI Slop
Lencana di sebelah tab kanvas menampilkan skor lokal dan deterministik 0–100 untuk seberapa banyak pola AI slop dalam draf, dengan nilai **Rendah**, **Sedang** atau **Tinggi**. **Pratinjau** menampilkan nama pola, kategori dan jumlah kemunculannya, plus rincian tiga bagian: kata slop (60%), pola kontras (25%) dan trigram slop (15%), bobot EQ-Bench Creative Writing dari [sam-paech/slop-score](https://github.com/sam-paech/slop-score). Skor ini menandai kebiasaan menulis, bukan siapa penulisnya: satu temuan wajar, dan beberapa pola dalam satu paragraf layak ditinjau. Tidak ada data yang keluar dari aplikasi untuk menghitungnya. Pola regex diadaptasi dari [FeedHive/ai-slop-detector](https://github.com/FeedHive/ai-slop-detector) (MIT), dengan padanan bahasa Indonesia dan kebiasaan humanizer yang ditambahkan secara lokal.

## Mesin De-slop
**De-slop** di Editor AI paragraf menulis ulang paragraf target dengan protokol dua tahap tinjau-lalu-tulis-ulang: diagnosis ciri AI naratif dan permukaan secara diam-diam, lalu tulis ulang dengan hapus dulu, ganti kedua, sisipkan terakhir. **Humanize** menambah penjaga anti-slop yang lebih singkat, dan penjaga yang sama menjaga fakta, nama, angka, plot, dan dialog tetap utuh. Mesin ini mengikuti [blader/humanizer](https://github.com/blader/humanizer), [Nanako0129/sepia](https://github.com/Nanako0129/sepia) (termasuk suara Hemingway), [jalaalrd/anti-ai-slop-writing](https://github.com/jalaalrd/anti-ai-slop-writing), [farrashaykar/not-just-x](https://github.com/farrashaykar/not-just-x), [seyedehsanhadi/sloptrim](https://github.com/seyedehsanhadi/sloptrim) dan [danjdewhurst/story-skills](https://github.com/danjdewhurst/story-skills) (semua MIT).

Di mode **Agent**, toggle **De-slop** di sebelah Web pada composer menambahkan penjaga itu ke system prompt Agent untuk draf dan revisi, dan setiap balasan asisten menampilkan skor slop lokalnya sebagai chip kecil. Sakelarnya diingat di perangkat ini dan mati secara default.

## Dengan model
Minta satu adegan dan model bisa `create_chapter`, `update_chapter`, `append_to_chapter`, dan `read_chapter`. Menambahkan lebih aman daripada menulis ulang: tulisanmu tidak tersentuh.

Setiap tulisan ulang AI atau simpan manual juga menyisakan prosa yang tergeser di **Text Dump**, di sidebar. Pratinjau atau salin, pulihkan ke posisi lamanya, atau hapus entri terpilih secara permanen. Pemulihan bertanya dulu sebelum menimpa teks yang lebih baru, dan agent bisa mencari tempat ini dengan `search_text_dump` saat kamu minta mengembalikan kalimat yang terpotong.

Agen menulis ke bab, bukan ke chat, saat keluarannya panjang. Prosa tetap di luar transkrip dan riwayat prompt.

## Sprint menulis
Di papan Tulis, **Sprint** memulai dorongan berwaktu: pilih 10, 15, 25, atau 50 menit dan papan menampilkan hitungan mundur serta jumlah kata yang bertambah sejak mulai. Timer tidak mengunci editor dan tidak mengubah bab; berhenti lebih awal cukup satu klik. Babmu tersimpan persis seperti sebelumnya.

## Kitab di samping halaman
Rel kiri papan Tulis punya tab **Bab** dan **Kitab**. Tab Kitab mencari dan menyaring entri kanon, merender entri sebagai Markdown, mengeditnya di tempat, menyisipkan tautan ke entri di kursor, dan mengirim entri yang terbuka ke editor AI sebagai konteks.

**Impor** mengubah file Markdown, TXT, JSON, dan CSV menjadi entri di buku yang sedang terbuka. Pratinjaunya menyebut file sumber, membiarkanmu memilih jenis cadangan, dan melewati judul yang sudah ada sebelum ada yang ditulis. **Fokus** menyembunyikan kedua panel samping dan rel aplikasi; Esc mengembalikannya.

## Status dan alur
Status bab mengisi [[route:flow]], yang mengubah beat jadi bab. Jumlah kata mengisi [[route:stats]].
