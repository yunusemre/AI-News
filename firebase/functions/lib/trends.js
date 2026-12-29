// Trend radarı: takip edilen terimlerin bu hafta ve geçen hafta kaç haberde geçtiğini sayar.
// Uygulamada yalnızca son 400 haber olduğu için hesap toplayıcıda (son 14 günün tüm haberleri) yapılır
// ve meta/trends'e yazılır.

// [görünen ad, eşleşme] — başlık + açıklamada (orijinal dil) aranır, her haberde bir kez sayılır
const TERMS = [
  // Şirketler / laboratuvarlar
  ["OpenAI", /\bopenai\b/], ["Anthropic", /\banthropic\b/], ["Google", /\bgoogle\b|\bdeepmind\b/], ["Microsoft", /\bmicrosoft\b/],
  ["Meta", /\bmeta\b(?![- ]?(data|learning))/], ["NVIDIA", /\bnvidia\b/], ["Apple", /\bapple\b/], ["Amazon / AWS", /\bamazon\b|\baws\b/],
  ["xAI / Grok", /\bxai\b|\bgrok\b/], ["Mistral", /\bmistral\b/], ["DeepSeek", /\bdeepseek\b/], ["Alibaba / Qwen", /\bqwen\b|\balibaba\b/],
  ["Hugging Face", /\bhugging ?face\b/], ["Perplexity", /\bperplexity\b/], ["Cursor", /\bcursor\b/], ["GitHub", /\bgithub\b/],
  // Modeller / ürünler
  ["ChatGPT", /\bchatgpt\b/], ["GPT", /\bgpt-?\d/], ["Claude", /\bclaude\b/], ["Gemini", /\bgemini\b/], ["Llama", /\bllama\b/],
  ["Copilot", /\bcopilot\b/], ["Sora / video üretimi", /\bsora\b|\bveo\b|\bvideo generation\b/], ["Codex", /\bcodex\b/],
  // Kavramlar
  ["Ajanlar (agents)", /\bagents?\b|\bagentic\b/], ["MCP", /\bmcp\b|model context protocol/], ["RAG", /\brag\b|retrieval[- ]augmented/],
  ["LLM", /\bllms?\b|large language model/], ["Açık kaynak", /\bopen[- ]?(source|weights?)\b/], ["Akıl yürütme (reasoning)", /\breasoning\b/],
  ["Vibe coding", /\bvibe[- ]?cod/], ["Kodlama asistanları", /\bcoding (agent|assistant)s?\b|\bai cod(ing|er)\b/],
  ["Güvenlik / açıklar", /\bvulnerab\w*|\bsecurity\b|\bcve-\d|\bprompt injection\b|\bbreach\b/],
  ["Regülasyon", /\bregulat\w*|\bai act\b|\blawsuit\b|\bcopyright\b/], ["Robotik", /\brobot\w*|\bhumanoid\b/],
  ["Çip / GPU", /\bgpus?\b|\bchips?\b|\bsemiconductor\b|\btpu\b/], ["Veri merkezi", /\bdata ?cent(er|re)s?\b/],
  ["Yatırım / fonlama", /\braises?\b|\bfunding\b|\bvaluation\b|\bseries [a-e]\b|\bipo\b|\bacqui(re|res|red|sition)\b/],
  // Yazılım dünyası
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/], ["Docker", /\bdocker\b/], ["React", /\breact\b(?! native)/], ["React Native", /\breact native\b/],
  ["Expo", /\bexpo\b(?! ?\d{4})/], ["Next.js", /\bnext\.?js\b/], ["TypeScript", /\btypescript\b/], ["Rust", /\brust\b/], ["Python", /\bpython\b/],
  [".NET / C#", /\.net\b|\bdotnet\b|\bc#/], ["PostgreSQL", /\bpostgres(ql)?\b/], ["Redis", /\bredis\b/], ["Kafka", /\bkafka\b/],
  ["Terraform", /\bterraform\b|\bopentofu\b/], ["WebAssembly", /\bwebassembly\b|\bwasm\b/],
];

/**
 * articles: { id: {ts, title_orig, title, desc_orig, desc} }, nowSec: unix saniye
 * Döner: { updated, items: [{ t, n, prev }] } — n: son 7 gün, prev: önceki 7 gün (en çok geçen 30 terim)
 */
function computeTrends(articles, nowSec) {
  const weekAgo = nowSec - 7 * 86400, twoWeeks = nowSec - 14 * 86400;
  const n = new Array(TERMS.length).fill(0), prev = new Array(TERMS.length).fill(0);
  for (const a of Object.values(articles || {})) {
    if (!a || !a.ts || a.ts < twoWeeks) continue;
    const text = `${a.title_orig || a.title || ""} ${a.desc_orig || ""}`.toLowerCase();
    const bucket = a.ts >= weekAgo ? n : prev;
    TERMS.forEach(([, re], i) => { if (re.test(text)) bucket[i]++; });
  }
  const items = TERMS.map(([t], i) => ({ t, n: n[i], prev: prev[i] }))
    .filter((x) => x.n + x.prev >= 2)
    .sort((a, b) => b.n - a.n || b.prev - a.prev)
    .slice(0, 30);
  return { updated: nowSec, items };
}

module.exports = { computeTrends, TERMS };
