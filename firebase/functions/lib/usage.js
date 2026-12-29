// Anonim kullanım sayacı özeti: usage/<YYYY-MM-DD>/<kurulumId> = { v, os, t }
// Masaüstü uygulaması kullanıcı izin verdiyse günde bir kez yazar; burada özetlenir ve eskiler silinir.

const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * usage düğümünün (son N gün) değerinden özet çıkarır.
 * Döner: { today, yesterday, dau, wau, mau, total, os: {darwin: n,…}, versions: {"1.4.0": n,…}, daily: [[gün, n],…] }
 */
function summarizeUsage(usage, nowMs) {
  const days = Object.keys(usage || {}).sort();
  const today = dayStr(nowMs), yesterday = dayStr(nowMs - 86400e3);
  const since = (n) => dayStr(nowMs - (n - 1) * 86400e3);
  const distinct = (fromDay) => {
    const s = new Set();
    for (const d of days) if (d >= fromDay && d <= today) for (const id of Object.keys(usage[d] || {})) s.add(id);
    return s;
  };
  // Her kurulumun en son bildirdiği sürüm ve işletim sistemi (son 30 gün)
  const last = {};
  for (const d of days) if (d >= since(30)) for (const [id, x] of Object.entries(usage[d] || {})) last[id] = x || {};
  const count = (key) => Object.values(last).reduce((m, x) => { const k = String(x[key] || "?"); m[k] = (m[k] || 0) + 1; return m; }, {});
  return {
    today, yesterday,
    dau: Object.keys(usage?.[today] || {}).length,
    dauYesterday: Object.keys(usage?.[yesterday] || {}).length,
    wau: distinct(since(7)).size,
    mau: distinct(since(30)).size,
    total: distinct("0000").size,
    os: count("os"),
    versions: count("v"),
    daily: days.filter((d) => d >= since(14)).map((d) => [d, Object.keys(usage[d] || {}).length]),
  };
}

/** Saklama süresinden eski günlerin anahtarları */
function oldUsageDays(usage, nowMs, keepDays = 90) {
  const cutoff = dayStr(nowMs - keepDays * 86400e3);
  return Object.keys(usage || {}).filter((d) => d < cutoff);
}

module.exports = { summarizeUsage, oldUsageDays, dayStr };
