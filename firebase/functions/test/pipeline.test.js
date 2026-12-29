// Basit testler: node test/pipeline.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { parseFeed, parseHtmlLinks, shortDesc, isNoise, isDuplicate, runPipeline, DEFAULT_EXCLUDE } = require("../lib/pipeline");
const { ingestOnce } = require("../lib/ingest");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n   ", e.message); process.exitCode = 1; }
};

const NOW = Math.floor(Date.now() / 1000);
const rfc = (s) => new Date(s * 1000).toUTCString();
const iso = (s) => new Date(s * 1000).toISOString();

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>x</title>
<item><title>OpenAI launches GPT-6 Sol and Luna at half the price</title><link>https://ex.com/a</link><guid>a</guid><pubDate>${rfc(NOW - 600)}</pubDate>
<description><![CDATA[<p>OpenAI released two new models priced at $2 and $10 per million tokens, targeting coding and clerical work. More text.</p>]]></description></item>
<item><title>Affected by layoffs? Don't miss this $75 deal for your TechCrunch Disrupt 2026 Expo+ Pass</title><link>https://ex.com/b</link><pubDate>${rfc(NOW)}</pubDate></item>
<item><title>Akamai announces $11.6B deal with Anthropic</title><link>https://ex.com/c</link><pubDate>${rfc(NOW - 1200)}</pubDate><description>Short.</description></item>
<item><title>Very old news item about AI</title><link>https://ex.com/old</link><pubDate>Mon, 01 Jan 2024 00:00:00 +0000</pubDate></item>
<item><title>Caf&#233; &amp; AI: &quot;quoted&quot; title</title><link>https://ex.com/ent</link><pubDate>${rfc(NOW - 50)}</pubDate></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>y</title>
<entry><title>OpenAI launches GPT-6 Sol and Luna models at half price</title><link rel="alternate" href="https://ex.com/dup"/><id>d1</id><updated>${iso(NOW - 300)}</updated><summary>Dup.</summary></entry>
<entry><title type="html">Gemini gets agentic phone calls in the US</title><link rel="self" href="https://ex.com/self"/><link rel="alternate" href="https://ex.com/g"/><id>g1</id><published>${iso(NOW - 100)}</published><summary type="html">&lt;p&gt;Google tests letting Gemini call businesses on behalf of Pixel users in the United States.&lt;/p&gt;</summary></entry>
<entry><title>Ask HN: What AI tools do you use?</title><link href="https://ex.com/hn"/><id>h1</id><updated>${iso(NOW)}</updated></entry>
</feed>`;

(async () => {
  console.log("pipeline");

  await test("RSS parse (CDATA, entity, tarih)", () => {
    const items = parseFeed(RSS);
    assert.strictEqual(items.length, 5);
    assert.strictEqual(items[0].link, "https://ex.com/a");
    assert.ok(items[0].summary.startsWith("OpenAI released"));
    assert.strictEqual(items[4].title, 'Café & AI: "quoted" title');
    assert.ok(Math.abs(items[0].ts - (NOW - 600)) <= 1);
  });

  await test("Atom parse (alternate link, html title)", () => {
    const items = parseFeed(ATOM);
    assert.strictEqual(items.length, 3);
    assert.strictEqual(items[1].link, "https://ex.com/g");
    assert.ok(items[1].summary.startsWith("Google tests"));
  });

  await test("Gerçek feed (Anthropic) parse", () => {
    const xml = fs.readFileSync(path.join(__dirname, "anthropic.xml"), "utf8");
    const items = parseFeed(xml);
    assert.ok(items.length > 50, `sadece ${items.length}`);
    assert.ok(items.every((i) => i.link.startsWith("https://")));
  });

  await test("HTML kaynak: /p/ linklerini çıkarır, tekrarları birleştirir", () => {
    const html = `<html><body>
      <a href="/p/meta-takes-chatgpt-s-crown"><img src="x.png"></a>
      <a href="/p/meta-takes-chatgpt-s-crown?utm=1"><div><h3>Meta takes ChatGPT&#39;s crown</h3><p>Sub text here</p></div></a>
      <a href="https://newsletter.ex.com/p/taaft-prompt-pack-is-here">TAAFT Prompt Pack is here</a>
      <a href="/subscribe">Subscribe to our newsletter today</a>
      <a href="/p/x">short</a></body></html>`;
    const items = parseHtmlLinks(html, "https://newsletter.ex.com/", "/p/[a-z0-9-]+");
    assert.deepStrictEqual(items.map((i) => i.title), ["Meta takes ChatGPT's crown", "TAAFT Prompt Pack is here"]);
    assert.strictEqual(items[0].link, "https://newsletter.ex.com/p/meta-takes-chatgpt-s-crown");
  });

  await test("HTML kaynak (externalOnly): sadece dış haber linkleri", () => {
    const html = `<a href="/tools">All AI tools directory list</a>
      <a href="https://www.toolify.ai/category/writing">Writing tools category page</a>
      <a href="https://twitter.com/toolify">Follow Toolify on Twitter today</a>
      <a href="https://arstechnica.com/ai/2026/09/tesla-workers-balk/?utm=x">Tesla workers balk at training Optimus robots</a>
      <a href="https://www.ithome.com/1/007/302.htm">Nadella says Copilot is a new operating system for work</a>`;
    const items = parseHtmlLinks(html, "https://www.toolify.ai/daily-ai-news", ".", { externalOnly: true });
    assert.deepStrictEqual(items.map((i) => i.link), ["https://arstechnica.com/ai/2026/09/tesla-workers-balk/", "https://www.ithome.com/1/007/302.htm"]);
  });

  await test("runPipeline: html türü kaynak", async () => {
    const html = `<a href="/p/new-ai-tools-this-week-roundup-special"><h2>Five new AI agents you should try</h2></a>`;
    const r = await runPipeline({ sources: { t: { name: "TAAFT", url: "https://nl.ex/", type: "html", linkPattern: "/p/", category: "learn" } },
      config: {}, state: { seen: {} }, deps: { fetchText: async () => html, translate: async (t) => t, now: () => NOW, log: () => {} } });
    assert.strictEqual(r.stats.added, 1);
    const a = Object.values(r.articles)[0];
    assert.strictEqual(a.link, "https://nl.ex/p/new-ai-tools-this-week-roundup-special");
    assert.strictEqual(a.ts, NOW);
  });

  await test("Birden fazla kategori: cat ilk kategori, cats hepsi", async () => {
    const html = '<a href="/p/react-native-new-architecture-deep-dive-issue">React Native new architecture: a deep dive into Fabric</a>';
    const r = await runPipeline({ sources: { t: { name: "React Status", url: "https://nl.ex/", type: "html", linkPattern: "/p/", category: ["frontend", "mobile"] } },
      config: {}, state: { seen: {} }, deps: { fetchText: async () => html, translate: async (t) => t, now: () => NOW, log: () => {} } });
    const a = Object.values(r.articles)[0];
    assert.strictEqual(a.cat, "frontend");
    assert.deepStrictEqual(a.cats, ["frontend", "mobile"]);
  });

  await test("Tekrar: farklı kaynaktaki aynı haber yeni kart açmaz, ilk habere 'also' olarak eklenir", async () => {
    const rss = (t, l) => `<rss><channel><item><title>${t}</title><link>${l}</link><pubDate>${new Date(NOW * 1000).toUTCString()}</pubDate></item></channel></rss>`;
    const feeds = {
      "https://a.ex/rss": rss("OpenAI releases GPT-6 with a one million token context window", "https://a.ex/gpt6"),
      "https://b.ex/rss": rss("OpenAI releases GPT-6 featuring 1 million token context window for developers", "https://b.ex/gpt6"),
    };
    const sources = { a: { name: "A", url: "https://a.ex/rss", category: "lab" }, b: { name: "B", url: "https://b.ex/rss", category: "general" } };
    const r = await runPipeline({ sources, config: {}, state: { seen: {}, recent: [] }, deps: { fetchText: async (u) => feeds[u], translate: async (t) => t, now: () => NOW, log: () => {} } });
    const list = Object.values(r.articles);
    assert.strictEqual(list.length, 1);
    assert.strictEqual(r.stats.duplicates, 1);
    assert.deepStrictEqual(list[0].also, { b: { source: "B", link: "https://b.ex/gpt6" } });
    assert.strictEqual(r.stats.perSource.b.dup, 1);
    // Önceki çalışmadan kalan habere de eklenir
    const r2 = await runPipeline({ sources: { b: sources.b }, config: {}, state: { seen: {}, recent: [{ id: "x1", title: "OpenAI releases GPT-6 with a one million token context window", sourceId: "a" }] },
      deps: { fetchText: async (u) => feeds[u], translate: async (t) => t, now: () => NOW, log: () => {} } });
    assert.strictEqual(Object.keys(r2.articles).length, 0);
    assert.deepStrictEqual(r2.also, { x1: { b: { source: "B", link: "https://b.ex/gpt6" } } });
  });

  await test("Tekrar: farklı konulardaki benzer başlıklar birleştirilmez", () => {
    const { findDuplicate } = require("../lib/pipeline");
    assert.strictEqual(findDuplicate("Redis 8.4 released with vector sets", [{ title: "PostgreSQL 18 released with async IO" }]), -1);
    assert.strictEqual(findDuplicate("How to build a RAG pipeline with pgvector", [{ title: "Anthropic launches new Claude model" }]), -1);
  });

  await test("Bozuk XML → boş liste", () => {
    assert.deepStrictEqual(parseFeed("<rss><channel><item>"), []);
    assert.deepStrictEqual(parseFeed("not xml"), []);
  });

  await test("Gürültü filtresi", () => {
    assert.ok(isNoise("Don't miss this deal for your TechCrunch Disrupt 2026 Expo+ Pass", DEFAULT_EXCLUDE));
    assert.ok(isNoise("Ask HN: best LLM?", DEFAULT_EXCLUDE));
    assert.ok(!isNoise("Akamai announces $11.6B deal with Anthropic", DEFAULT_EXCLUDE));
    assert.ok(!isNoise("Google exposes new Gemini API", DEFAULT_EXCLUDE));
  });

  await test("Kısa açıklama", () => {
    const d = shortDesc("OpenAI released two new models priced at $2 and $10 per million tokens, targeting coding. The post X appeared first on TC.", "t");
    assert.strictEqual(d, "OpenAI released two new models priced at $2 and $10 per million tokens, targeting coding.");
    assert.strictEqual(shortDesc("Short.", "t"), "");
  });

  await test("Tekrar tespiti", () => {
    assert.ok(isDuplicate("OpenAI launches GPT-6 Sol and Luna models at half price", ["OpenAI launches GPT-6 Sol and Luna at half the price"]));
    assert.ok(!isDuplicate("Gemini gets agentic phone calls", ["OpenAI launches GPT-6 Sol and Luna at half the price"]));
  });

  const deps = (translated = true) => ({
    fetchText: async (u) => ({ R: RSS, A: ATOM }[u] ?? (() => { throw new Error("HTTP 404"); })()),
    translate: async (texts) => translated ? texts.map((t) => (t ? "TR:" + t : "")) : (() => { throw new Error("quota"); })(),
    now: () => NOW,
    log: () => {},
  });
  const sources = {
    tc: { name: "TechCrunch", url: "R", category: "general" },
    hn: { name: "HN", url: "A", category: "dev" },
    off: { name: "Off", url: "R", enabled: false },
    bad: { name: "Bad", url: "X", category: "lab" },
  };

  await test("runPipeline: ekleme, filtre, tekrar, çeviri, hata", async () => {
    const r = await runPipeline({ sources, config: {}, state: { seen: {}, recentTitles: [] }, deps: deps() });
    const titles = Object.values(r.articles).map((a) => a.title_orig).sort();
    assert.deepStrictEqual(titles, [
      "Akamai announces $11.6B deal with Anthropic",
      'Café & AI: "quoted" title',
      "Gemini gets agentic phone calls in the US",
      "OpenAI launches GPT-6 Sol and Luna at half the price",
    ]);
    const a = Object.values(r.articles).find((x) => x.link === "https://ex.com/a");
    assert.strictEqual(a.title, "TR:" + a.title_orig);
    assert.ok(a.desc.startsWith("TR:OpenAI released"));
    assert.strictEqual(a.cat, "general");
    assert.ok(r.stats.errors.bad.includes("404"));
    assert.strictEqual(r.stats.skipped, 3); // disrupt, dup, ask hn
  });

  await test("runPipeline: görülenler tekrar eklenmez", async () => {
    const r1 = await runPipeline({ sources, config: {}, state: { seen: {}, recentTitles: [] }, deps: deps() });
    const r2 = await runPipeline({ sources, config: {}, state: { seen: r1.seen, recentTitles: [] }, deps: deps() });
    assert.strictEqual(r2.stats.added, 0);
  });

  await test("runPipeline: çeviri çökerse orijinal başlıkla eklenir", async () => {
    const r = await runPipeline({ sources, config: {}, state: { seen: {}, recentTitles: [] }, deps: deps(false) });
    const a = Object.values(r.articles)[0];
    assert.strictEqual(a.title, a.title_orig);
    assert.strictEqual(a.translated, false);
  });

  await test("runPipeline: keywords + maxNewPerRun", async () => {
    const r = await runPipeline({ sources: { tc: { ...sources.tc, keywords: ["akamai"] } }, config: {}, state: { seen: {} }, deps: deps() });
    assert.deepStrictEqual(Object.values(r.articles).map((a) => a.link), ["https://ex.com/c"]);
    const r2 = await runPipeline({ sources, config: { maxNewPerRun: 2 }, state: { seen: {} }, deps: deps() });
    assert.strictEqual(r2.stats.added, 2);
  });

  await test("runPipeline: backend kategorisi + kaynak bazında excludePatterns", async () => {
    const REL = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>r</title>
<entry><title>RabbitMQ 4.3.1</title><link href="https://gh.ex/r/4.3.1"/><id>1</id><updated>${iso(NOW - 60)}</updated></entry>
<entry><title>RabbitMQ 4.4.0-beta.2</title><link href="https://gh.ex/r/4.4b2"/><id>2</id><updated>${iso(NOW - 60)}</updated></entry>
</feed>`;
    const r = await runPipeline({ sources: { rmq: { name: "RMQ", url: "x", category: "backend", excludePatterns: ["beta", "rc\\d"] } },
      config: {}, state: { seen: {} }, deps: { fetchText: async () => REL, translate: async (t) => t, now: () => NOW, log: () => {} } });
    assert.deepStrictEqual(Object.values(r.articles).map((a) => a.title_orig), ["RabbitMQ 4.3.1"]);
    assert.strictEqual(Object.values(r.articles)[0].cat, "backend");
  });

  await test("runPipeline: kaynak bazında maxPerRun", async () => {
    let xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>m</title>`;
    const titles = ["Minimal APIs without the mess", "Entity Framework migrations explained", "Background jobs using Hangfire",
      "Health checks for Kubernetes probes", "Rate limiting middleware tricks", "Output caching deep dive"];
    titles.forEach((t, i) => { xml += `<item><title>${t}</title><link>https://m.ex/${i}</link><pubDate>${rfc(NOW - i * 60)}</pubDate></item>`; });
    xml += `</channel></rss>`;
    const r = await runPipeline({ sources: { med: { name: "Medium", url: "x", category: "backend", maxPerRun: 3 } },
      config: {}, state: { seen: {} }, deps: { fetchText: async () => xml, translate: async (t) => t, now: () => NOW, log: () => {} } });
    assert.strictEqual(r.stats.added, 3);
  });

  await test("runPipeline: learn kategorisi + kaynak bazında maxAgeHours", async () => {
    const OLD = `<?xml version="1.0"?><rss version="2.0"><channel><title>b</title>
<item><title>Building a production RAG pipeline with rerankers</title><link>https://blog.ex/rag</link><pubDate>${rfc(NOW - 5 * 86400)}</pubDate></item>
</channel></rss>`;
    const d = { ...deps(), fetchText: async () => OLD };
    const r1 = await runPipeline({ sources: { b: { name: "Blog", url: "x", category: "learn" } }, config: {}, state: { seen: {} }, deps: d });
    assert.strictEqual(r1.stats.added, 0, "48 saatten eski olmalıydı");
    const r2 = await runPipeline({ sources: { b: { name: "Blog", url: "x", category: "learn", maxAgeHours: 336 } }, config: {}, state: { seen: {} }, deps: d });
    assert.strictEqual(r2.stats.added, 1);
    assert.strictEqual(Object.values(r2.articles)[0].cat, "learn");
  });

  // ---------------------------------------------------------------- ingestOnce (sahte RTDB)
  console.log("ingest (sahte RTDB)");
  const fakeDb = (data) => {
    const get = (p) => p.split("/").filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), data);
    const set = (p, v) => {
      const ks = p.split("/").filter(Boolean); let o = data;
      ks.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; });
      if (v === null) delete o[ks.at(-1)]; else o[ks.at(-1)] = v;
    };
    const snap = (entries) => ({
      val: () => (entries === undefined ? null : Array.isArray(entries) ? Object.fromEntries(entries) : entries),
      exists: () => entries !== undefined,
      forEach: (cb) => (Array.isArray(entries) ? entries : Object.entries(entries || {})).forEach(([k, v]) => cb({ key: k, val: () => v })),
    });
    const ref = (p = "") => {
      const q = { by: null, end: null, first: null, last: null };
      const api = {
        child: (c) => ref(p ? `${p}/${c}` : c),
        orderByChild: (c) => { q.by = (v) => v?.[c]; return api; },
        orderByValue: () => { q.by = (v) => v; return api; },
        endAt: (v) => { q.end = v; return api; },
        limitToFirst: (n) => { q.first = n; return api; },
        limitToLast: (n) => { q.last = n; return api; },
        get: async () => {
          const v = get(p);
          if (!q.by) return snap(v);
          let e = Object.entries(v || {}).sort((a, b) => q.by(a[1]) - q.by(b[1]));
          if (q.end != null) e = e.filter(([, x]) => q.by(x) <= q.end);
          if (q.first != null) e = e.slice(0, q.first);
          if (q.last != null) e = e.slice(-q.last);
          return snap(e);
        },
        update: async (u) => { for (const [k, v] of Object.entries(u)) set(p ? `${p}/${k}` : k, v); },
        set: async (v) => set(p, v),
      };
      return api;
    };
    return { ref: () => ref(""), data };
  };

  await test("ingestOnce: yazar, meta günceller, eskileri temizler", async () => {
    const old = NOW - 20 * 86400;
    const db = fakeDb({
      sources: { tc: sources.tc, hn: sources.hn },
      config: { retentionDays: 14 },
      articles: { oldone: { ts: old, title: "eski" }, recent: { ts: NOW - 3600, title_orig: "Akamai announces $11.6B deal with Anthropic" } },
      seen: { ancient: NOW - 40 * 86400 },
      bodies: { oldbody: { ts: old } },
    });
    const origFetch = require("../lib/ingest");
    // fetchText gerçek ağa gider → ingest modülündeki fetchText'i atlamak için global fetch'i taklit et
    const realFetch = global.fetch;
    global.fetch = async (u) => ({ ok: true, text: async () => (u === "R" ? RSS : ATOM) });
    try {
      const stats = await ingestOnce({ db, translate: async (t) => t.map((x) => (x ? "TR:" + x : "")), logger: { info() {}, warn() {} } });
      const d = db.data;
      assert.ok(!d.articles.oldone, "eski haber silinmedi");
      assert.ok(d.articles.recent, "yakın tarihli haber silindi");
      assert.ok(!d.seen.ancient, "eski seen silinmedi");
      assert.ok(!d.bodies.oldbody, "eski gövde silinmedi");
      assert.strictEqual(d.meta.updated, d.meta.lastRun.ts);
      const titles = Object.values(d.articles).map((a) => a.title_orig);
      // Akamai zaten son 72 saatte var → tekrar sayılır ve eklenmez
      assert.strictEqual(titles.filter((t) => t && t.startsWith("Akamai")).length, 1);
      assert.strictEqual(stats.added, 3);
      assert.ok(Object.values(d.articles).some((a) => a.title === "TR:Gemini gets agentic phone calls in the US"));
    } finally { global.fetch = realFetch; void origFetch; }
  });

  console.log("çeviri (ücretsiz Google, sahte ağ)");
  const { makeGoogleFree } = require("../lib/translators");
  const realFetch2 = global.fetch;
  await test("gruplu çeviri + satır bozulursa tek tek", async () => {
    let calls = 0;
    global.fetch = async (u) => {
      calls++;
      const q = decodeURIComponent(new URL(u).searchParams.get("q"));
      const lines = q.split("\n");
      // 3+ satırlık gruplarda satır sayısını boz (gerçek hayattaki gibi)
      const body = lines.length >= 3 ? [["BOZUK", q]] : lines.map((l, i) => ["TR:" + l + (i < lines.length - 1 ? "\n" : ""), l]);
      return { ok: true, json: async () => [body] };
    };
    const tr = makeGoogleFree({ delayMs: 0 });
    const a = await tr(["bir", "", "iki"], "tr");
    assert.deepStrictEqual(a, ["TR:bir", "", "TR:iki"]);
    const b = await tr(["x", "y", "z"], "tr");
    assert.deepStrictEqual(b, ["TR:x", "TR:y", "TR:z"]);
    assert.ok(calls >= 5);
  });
  await test("servis tamamen çökerse hata fırlatır (pipeline orijinal başlığa düşer)", async () => {
    global.fetch = async () => ({ ok: false, status: 429 });
    await assert.rejects(makeGoogleFree({ delayMs: 0 })(["a", "b"], "tr"));
  });
  global.fetch = realFetch2;

  await test("Hugging Face Papers JSON: oya göre sıralar, linki kurar, minUpvotes uygular", async () => {
    const { parseHfPapers } = require("../lib/pipeline");
    const json = JSON.stringify([
      { title: "Low Paper About Agents", submittedOnDailyAt: iso(NOW - 3600), paper: { id: "2611.00001", upvotes: 1, summary: "We study agents. More." } },
      { title: "Top Paper On Long Context", submittedOnDailyAt: iso(NOW - 3600), paper: { id: "2611.00002", upvotes: 29, summary: "A new attention method. Details." } },
      { title: "", paper: { id: "2611.00003", upvotes: 50 } },
    ]);
    const items = parseHfPapers(json);
    assert.strictEqual(items.length, 2);
    assert.strictEqual(items[0].link, "https://huggingface.co/papers/2611.00002");
    assert.strictEqual(items[0].title, "Top Paper On Long Context");
    assert.ok(items[0].ts > 0 && items[0].summary.startsWith("A new attention"));
    assert.strictEqual(parseHfPapers(json, { minUpvotes: 5 }).length, 1);
    assert.deepStrictEqual(parseHfPapers("not json"), []);
    const r = await runPipeline({
      sources: { hf: { name: "HF Papers", url: "u", type: "hf-papers", category: "learn", maxPerRun: 1 } },
      config: {}, state: { seen: {} },
      deps: { fetchText: async () => json, translate: async (t) => t, now: () => NOW, log: () => {} },
    });
    const arts = Object.values(r.articles);
    assert.strictEqual(arts.length, 1);
    assert.strictEqual(arts[0].title_orig, "Top Paper On Long Context");
  });
  await test("Thoughtworks tarih biçimi ve GitHub trending (tarihsiz) feed'i", async () => {
    const tw = `<rss version="2.0"><channel><item><title>The commoditization of code</title><link>https://www.thoughtworks.com/insights/blog/x</link><pubDate>Thu Nov 05 00:00:00 UTC 2026</pubDate><description>&lt;img src="a.png"/&gt; The commoditization of code</description></item></channel></rss>`;
    const [a] = parseFeed(tw);
    assert.strictEqual(a.ts, Date.UTC(2026, 10, 5) / 1000);
    assert.strictEqual(shortDesc(a.summary, a.title), "");
    const gh = `<rss version="2.0"><channel><item><title>NVIDIA/auto-ontology</title><link>https://github.com/NVIDIA/auto-ontology</link><description>&lt;p&gt;Build ontologies automatically from enterprise documents with LLM agents.&lt;/p&gt;&lt;h1&gt;Install&lt;/h1&gt;</description></item></channel></rss>`;
    const [g] = parseFeed(gh);
    assert.strictEqual(g.ts, null);
    assert.ok(shortDesc(g.summary, g.title).startsWith("Build ontologies automatically"));
  });

  await test("fetchText: 403'te tarayıcı UA'sıyla bir kez dener, 404'te tekrar denemez", async () => {
    const { fetchText } = require("../lib/ingest");
    const real = global.fetch, uas = [];
    const seq = [403, 200, 404];
    global.fetch = async (u, init) => { uas.push(init.headers["User-Agent"]); const st = seq.shift(); return { ok: st === 200, status: st, headers: { get: () => null }, text: async () => "OK" }; };
    try {
      assert.strictEqual(await fetchText("https://x.substack.com/feed"), "OK");
      assert.ok(/AIHaberleri/.test(uas[0]) && /Chrome/.test(uas[1]));
      await assert.rejects(fetchText("https://a.com/x"), /HTTP 404/);
      assert.strictEqual(uas.length, 3);
    } finally { global.fetch = real; }
  });

  await test("useDefaultExclude:false genel gürültü listesini atlar (This Week In React)", async () => {
    const rss = `<rss version="2.0"><channel><item><title>This Week In React #258: React Compiler, Expo SDK 55</title><link>https://thisweekinreact.com/newsletter/258</link><pubDate>${rfc(NOW - 600)}</pubDate></item></channel></rss>`;
    const run = (extra) => runPipeline({
      sources: { twir: { name: "TWIR", url: "u", category: "frontend", ...extra } }, config: {}, state: { seen: {} },
      deps: { fetchText: async () => rss, translate: async (t) => t, now: () => NOW, log: () => {} },
    });
    assert.strictEqual(Object.keys((await run({})).articles).length, 0);
    assert.strictEqual(Object.keys((await run({ useDefaultExclude: false })).articles).length, 1);
  });

  await test("kullanım özeti: günlük/haftalık/aylık tekil kurulum, sürüm ve OS dağılımı", async () => {
    const { summarizeUsage, oldUsageDays } = require("../lib/usage");
    const now = Date.UTC(2026, 11, 29, 12);
    const usage = {
      "2026-08-01": { old1: { v: "1.0.0", os: "darwin" } },
      "2026-12-01": { a: { v: "1.3.0", os: "darwin" }, b: { v: "1.3.0", os: "win32" } },
      "2026-12-28": { a: { v: "1.4.0", os: "darwin" }, c: { v: "1.4.0", os: "win32" } },
      "2026-12-29": { a: { v: "1.4.0", os: "darwin" } },
    };
    const u = summarizeUsage(usage, now);
    assert.strictEqual(u.dau, 1);
    assert.strictEqual(u.dauYesterday, 2);
    assert.strictEqual(u.wau, 2);
    assert.strictEqual(u.mau, 3);
    assert.strictEqual(u.total, 4);
    assert.deepStrictEqual(u.versions, { "1.4.0": 2, "1.3.0": 1 });
    assert.deepStrictEqual(u.os, { darwin: 1, win32: 2 });
    assert.deepStrictEqual(oldUsageDays(usage, now), ["2026-08-01"]);
    assert.strictEqual(summarizeUsage(null, now).mau, 0);
  });

  await test("trend radarı: bu hafta / geçen hafta sayımı, her haberde bir kez", async () => {
    const { computeTrends } = require("../lib/trends");
    const d = 86400;
    const arts = {
      a: { ts: NOW - 1 * d, title_orig: "Anthropic releases Claude agent SDK", desc_orig: "Claude agents can now use MCP servers" },
      b: { ts: NOW - 2 * d, title_orig: "OpenAI and Anthropic sign deal", desc_orig: "" },
      c: { ts: NOW - 9 * d, title_orig: "Anthropic raises funding", desc_orig: "" },
      e: { ts: NOW - 20 * d, title_orig: "Anthropic old news", desc_orig: "" },
      f: { ts: NOW - 3 * d, title_orig: "React Native 0.80 and Expo SDK 55", desc_orig: "" },
      g: { ts: NOW - 4 * d, title_orig: "Claude Code gets plugins", desc_orig: "" },
    };
    const r = computeTrends(arts, NOW);
    const get = (t) => r.items.find((x) => x.t === t);
    assert.deepStrictEqual({ n: get("Anthropic").n, prev: get("Anthropic").prev }, { n: 2, prev: 1 });
    assert.strictEqual(get("Claude").n, 2);                 // "a"da iki kez geçse de bir sayılır
    assert.strictEqual(get("React"), undefined);           // "React Native" React sayılmaz (ve 2'den az)
    assert.strictEqual(r.items[0].t, "Anthropic");
    assert.strictEqual(r.updated, NOW);
  });

  console.log(`\n${passed} test geçti${process.exitCode ? ", bazıları BAŞARISIZ" : ""}`);
})();
