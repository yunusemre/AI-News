import { useCallback, useEffect, useRef, useState } from "react";

// Sesli okuma: sistemin kendi sesleriyle (macOS / Windows) paragraf paragraf okur, okunan paragrafı vurgular.
// Ek bir servis ya da maliyet yok; Türkçe ses işletim sisteminde kuruluysa Türkçe okur.

const BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dd, dt";
const RATES = [0.9, 1, 1.15, 1.3, 1.5];
const RATE_KEY = "aih:ttsRate";

interface Props {
  /** Okunacak makale gövdesi */
  root: () => HTMLElement | null;
  /** "tr": Türkçe ses; "en": İngilizce ses */
  lang: "tr" | "en";
  /** Çift dilli görünümde yalnızca Türkçe satırlar (.bi-tr) okunur */
  biOnly?: boolean;
  /** Değişince (dil / metin) okuma durur */
  resetKey: string;
}

/** Uzun paragrafları cümle sınırından ~280 karakterlik parçalara böl (bazı sesler uzun metinde takılıyor) */
function chunks(text: string): string[] {
  const parts = text.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || [text];
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + p).length > 280 && cur) { out.push(cur.trim()); cur = ""; }
    cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function pickVoice(lang: "tr" | "en"): SpeechSynthesisVoice | null {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
  return vs.find((v) => v.localService && v.default) || vs.find((v) => v.localService) || vs[0] || null;
}

export default function ListenButton({ root, lang, biOnly, resetKey }: Props) {
  const [status, setStatus] = useState<"idle" | "playing" | "paused">("idle");
  const [rate, setRate] = useState(() => Number(localStorage.getItem(RATE_KEY)) || 1);
  const [noVoice, setNoVoice] = useState(false);
  const run = useRef(0);             // her başlatmada artar; eski olaylar yok sayılır
  const queue = useRef<{ el: HTMLElement; text: string }[]>([]);
  const pos = useRef(0);
  const current = useRef<HTMLElement | null>(null);

  const highlight = (el: HTMLElement | null) => {
    if (current.current === el) return;
    current.current?.classList.remove("tts-on");
    current.current = el;
    if (el) { el.classList.add("tts-on"); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  };

  const stop = useCallback(() => {
    run.current++;
    speechSynthesis.cancel();
    highlight(null);
    setStatus("idle");
  }, []);

  const speakFrom = useCallback((i: number, r: number) => {
    const myRun = run.current;
    if (i >= queue.current.length) { stop(); return; }
    pos.current = i;
    const item = queue.current[i];
    highlight(item.el);
    const u = new SpeechSynthesisUtterance(item.text);
    u.lang = lang === "tr" ? "tr-TR" : "en-US";
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = r;
    u.onend = () => { if (run.current === myRun) speakFrom(i + 1, r); };
    u.onerror = (e) => { if (run.current === myRun && e.error !== "interrupted" && e.error !== "canceled") speakFrom(i + 1, r); };
    speechSynthesis.speak(u);
  }, [lang, stop]);

  const play = () => {
    const el = root();
    if (!el) return;
    const blocks = biOnly
      ? [...el.querySelectorAll<HTMLElement>(".bi-tr")]
      : [...el.querySelectorAll<HTMLElement>(BLOCKS)].filter((b) => !b.querySelector(BLOCKS) && !b.closest(".bi-tr") && !b.classList.contains("bi-tr"));
    queue.current = blocks.flatMap((b) => {
      // Çift dilli görünümde paragrafın içindeki Türkçe satırı orijinal okumaya katma
      const text = (biOnly ? b.textContent : [...b.childNodes].filter((n) => !(n instanceof HTMLElement && n.classList.contains("bi-tr"))).map((n) => n.textContent).join(""))?.replace(/\s+/g, " ").trim() || "";
      return text.length > 1 ? chunks(text).map((t) => ({ el: b, text: t })) : [];
    });
    if (!queue.current.length) return;
    setNoVoice(!pickVoice(lang));
    run.current++;
    speechSynthesis.cancel();
    setStatus("playing");
    speakFrom(0, rate);
  };

  const pause = () => { speechSynthesis.pause(); setStatus("paused"); };
  const resume = () => { speechSynthesis.resume(); setStatus("playing"); };
  const changeRate = (r: number) => {
    setRate(r);
    localStorage.setItem(RATE_KEY, String(r));
    if (status === "playing") { run.current++; speechSynthesis.cancel(); speakFrom(pos.current, r); }   // yeni hızla aynı yerden devam
  };

  // Sesler bazen geç yüklenir
  useEffect(() => { const f = () => setNoVoice((nv) => nv && !pickVoice(lang)); speechSynthesis.addEventListener("voiceschanged", f); return () => speechSynthesis.removeEventListener("voiceschanged", f); }, [lang]);
  // Dil / metin değişince ya da ekrandan çıkınca dur
  useEffect(() => stop, [resetKey, stop]);

  if (typeof speechSynthesis === "undefined") return null;
  const voiceHint = lang === "tr"
    ? "Bu bilgisayarda Türkçe ses yok, varsayılan ses kullanılıyor. macOS: Sistem Ayarları → Erişilebilirlik → Sesli İçerik → Sistem sesi → Ses Yönet → Türkçe (Yelda). Windows: Ayarlar → Saat ve dil → Konuşma → Ses ekle → Türkçe."
    : "";

  return (
    <span className="tts">
      {status === "idle" && <button className="btn" onClick={play} title={`Makaleyi sesli dinle (${lang === "tr" ? "Türkçe" : "İngilizce"})`}>🔊 Dinle</button>}
      {status === "playing" && <button className="btn on" onClick={pause} title="Duraklat">⏸</button>}
      {status === "paused" && <button className="btn on" onClick={resume} title="Devam et">▶</button>}
      {status !== "idle" && <button className="btn" onClick={stop} title="Durdur">■</button>}
      {status !== "idle" && (
        <select value={rate} onChange={(e) => changeRate(Number(e.target.value))} title="Okuma hızı">
          {RATES.map((r) => <option key={r} value={r}>{String(r).replace(".", ",")}×</option>)}
        </select>
      )}
      {status !== "idle" && noVoice && voiceHint && <span className="muted small" title={voiceHint}>⚠︎ Türkçe ses yok</span>}
    </span>
  );
}
