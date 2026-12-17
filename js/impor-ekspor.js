// Export / import daftar telur sebagai JSON.

const PENANDA = 'kalkulator-telur';

export function buatEkspor(jenis, sku) {
  return {
    aplikasi: PENANDA,
    versi: 1,
    diekspor: new Date().toISOString(),
    telur: jenis.map((j) => ({
      nama: j.nama,
      harga: sku.filter((s) => s.jenisId === j.id).map((s) => s.harga),
    })),
  };
}

export function namaFileEkspor(tanggal = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `kalkulator-telur-${tanggal.getFullYear()}-${p(tanggal.getMonth() + 1)}-${p(tanggal.getDate())}.json`;
}

/**
 * Validasi isi file import. Mengembalikan [nama, [harga...]][].
 * Melempar Error dengan pesan bahasa Indonesia jika tidak valid.
 */
export function validasiImpor(teks) {
  let data;
  try {
    data = JSON.parse(teks);
  } catch {
    throw new Error('File bukan JSON yang valid.');
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.telur)) {
    throw new Error('Format file tidak dikenali (tidak ada daftar "telur").');
  }
  if (data.telur.length === 0) throw new Error('Daftar telur di file kosong.');

  const namaTerpakai = new Set();
  return data.telur.map((t, i) => {
    const urut = i + 1;
    const nama = typeof t?.nama === 'string' ? t.nama.trim() : '';
    if (!nama) throw new Error(`Telur ke-${urut}: nama kosong.`);
    const kunci = nama.toLowerCase();
    if (namaTerpakai.has(kunci)) throw new Error(`Nama "${nama}" muncul lebih dari sekali.`);
    namaTerpakai.add(kunci);

    if (!Array.isArray(t.harga) || t.harga.length === 0) {
      throw new Error(`${nama}: tidak ada harga.`);
    }
    const hargaSet = new Set();
    t.harga.forEach((h) => {
      if (!Number.isSafeInteger(h) || h <= 0) {
        throw new Error(`${nama}: harga "${h}" harus bilangan bulat lebih dari 0.`);
      }
      if (hargaSet.has(h)) throw new Error(`${nama}: harga ${h} ganda.`);
      hargaSet.add(h);
    });
    return [nama, [...t.harga]];
  });
}
