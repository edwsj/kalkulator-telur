// Fungsi murni untuk perhitungan dan format. Semua uang dalam rupiah bulat.

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** 150000 -> "150.000" */
export function formatRibuan(n) {
  return fmt.format(Math.trunc(Number(n) || 0));
}

/** 114600 -> "Rp114.600" */
export function formatRupiah(n) {
  return 'Rp' + formatRibuan(n);
}

/** Ubah input bebas menjadi qty bulat >= 0. */
export function parseQty(nilai) {
  const digit = String(nilai ?? '').replace(/\D/g, '');
  if (digit === '') return 0;
  const n = parseInt(digit, 10);
  return Number.isSafeInteger(n) ? n : 0;
}

/** Harga valid: bilangan bulat > 0. Mengembalikan angka, atau null jika tidak valid. */
export function parseHarga(nilai) {
  const s = String(nilai ?? '').trim().replace(/\./g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Hitung total dari daftar SKU dan peta qty.
 * @param {{id:string, harga:number}[]} skus
 * @param {Record<string, number>} qty
 */
export function hitungTotal(skus, qty) {
  let butir = 0;
  let rupiah = 0;
  for (const s of skus) {
    const q = qty[s.id] || 0;
    butir += q;
    rupiah += q * s.harga;
  }
  return { butir, rupiah };
}

/**
 * Status kembalian.
 * @param {number} total
 * @param {number|null} uang  null = belum diisi
 * @returns {{status:'kosong'|'kurang'|'cukup', nilai:number, teks:string}}
 */
export function hitungKembalian(total, uang) {
  if (uang === null || uang === undefined) {
    return { status: 'kosong', nilai: 0, teks: '-' };
  }
  const selisih = uang - total;
  if (selisih < 0) {
    return { status: 'kurang', nilai: -selisih, teks: 'Kurang ' + formatRupiah(-selisih) };
  }
  return { status: 'cukup', nilai: selisih, teks: formatRupiah(selisih) };
}
