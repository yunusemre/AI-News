import { useEffect, useState } from "react";

/** İlgi alanı seçiminden sonra bir kez sorulur: anonim kullanım sayacına izin. Cevap Ayarlar'dan değiştirilebilir. */
export default function UsageConsent() {
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      const s = await window.api.getSettings();
      if (stop) return;
      setAsk(s.onboarded && s.usageStats === null);
      if (!s.onboarded) setTimeout(check, 3000);   // ilk açılış: ilgi alanı seçimi bitince sor
    };
    void check();
    return () => { stop = true; };
  }, []);

  if (!ask) return null;
  const answer = async (v: boolean) => { setAsk(false); await window.api.setSettings({ usageStats: v }); };

  return (
    <div className="update-bar">
      <span>📊 Kaç kişinin News'i kullandığını <b>anonim olarak</b> sayabilir miyiz? <span className="muted">Sadece rastgele bir kimlik, sürüm ve işletim sistemi gönderilir; kim olduğun ya da ne okuduğun değil.</span></span>
      <span style={{ flex: 1 }} />
      <button className="link-btn" onClick={() => answer(false)}>Hayır</button>
      <button className="btn primary" onClick={() => answer(true)}>Olur</button>
    </div>
  );
}
