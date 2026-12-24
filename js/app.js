import {
  formatRibuan, formatRupiah, parseQty, parseHarga, hitungTotal, hitungKembalian, opsiUang,
} from './hitung.js';
import * as db from './db.js';
import { buatEkspor, namaFileEkspor, validasiImpor } from './impor-ekspor.js';

const VERSI_APP = '1.1.0';
const MAKS_DIGIT_UANG = 12;
const MAKS_DIGIT_QTY = 5;

const $ = (sel) => document.querySelector(sel);

const state = {
  jenis: [],
  sku: [],
  qty: {},       // skuId -> qty
  uang: null,    // null = kosong
};

/* ================= Util DOM ================= */

function el(tag, attrs = {}, ...anak) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('data-')) e.setAttribute(k, v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const a of anak) if (a != null) e.append(a);
  return e;
}

function skuDariJenis(jenisId) {
  return state.sku.filter((s) => s.jenisId === jenisId);
}

/* ================= Penyimpanan otomatis ================= */

let timerSimpan = null;
function jadwalSimpan() {
  clearTimeout(timerSimpan);
  timerSimpan = setTimeout(simpanSekarang, 300);
}
function simpanSekarang() {
  clearTimeout(timerSimpan);
  timerSimpan = null;
  const qtyBersih = {};
  for (const [id, q] of Object.entries(state.qty)) if (q > 0) qtyBersih[id] = q;
  db.simpanMeta('qty', qtyBersih).catch(galatSimpan);
  db.simpanMeta('uangDiterima', state.uang).catch(galatSimpan);
}
function galatSimpan(e) {
  console.error(e);
  alert('Gagal menyimpan data: ' + (e && e.message ? e.message : e));
}
addEventListener('pagehide', () => { if (timerSimpan) simpanSekarang(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && timerSimpan) simpanSekarang();
});

/* ================= Dialog ================= */

const dialog = $('#dialog');

/** Dialog konfirmasi. Resolve true/false. */
function tanya({ judul, pesan, ok = 'Ya', batal = 'Batal', bahaya = false }) {
  return new Promise((resolve) => {
    const btnOk = el('button', { type: 'button', class: 'ok' + (bahaya ? ' bahaya' : ''), text: ok });
    const btnBatal = el('button', { type: 'button', text: batal });
    dialog.replaceChildren(
      el('h2', { text: judul }),
      el('p', { text: pesan }),
      el('div', { class: 'tombol-dialog' }, btnBatal, btnOk),
    );
    const tutup = (hasil) => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.close();
      resolve(hasil);
    };
    const onCancel = (e) => { e.preventDefault(); tutup(false); };
    dialog.addEventListener('cancel', onCancel);
    btnOk.onclick = () => tutup(true);
    btnBatal.onclick = () => tutup(false);
    dialog.showModal();
    btnBatal.focus();
  });
}

/**
 * Dialog formulir. fields: [{name, label, value, inputmode}]
 * validasi(nilai) -> pesan galat atau null. Resolve objek nilai atau null.
 */
function formulir({ judul, fields, ok = 'Simpan', validasi }) {
  return new Promise((resolve) => {
    const form = el('form', { noValidate: true });
    const inputs = {};
    for (const f of fields) {
      const id = 'f-' + f.name;
      const input = el('input', {
        id, name: f.name, value: f.value ?? '', autocomplete: 'off',
        inputMode: f.inputmode || 'text', enterKeyHint: 'done', placeholder: f.placeholder || '',
      });
      inputs[f.name] = input;
      form.append(el('label', { htmlFor: id, text: f.label }), input);
    }
    const galat = el('p', { class: 'galat', role: 'alert' });
    const btnOk = el('button', { type: 'submit', class: 'ok', text: ok });
    const btnBatal = el('button', { type: 'button', text: 'Batal' });
    form.append(galat, el('div', { class: 'tombol-dialog' }, btnBatal, btnOk));
    dialog.replaceChildren(el('h2', { text: judul }), form);

    const tutup = (hasil) => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.close();
      resolve(hasil);
    };
    const onCancel = (e) => { e.preventDefault(); tutup(null); };
    dialog.addEventListener('cancel', onCancel);
    btnBatal.onclick = () => tutup(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      const nilai = {};
      for (const [k, input] of Object.entries(inputs)) nilai[k] = input.value;
      const pesan = validasi ? validasi(nilai) : null;
      if (pesan) { galat.textContent = pesan; return; }
      tutup(nilai);
    };
    dialog.showModal();
    const pertama = inputs[fields[0].name];
    pertama.focus();
    pertama.select();
  });
}

function info(judul, pesan) {
  return tanya({ judul, pesan, ok: 'OK', batal: 'Tutup' });
}

/* ================= Navigasi ================= */

function bukaLayar(nama) {
  const hitung = nama === 'hitung';
  $('#layar-hitung').hidden = !hitung;
  $('#layar-daftar').hidden = hitung;
  $('#ringkasan').hidden = !hitung;
  document.body.classList.toggle('tanpa-footer', !hitung);
  $('#tab-hitung').setAttribute('aria-selected', String(hitung));
  $('#tab-daftar').setAttribute('aria-selected', String(!hitung));
  if (hitung) renderHitung(); else renderKelola();
  scrollTo(0, 0);
}
$('#tab-hitung').onclick = () => bukaLayar('hitung');
$('#tab-daftar').onclick = () => bukaLayar('daftar');

/* ================= Layar Hitung ================= */

const daftarHitung = $('#daftar-hitung');

function renderHitung() {
  const frag = document.createDocumentFragment();
  for (const j of state.jenis) {
    const skus = skuDariJenis(j.id);
    if (skus.length === 0) continue;
    const kartu = el('section', { class: 'kartu grup-hitung' }, el('h2', { text: j.nama }));
    for (const s of skus) {
      const q = state.qty[s.id] || 0;
      const input = el('input', {
        type: 'text', inputMode: 'numeric', pattern: '[0-9]*', placeholder: '0',
        value: q > 0 ? String(q) : '', autocomplete: 'off',
        'aria-label': `Jumlah ${j.nama} ${formatRupiah(s.harga)}`,
      });
      input.dataset.id = s.id;
      kartu.append(el('div', { class: 'baris' + (q > 0 ? ' ada' : ''), 'data-id': s.id },
        el('span', { class: 'harga', text: formatRupiah(s.harga) }),
        el('div', { class: 'kontrol' },
          el('button', { type: 'button', class: 'minus', 'aria-label': 'Kurangi', text: '−', 'data-id': s.id }),
          input,
          el('button', { type: 'button', class: 'plus', 'aria-label': 'Tambah', text: '+', 'data-id': s.id }),
        ),
        el('span', { class: 'subtotal', text: formatRupiah(q * s.harga) }),
      ));
    }
    frag.append(kartu);
  }
  if (!frag.childNodes.length) {
    frag.append(el('p', { class: 'kartu', text: 'Belum ada telur. Tambahkan di tab "Daftar Telur".' }));
  }
  daftarHitung.replaceChildren(frag);
  perbaruiAngka();
}

function setQty(id, q, dariInput = false) {
  q = Math.max(0, Math.min(q, 10 ** MAKS_DIGIT_QTY - 1));
  if (q > 0) state.qty[id] = q; else delete state.qty[id];
  const baris = daftarHitung.querySelector(`.baris[data-id="${CSS.escape(id)}"]`);
  if (baris) {
    const s = state.sku.find((x) => x.id === id);
    baris.classList.toggle('ada', q > 0);
    baris.querySelector('.subtotal').textContent = formatRupiah(q * s.harga);
    const input = baris.querySelector('input');
    if (!dariInput) input.value = q > 0 ? String(q) : '';
  }
  perbaruiAngka();
  jadwalSimpan();
}

daftarHitung.addEventListener('click', (e) => {
  const btn = e.target.closest('button.minus, button.plus');
  if (!btn) return;
  const id = btn.dataset.id;
  const q = state.qty[id] || 0;
  setQty(id, btn.classList.contains('plus') ? q + 1 : q - 1);
});

daftarHitung.addEventListener('input', (e) => {
  const input = e.target;
  if (!input.matches('input[data-id]')) return;
  const bersih = input.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, MAKS_DIGIT_QTY);
  if (bersih !== input.value) input.value = bersih;
  setQty(input.dataset.id, parseQty(bersih), true);
});

daftarHitung.addEventListener('focusin', (e) => {
  if (e.target.matches('input[data-id]')) e.target.select();
});
daftarHitung.addEventListener('focusout', (e) => {
  const input = e.target;
  if (!input.matches('input[data-id]')) return;
  if (parseQty(input.value) === 0) input.value = '';
});
daftarHitung.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input[data-id]')) e.target.blur();
});

/* ----- Pembayaran ----- */

function setUang(nilai) {
  state.uang = nilai;
  perbaruiAngka();
  jadwalSimpan();
}

function tekanKunci(k) {
  let s = state.uang === null ? '' : String(state.uang);
  if (k === 'C') s = '';
  else if (k === '⌫') s = s.slice(0, -1);
  else if (k === '000') { if (s !== '' && s !== '0') s += '000'; }
  else if (/^\d$/.test(k)) s = s === '0' ? k : s + k;
  if (s.length > MAKS_DIGIT_UANG) return;
  setUang(s === '' ? null : parseInt(s, 10));
}

$('#pembayaran').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.kunci) tekanKunci(btn.dataset.kunci);
  else if (btn.dataset.isi) setUang(parseInt(btn.dataset.isi, 10));
  else if (btn.id === 'btn-uang-pas') setUang(hitungTotal(state.sku, state.qty).rupiah);
});

// Keyboard fisik (desktop): angka & backspace mengisi Uang Diterima,
// kecuali sedang mengetik di kolom lain.
document.addEventListener('keydown', (e) => {
  if ($('#layar-hitung').hidden || dialog.open) return;
  if (e.target.closest('input, textarea')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) { tekanKunci(e.key); e.preventDefault(); }
  else if (e.key === 'Backspace') { tekanKunci('⌫'); e.preventDefault(); }
  else if (e.key === 'Delete' || e.key === 'Escape') { tekanKunci('C'); }
});

function perbaruiAngka() {
  const { butir, rupiah } = hitungTotal(state.sku, state.qty);
  $('#total-butir').textContent = formatRibuan(butir);
  $('#total-rupiah').textContent = formatRupiah(rupiah);
  $('#bayar-total').textContent = formatRupiah(rupiah);

  const tampil = $('#uang-tampil');
  tampil.textContent = state.uang === null ? '0' : formatRibuan(state.uang);
  tampil.classList.toggle('kosong', state.uang === null);

  const k = hitungKembalian(rupiah, state.uang);
  const kem = $('#kembalian');
  kem.textContent = k.teks;
  kem.className = 'kembalian ' + k.status;

  $('#btn-uang-pas').disabled = rupiah === 0;
  const opsi = opsiUang(rupiah);
  document.querySelectorAll('.opsi-uang').forEach((btn, i) => {
    const ada = opsi[i] !== undefined;
    btn.disabled = !ada;
    btn.textContent = ada ? formatRibuan(opsi[i]) : '-';
    btn.dataset.isi = ada ? String(opsi[i]) : '';
  });
}

$('#btn-ke-bayar').onclick = () => {
  $('#pembayaran').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

$('#btn-reset').onclick = async () => {
  const ok = await tanya({
    judul: 'Reset hitungan?',
    pesan: 'Semua jumlah telur dan uang diterima akan dikosongkan. Harga tidak berubah.',
    ok: 'Reset', bahaya: true,
  });
  if (!ok) return;
  state.qty = {};
  state.uang = null;
  simpanSekarang();
  renderHitung();
  scrollTo(0, 0);
};

/* ================= Layar Daftar Telur ================= */

const daftarKelola = $('#daftar-kelola');

function renderKelola() {
  const frag = document.createDocumentFragment();
  for (const j of state.jenis) {
    const kartu = el('section', { class: 'kartu' },
      el('div', { class: 'kelola-kepala' },
        el('h2', { text: j.nama }),
        el('div', { class: 'aksi' },
          el('button', { type: 'button', text: 'Ubah', 'data-aksi': 'ubah-jenis', 'data-id': j.id }),
          el('button', { type: 'button', class: 'btn-bahaya', text: 'Hapus', 'data-aksi': 'hapus-jenis', 'data-id': j.id }),
        ),
      ),
    );
    for (const s of skuDariJenis(j.id)) {
      kartu.append(el('div', { class: 'kelola-harga' },
        el('span', { text: formatRupiah(s.harga) }),
        el('div', { class: 'aksi' },
          el('button', { type: 'button', text: 'Ubah', 'data-aksi': 'ubah-harga', 'data-id': s.id }),
          el('button', { type: 'button', class: 'btn-bahaya', text: 'Hapus', 'data-aksi': 'hapus-harga', 'data-id': s.id }),
        ),
      ));
    }
    kartu.append(el('button', {
      type: 'button', class: 'btn-tambah-harga', text: '+ Tambah harga', 'data-aksi': 'tambah-harga', 'data-id': j.id,
    }));
    frag.append(kartu);
  }
  if (!state.jenis.length) frag.append(el('p', { class: 'kartu', text: 'Daftar telur kosong.' }));
  daftarKelola.replaceChildren(frag);
}

function cekNamaJenis(nama, kecualiId = null) {
  const n = nama.trim();
  if (!n) return 'Nama wajib diisi.';
  if (n.length > 60) return 'Nama terlalu panjang (maks. 60 huruf).';
  const ada = state.jenis.some((j) => j.id !== kecualiId && j.nama.toLowerCase() === n.toLowerCase());
  return ada ? `"${n}" sudah ada.` : null;
}

function cekHarga(teks, jenisId, kecualiSkuId = null) {
  const h = parseHarga(teks);
  if (h === null) return 'Harga wajib bilangan bulat lebih dari 0.';
  if (h >= 10 ** 9) return 'Harga terlalu besar.';
  const ganda = state.sku.some((s) => s.jenisId === jenisId && s.id !== kecualiSkuId && s.harga === h);
  return ganda ? `Harga ${formatRupiah(h)} sudah ada untuk jenis ini.` : null;
}

const urutanBerikut = (list) => list.reduce((m, x) => Math.max(m, x.urutan), -1) + 1;

$('#btn-tambah-jenis').onclick = async () => {
  const hasil = await formulir({
    judul: 'Tambah jenis telur',
    fields: [
      { name: 'nama', label: 'Nama jenis', placeholder: 'contoh: Telur Puyuh' },
      { name: 'harga', label: 'Harga per butir (Rp)', inputmode: 'numeric' },
    ],
    validasi: (v) => cekNamaJenis(v.nama) || cekHarga(v.harga, null),
  });
  if (!hasil) return;
  const jenis = { id: db.buatId(), nama: hasil.nama.trim(), urutan: urutanBerikut(state.jenis) };
  const sku = { id: db.buatId(), jenisId: jenis.id, harga: parseHarga(hasil.harga), urutan: 0 };
  try {
    await db.tambahJenisDenganHarga(jenis, sku);
    state.jenis.push(jenis);
    state.sku.push(sku);
    renderKelola();
  } catch (e) { galatSimpan(e); }
};

daftarKelola.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-aksi]');
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    switch (btn.dataset.aksi) {
      case 'ubah-jenis': await ubahJenis(id); break;
      case 'hapus-jenis': await hapusJenis(id); break;
      case 'tambah-harga': await tambahHarga(id); break;
      case 'ubah-harga': await ubahHarga(id); break;
      case 'hapus-harga': await hapusHarga(id); break;
    }
  } catch (err) { galatSimpan(err); }
});

async function ubahJenis(id) {
  const j = state.jenis.find((x) => x.id === id);
  const hasil = await formulir({
    judul: 'Ubah nama jenis',
    fields: [{ name: 'nama', label: 'Nama jenis', value: j.nama }],
    validasi: (v) => cekNamaJenis(v.nama, id),
  });
  if (!hasil) return;
  const baru = { ...j, nama: hasil.nama.trim() };
  await db.simpanJenis(baru);
  Object.assign(j, baru);
  renderKelola();
}

async function hapusJenis(id) {
  const j = state.jenis.find((x) => x.id === id);
  const skus = skuDariJenis(id);
  const ok = await tanya({
    judul: 'Hapus jenis?',
    pesan: `"${j.nama}" beserta ${skus.length} harganya akan dihapus.`,
    ok: 'Hapus', bahaya: true,
  });
  if (!ok) return;
  await db.hapusJenis(id, skus.map((s) => s.id));
  state.jenis = state.jenis.filter((x) => x.id !== id);
  state.sku = state.sku.filter((s) => s.jenisId !== id);
  skus.forEach((s) => delete state.qty[s.id]);
  simpanSekarang();
  renderKelola();
}

async function tambahHarga(jenisId) {
  const j = state.jenis.find((x) => x.id === jenisId);
  const hasil = await formulir({
    judul: `Tambah harga — ${j.nama}`,
    fields: [{ name: 'harga', label: 'Harga per butir (Rp)', inputmode: 'numeric' }],
    validasi: (v) => cekHarga(v.harga, jenisId),
  });
  if (!hasil) return;
  const sku = { id: db.buatId(), jenisId, harga: parseHarga(hasil.harga), urutan: urutanBerikut(skuDariJenis(jenisId)) };
  await db.simpanSku(sku);
  state.sku.push(sku);
  renderKelola();
}

async function ubahHarga(id) {
  const s = state.sku.find((x) => x.id === id);
  const j = state.jenis.find((x) => x.id === s.jenisId);
  const hasil = await formulir({
    judul: `Ubah harga — ${j.nama}`,
    fields: [{ name: 'harga', label: 'Harga per butir (Rp)', value: String(s.harga), inputmode: 'numeric' }],
    validasi: (v) => cekHarga(v.harga, s.jenisId, id),
  });
  if (!hasil) return;
  const baru = { ...s, harga: parseHarga(hasil.harga) };
  await db.simpanSku(baru);
  Object.assign(s, baru);
  renderKelola();
}

async function hapusHarga(id) {
  const s = state.sku.find((x) => x.id === id);
  const j = state.jenis.find((x) => x.id === s.jenisId);
  const terakhir = skuDariJenis(j.id).length === 1;
  if (terakhir) {
    const ok = await tanya({
      judul: 'Hapus harga terakhir?',
      pesan: `${formatRupiah(s.harga)} adalah harga terakhir "${j.nama}". Jenis ini akan ikut dihapus.`,
      ok: 'Hapus', bahaya: true,
    });
    if (!ok) return;
    await db.hapusJenis(j.id, [id]);
    state.jenis = state.jenis.filter((x) => x.id !== j.id);
  } else {
    const ok = await tanya({
      judul: 'Hapus harga?',
      pesan: `Harga ${formatRupiah(s.harga)} untuk "${j.nama}" akan dihapus.`,
      ok: 'Hapus', bahaya: true,
    });
    if (!ok) return;
    await db.hapusSku(id);
  }
  state.sku = state.sku.filter((x) => x.id !== id);
  delete state.qty[id];
  simpanSekarang();
  renderKelola();
}

/* ----- Export / Import ----- */

$('#btn-ekspor').onclick = () => {
  const data = buatEkspor(state.jenis, state.sku);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: namaFileEkspor() });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const fileImpor = $('#file-impor');
$('#btn-impor').onclick = () => { fileImpor.value = ''; fileImpor.click(); };
fileImpor.onchange = async () => {
  const file = fileImpor.files && fileImpor.files[0];
  if (!file) return;
  let daftar;
  try {
    if (file.size > 1024 * 1024) throw new Error('File terlalu besar.');
    daftar = validasiImpor(await file.text());
  } catch (e) {
    await info('Import gagal', e.message);
    return;
  }
  const jmlHarga = daftar.reduce((n, [, h]) => n + h.length, 0);
  const ok = await tanya({
    judul: 'Ganti daftar telur?',
    pesan: `File berisi ${daftar.length} jenis dan ${jmlHarga} harga. Daftar sekarang akan DIGANTI seluruhnya, dan hitungan yang sedang diisi dikosongkan.`,
    ok: 'Ganti', bahaya: true,
  });
  if (!ok) return;
  try {
    await db.gantiSemua(daftar);
    Object.assign(state, await db.muatSemua());
    renderKelola();
    await info('Import berhasil', `${daftar.length} jenis dan ${jmlHarga} harga dimuat.`);
  } catch (e) { galatSimpan(e); }
};

/* ================= Service worker & update ================= */

function tampilkanBannerUpdate(reg) {
  const banner = $('#banner-update');
  banner.hidden = false;
  $('#btn-muat-ulang').onclick = () => {
    if (timerSimpan) simpanSekarang();
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
    else location.reload();
  };
}

async function daftarkanSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    let sudahReload = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (sudahReload) return;
      sudahReload = true;
      location.reload();
    });
    // Saat pertama install tidak ada controller → tidak perlu reload.
    const adaController = () => !!navigator.serviceWorker.controller;
    if (reg.waiting && adaController()) tampilkanBannerUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && adaController()) tampilkanBannerUpdate(reg);
      });
    });
    // Cek update saat aplikasi dibuka kembali.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  } catch (e) {
    console.warn('Service worker gagal didaftarkan:', e);
  }
}

/* ================= Mulai ================= */

async function mulai() {
  $('#versi-app').textContent = 'Versi ' + VERSI_APP;
  try {
    Object.assign(state, await db.muatSemua());
  } catch (e) {
    console.error(e);
    daftarHitung.replaceChildren(el('p', { class: 'kartu', text: 'Gagal membuka penyimpanan: ' + e.message }));
    return;
  }
  // Buang qty milik SKU yang sudah tidak ada.
  const ids = new Set(state.sku.map((s) => s.id));
  for (const id of Object.keys(state.qty)) if (!ids.has(id)) delete state.qty[id];

  bukaLayar('hitung');

  const persist = await db.mintaPenyimpananPermanen();
  $('#status-simpan').textContent = persist === true
    ? 'Penyimpanan permanen: aktif.'
    : persist === false
      ? 'Penyimpanan permanen: belum diizinkan browser. Pasang aplikasi ke layar utama agar data lebih aman, dan rutin Export.'
      : 'Penyimpanan permanen: tidak didukung browser ini.';
}

mulai();
daftarkanSW();
