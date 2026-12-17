// Penyimpanan IndexedDB.
// Data awal diisi SEKALI (ditandai meta.seeded). Update aplikasi tidak pernah
// mengisi ulang data, jadi harga yang diubah pengguna tetap aman.

const NAMA_DB = 'kalkulator-telur';
const VERSI_DB = 1;

const DATA_AWAL = [
  ['Telur Eropa', [1700, 1800, 2000]],
  ['Telur Ayam Kampung', [3000]],
  ['Telur Omega', [2500]],
  ['Telur Bebek Hijau', [3000]],
  ['Telur Bebek Biasa', [3000, 2800]],
];

let dbPromise = null;

export function buatId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function selesai(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaksi dibatalkan'));
  });
}

function bukaDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAMA_DB, VERSI_DB);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      // Migrasi hanya MENAMBAH struktur; tidak pernah menimpa data.
      if (e.oldVersion < 1) {
        db.createObjectStore('jenis', { keyPath: 'id' });
        const sku = db.createObjectStore('sku', { keyPath: 'id' });
        sku.createIndex('jenisId', 'jenisId');
        db.createObjectStore('meta');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database terkunci oleh tab lain'));
  });
  return dbPromise;
}

function isiData(tx, daftar) {
  const sJenis = tx.objectStore('jenis');
  const sSku = tx.objectStore('sku');
  daftar.forEach(([nama, hargaList], i) => {
    const jenisId = buatId();
    sJenis.put({ id: jenisId, nama, urutan: i });
    hargaList.forEach((harga, j) => {
      sSku.put({ id: buatId(), jenisId, harga, urutan: j });
    });
  });
}

/** Buka DB, isi data awal jika belum pernah, lalu kembalikan semua data. */
export async function muatSemua() {
  const db = await bukaDB();
  const tx = db.transaction(['jenis', 'sku', 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  const sudah = await reqP(meta.get('seeded'));
  if (!sudah) {
    isiData(tx, DATA_AWAL);
    meta.put(true, 'seeded');
  }
  const jenis = await reqP(tx.objectStore('jenis').getAll());
  const sku = await reqP(tx.objectStore('sku').getAll());
  const qty = (await reqP(meta.get('qty'))) || {};
  const uang = await reqP(meta.get('uangDiterima'));
  await selesai(tx);
  jenis.sort((a, b) => a.urutan - b.urutan);
  sku.sort((a, b) => a.urutan - b.urutan);
  return { jenis, sku, qty, uang: typeof uang === 'number' ? uang : null };
}

export async function simpanMeta(kunci, nilai) {
  const db = await bukaDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(nilai, kunci);
  return selesai(tx);
}

export async function simpanJenis(jenis) {
  const db = await bukaDB();
  const tx = db.transaction('jenis', 'readwrite');
  tx.objectStore('jenis').put(jenis);
  return selesai(tx);
}

export async function simpanSku(sku) {
  const db = await bukaDB();
  const tx = db.transaction('sku', 'readwrite');
  tx.objectStore('sku').put(sku);
  return selesai(tx);
}

export async function tambahJenisDenganHarga(jenis, sku) {
  const db = await bukaDB();
  const tx = db.transaction(['jenis', 'sku'], 'readwrite');
  tx.objectStore('jenis').put(jenis);
  tx.objectStore('sku').put(sku);
  return selesai(tx);
}

export async function hapusSku(id) {
  const db = await bukaDB();
  const tx = db.transaction('sku', 'readwrite');
  tx.objectStore('sku').delete(id);
  return selesai(tx);
}

export async function hapusJenis(jenisId, skuIds) {
  const db = await bukaDB();
  const tx = db.transaction(['jenis', 'sku'], 'readwrite');
  tx.objectStore('jenis').delete(jenisId);
  const sSku = tx.objectStore('sku');
  skuIds.forEach((id) => sSku.delete(id));
  return selesai(tx);
}

/** Ganti seluruh daftar telur (untuk import). daftar: [nama, [harga...]][] */
export async function gantiSemua(daftar) {
  const db = await bukaDB();
  const tx = db.transaction(['jenis', 'sku', 'meta'], 'readwrite');
  tx.objectStore('jenis').clear();
  tx.objectStore('sku').clear();
  isiData(tx, daftar);
  tx.objectStore('meta').put({}, 'qty');
  tx.objectStore('meta').delete('uangDiterima');
  return selesai(tx);
}

/** Minta browser agar data tidak dihapus otomatis. */
export async function mintaPenyimpananPermanen() {
  if (!navigator.storage || !navigator.storage.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
