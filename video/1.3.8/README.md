# Kertomus 1.3.8 — Video pack

Empat potongan dari satu rekaman layar Kertomus 1.3.8 (tema terang), plus cover, musik orisinal, salinan web untuk GitHub Pages, dan file YouTube untuk masing-masing video. Semua video memakai musik latar orisinal dan captions yang sudah tertanam di gambar.

## Daftar file

| File | Isi | Spesifikasi | Cover | Info YouTube |
| --- | --- | --- | --- | --- |
| `kertomus-1.3.8-trailer-30s.mp4` | Trailer 30 detik, captions English | 1920×1080, 30 fps, 30.0 s, 4.9 MB, H.264 + AAC stereo 48 kHz | `cover-trailer-30s.png` (1280×720, 417 KB) | `youtube-trailer-30s.md` |
| `kertomus-1.3.8-trailer-30s-id.mp4` | Trailer 30 detik, captions Bahasa Indonesia | 1920×1080, 30 fps, 30.0 s, 5.0 MB, H.264 + AAC stereo 48 kHz | `cover-trailer-30s-id.png` (1280×720, 416 KB) | `youtube-trailer-30s-id.md` |
| `kertomus-1.3.8-short-30s.mp4` | Shorts vertikal 30 detik, captions English | 1080×1920, 30 fps, 30.0 s, 3.6 MB, H.264 + AAC stereo 48 kHz | `cover-short-30s.png` (1080×1920, 313 KB) | `youtube-short-30s.md` |
| `kertomus-1.3.8-demo-90s.mp4` | Demo 90 detik, 8 chapters, captions English | 1920×1080, 30 fps, 90.0 s, 15.6 MB, H.264 + AAC stereo 48 kHz | `cover-demo-90s.png` (1280×720, 452 KB) | `youtube-demo-90s.md` |

Skrip pembangun: `build.mjs`. Musik: `music.mjs`.

## Musik latar (orisinal, bebas hak cipta)

- Semua video memakai satu skor orisinal yang disintesis langsung oleh `music.mjs`: pad hangat, piano felt, bass, kick pelan, shaker, dan reverb. Tidak ada sampel, tidak ada rekaman pihak ketiga, dan tidak ada library musik berbayar.
- Skor ini bagian dari repo dengan lisensi MIT yang sama seperti Kertomus. Tidak perlu kredit atau atribusi saat upload. Aman untuk YouTube Content ID karena tidak ada rekaman lain yang identik; kalau ada klaim otomatis, ajukan banding dengan menyebut `video/1.3.8/music.mjs`.
- File musik terpisah: `music-30s.mp3` (587 KB) dan `music-90s.mp3` (1.7 MB), MP3 stereo 160 kbps, 48 kHz, -16 LUFS, dengan fade in/out. Bisa dipakai ulang untuk klip lain.
- Loudness master: -16 LUFS integrated, true peak -1.5 dBTP. Audio di-encode AAC 192 kbps di master dan 128 kbps di salinan web.
- Untuk mengubah musik: edit `music.mjs`, lalu jalankan `node video/1.3.8/build.mjs --remux` (hanya meng-encode ulang audio; video disalin).

## Salinan web untuk GitHub Pages (`docs/`)

Run penuh `build.mjs` membuat salinan ringan untuk README dan situs:

| File di `docs/` | Dari | Ukuran |
| --- | --- | --- |
| `kertomus-1.3.8-trailer-720.mp4` + `kertomus-1.3.8-trailer-poster.jpg` | trailer EN | 2.0 MB + 142 KB |
| `kertomus-1.3.8-trailer-id-720.mp4` + `kertomus-1.3.8-trailer-id-poster.jpg` | trailer ID | 2.0 MB + 141 KB |
| `kertomus-1.3.8-demo-720.mp4` + `kertomus-1.3.8-demo-poster.jpg` | demo 90 detik | 6.0 MB + 155 KB |
| `kertomus-1.3.8-short-540.mp4` + `kertomus-1.3.8-short-poster.jpg` | Shorts | 1.2 MB + 67 KB |

README root dan kedua landing page (`docs/index.html` dan `docs/id/index.html`) memutar trailer 30 detik sesuai bahasa halaman, lalu menautkan demo 90 detik, trailer bahasa lain, dan Shorts.

## Isi tiap video

**Trailer 30 detik (EN + ID)** — 8 shot + end card:
1. 0:00 Hook: "Write a novel with AI. Then take the slop out."
2. 0:03 Writing: sepuluh aksi paragraf + AI editor
3. 0:06 AI Slop score 15/100 + exact hits
4. 0:10 Text Dump
5. 0:14 Story Bible Map
6. 0:18 Agent membaca bab dengan tools
7. 0:20 Agent answer: Thought for 10.4s, Tools used 2, Slop 31
8. 0:23 AI Providers: 11 API providers + Free & local (Ollama, LM Studio)
9. 0:26 End card

**Shorts 30 detik** — 8 beat + end card, 9:16, 9 caption beats (0:00, 0:03, 0:06, 0:10, 0:15, 0:18, 0:20, 0:23, 0:27 end card).

**Demo 90 detik** — 8 chapters (semua ≥ 10 detik, format chapters YouTube valid):
`0:00` Writing & the AI editor · `0:12` AI Slop score & De-slop · `0:23` Text Dump · `0:33` Story Bible Map · `0:44` Model Combos & AI Providers · `0:55` Chapters, Revision Desk & Statistics · `1:07` Agent with tools · `1:20` Local-first & free (sampai 1:30, termasuk end card 1:24–1:30).

## Cara pakai

1. Buka file `youtube-*.md` sesuai video. Di dalamnya ada judul, deskripsi, tags, setting YouTube Studio, pinned comment, dan daftar yang harus diisi manual.
2. Upload MP4, tempel teks, unggah cover PNG sebagai thumbnail.
3. Musik orisinal sudah ada di dalam MP4. Jangan menambah musik lain dari YouTube Audio Library.
4. Untuk Product Hunt: field video Product Hunt hanya menerima link YouTube atau Loom. Trailer 30 detik sudah cocok untuk itu; cover dan Shorts juga bisa dipakai di galeri. Halaman launch Product Hunt sudah live, jadi tambahkan link video setelah video YouTube tayang.

## Yang sudah diamankan

- Sidebar (nama project dan obrolan pribadi) dipotong di semua shot; crop dimulai dari x ≥ 424.
- Nama model lokal di chip aplikasi disamarkan dengan blur (delogo) di shot Writing/Actions dan Agent.
- Rekaman memakai project milik pembuat: "A Billionaire man" (prosa Bahasa Indonesia) terlihat di dalam aplikasi. Ini bukan data pengguna lain.
- Hanya rekaman yang dipakai; tidak ada screenshot rilis tema gelap.
- Captions memakai istilah yang sesuai rekaman: "word diff" dan "Replace paragraph, Insert after, or Copy" (rekaman memperlihatkan aksi otomatis, bukan klik pada Replace).

## Membangun ulang

Butuh Node, ffmpeg/ffprobe dengan libass dan libmp3lame, font Windows Georgia dan Segoe UI, dan rekaman sumber `2027-01-02 08-05-09.mp4` di root repo.

```bash
node video/1.3.8/build.mjs
```

Opsi: `--only=trailer|trailer-id|short|demo` untuk satu video, `--remux` untuk encode ulang musik saja ke master yang sudah ada, `--keep-work` untuk menyimpan folder sementara `.work/`. Tanpa `--keep-work`, folder `.work/` dihapus otomatis. Run penuh (tanpa `--only`) juga memperbarui `music-*.mp3`, cover, dan salinan web di `docs/`.
