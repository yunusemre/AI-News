// Paylaşım taslakları: LinkedIn gönderisi ve blog (Markdown) taslağı.
// Yapay zekâ kullanmaz; haberin Türkçe başlığı, özeti ve kullanıcının notlarından üretilir.
import type { SharePayload } from "./types";

// Kategoriye göre LinkedIn etiketleri
const CAT_TAGS: Record<string, string[]> = {
  lab: ["YapayZeka", "AI"], general: ["YapayZeka", "Teknoloji"], learn: ["YapayZeka", "Öğrenme"],
  dev: ["YazılımGeliştirme", "AI"], insight: ["Teknoloji", "Gelecek"], venture: ["Girişim", "Yatırım"],
  backend: ["Backend", "YazılımMimarisi"], frontend: ["Frontend", "WebGeliştirme"], devops: ["DevOps", "Cloud"],
  mobile: ["MobilGeliştirme", "ReactNative"], sql: ["Veritabanı", "SQL"], analyst: ["ÜrünYönetimi", "İşAnalizi"],
  qa: ["YazılımTesti", "QA"],
};

// Başlıkta geçerse etiket olarak eklenen bilinen isimler
const KNOWN: [RegExp, string][] = [
  [/\bopenai\b/i, "OpenAI"], [/\bchatgpt\b/i, "ChatGPT"], [/\banthropic\b/i, "Anthropic"], [/\bclaude\b/i, "Claude"],
  [/\bgemini\b/i, "Gemini"], [/\bgoogle\b/i, "Google"], [/\bmicrosoft\b/i, "Microsoft"], [/\bcopilot\b/i, "Copilot"],
  [/\bnvidia\b/i, "NVIDIA"], [/\bmeta\b/i, "Meta"], [/\bllama\b/i, "Llama"], [/\bmistral\b/i, "Mistral"],
  [/\bdeepseek\b/i, "DeepSeek"], [/\bhugging ?face\b/i, "HuggingFace"], [/\bmcp\b|model context protocol/i, "MCP"],
  [/\bagents?\b|\bagentic\b/i, "AIAgents"], [/\bllms?\b/i, "LLM"], [/\brag\b/i, "RAG"], [/\bopen[- ]source\b/i, "OpenSource"],
  [/\bkubernetes\b|\bk8s\b/i, "Kubernetes"], [/\bdocker\b/i, "Docker"], [/\breact native\b/i, "ReactNative"],
  [/\breact\b/i, "React"], [/\bexpo\b/i, "Expo"], [/\btypescript\b/i, "TypeScript"], [/\.net\b|\bdotnet\b|\bc#/i, "dotnet"],
  [/\bpostgres(ql)?\b/i, "PostgreSQL"], [/\bredis\b/i, "Redis"], [/\brust\b/i, "Rust"], [/\bpython\b/i, "Python"],
  [/\bgithub\b/i, "GitHub"], [/\bcursor\b/i, "Cursor"], [/\bsecurity\b|\bvulnerab/i, "Sibergüvenlik"],
];

export interface ShareInput extends SharePayload {
  cat?: string;
  cats?: string[];
  titleOrig?: string;
}

/** En fazla 5 etiket: başlıktaki bilinen isimler önce, sonra kategori etiketleri */
export function shareTags(p: ShareInput, max = 5): string[] {
  const text = `${p.titleOrig || ""} ${p.title || ""}`;
  const out: string[] = [];
  for (const [re, tag] of KNOWN) if (re.test(text) && !out.includes(tag)) out.push(tag);
  for (const c of [p.cat, ...(p.cats || [])]) for (const t of CAT_TAGS[c || ""] || []) if (!out.includes(t)) out.push(t);
  if (!out.length) out.push("Teknoloji");
  // "React" ile "ReactNative" ikisi birden olmasın
  return out.filter((t, _i, a) => !(t === "React" && a.includes("ReactNative"))).slice(0, max);
}

const clean = (s?: string) => String(s || "").replace(/\s+/g, " ").trim();
const sentence = (s: string) => (s && !/[.!?…]$/.test(s) ? s + "." : s);

/** LinkedIn gönderisi (Türkçe). Notlar varsa "öne çıkanlar" olarak eklenir. */
export function linkedinDraft(p: ShareInput): string {
  const title = clean(p.title) || p.url;
  const desc = sentence(clean(p.desc));
  const notes = (p.notes || []).map(clean).filter(Boolean).slice(0, 3);
  const lines = [title, ""];
  if (desc) lines.push(desc, "");
  if (notes.length) lines.push("Öne çıkanlar:", ...notes.map((n) => `• ${n.length > 220 ? n.slice(0, 217).replace(/\s+\S*$/, "") + "…" : n}`), "");
  lines.push("Siz bu konuda ne düşünüyorsunuz?", "");
  lines.push(`🔗 ${p.source ? `${clean(p.source)}: ` : ""}${p.url}`, "");
  lines.push(shareTags(p).map((t) => `#${t}`).join(" "));
  return lines.join("\n");
}

/** Blog / not taslağı (Markdown) */
export function blogDraft(p: ShareInput): string {
  const title = clean(p.title) || p.url;
  const desc = sentence(clean(p.desc));
  const notes = (p.notes || []).map(clean).filter(Boolean);
  const out = [`## ${title}`, ""];
  if (p.titleOrig && clean(p.titleOrig) !== title) out.push(`*${clean(p.titleOrig)}*`, "");
  if (desc) out.push(desc, "");
  if (notes.length) out.push("### Notlarım", "", ...notes.flatMap((n) => [`> ${n}`, ""]));
  out.push(`Kaynak: [${clean(p.source) || new URL(p.url).hostname}](${p.url})`, "");
  out.push(`Etiketler: ${shareTags(p).join(", ")}`);
  return out.join("\n");
}
