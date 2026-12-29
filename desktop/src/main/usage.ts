// Anonim kullanım sayacı: kaç kişinin uygulamayı kullandığını görmek için.
// Yalnızca kullanıcı izin verdiyse (usageStats === true) günde bir kez şunu yazar:
//   usage/<YYYY-MM-DD>/<rastgele kurulum kimliği> = { v: sürüm, os: işletim sistemi, t: sunucu zamanı }
// E-posta, IP, okunan haberler ya da başka bir bilgi gönderilmez. Kimlik rastgeledir, kişiyle ilişkisi yoktur.
import crypto from "crypto";
import { app, net } from "electron";
import { FAKE_DATA_FILE, FIREBASE } from "./config";
import * as settings from "./settings";

const today = () => new Date().toISOString().slice(0, 10);   // UTC gün
const ID_RE = /^[a-z0-9]{16,32}$/;

function installId(): string {
  const s = settings.load();
  if (s.installId && ID_RE.test(s.installId)) return s.installId;
  const id = crypto.randomBytes(12).toString("hex");          // 24 karakter
  settings.save({ installId: id });
  return id;
}

let busy = false;
export async function ping(): Promise<void> {
  const s = settings.load();
  // Geliştirme / test modunda sayılmaz
  if (s.usageStats !== true || busy || FAKE_DATA_FILE || !app.isPackaged) return;
  const day = today();
  if (s.lastUsagePing === day) return;
  busy = true;
  try {
    const r = await net.fetch(`${FIREBASE.databaseURL}/usage/${day}/${installId()}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ v: app.getVersion(), os: process.platform, t: { ".sv": "timestamp" } }),
    });
    // 401/403: o gün için kayıt zaten var (kurallar üzerine yazmaya izin vermez) — sayılmış demektir
    if (r.ok || r.status === 401 || r.status === 403) settings.save({ lastUsagePing: day });
  } catch { /* çevrimdışı: sonra yeniden denenir */ }
  finally { busy = false; }
}

export function start(): void {
  setTimeout(() => void ping(), 30_000);
  setInterval(() => void ping(), 3 * 3600_000);   // gün dönümünü yakalamak için
}
