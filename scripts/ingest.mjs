import fs from "fs";
import path from "path";
import { XMLParser } from "fast-xml-parser";

const root = process.cwd();
const src = (...p) => path.join(root, "src", ...p);
const ARTICLES_PATH = src("data", "articles.json");
const SOURCES_PATH = src("data", "sources.json");
const MAX_PER_RUN = 7;
const TIME_SLOTS = ["09:00", "18:00", "24:00"];

const args = new Set(process.argv.slice(2));
const manualUrlIndex = process.argv.indexOf("--url");
const manualUrl = manualUrlIndex !== -1 ? process.argv[manualUrlIndex + 1] : "";
const manualTitleIndex = process.argv.indexOf("--title");
const manualTitle = manualTitleIndex !== -1 ? process.argv[manualTitleIndex + 1] : "";
const manualSourceIndex = process.argv.indexOf("--source");
const manualSource = manualSourceIndex !== -1 ? process.argv[manualSourceIndex + 1] : "";
const manualSummaryIndex = process.argv.indexOf("--summary");
const manualSummary = manualSummaryIndex !== -1 ? process.argv[manualSummaryIndex + 1] : "";
const limitIndex = process.argv.indexOf("--limit");
const limit = limitIndex !== -1 ? Number(process.argv[limitIndex + 1]) : MAX_PER_RUN;

if (args.has("--help")) {
  console.log(`Usage:
  node scripts/ingest.mjs --rss [--limit 7]
  node scripts/ingest.mjs --url <url> --title <title> --source <name> [--summary <text>]

Environment (optional for auto summary):
  OPENAI_API_KEY, OPENAI_MODEL (default: gpt-4o-mini)
`);
  process.exit(0);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function tokenize(text) {
  return new Set(normalizeTitle(text).split(" ").filter(Boolean));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let intersect = 0;
  for (const token of a) if (b.has(token)) intersect += 1;
  return intersect / (a.size + b.size - intersect);
}

function hashString(value) {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return Math.abs(hash >>> 0).toString(36);
}

function makeId(date, title, source) {
  const d = new Date(date || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const seed = `${title}-${source}-${d.toISOString()}`;
  return `${y}${m}${day}-${hashString(seed).slice(0, 4)}`;
}

function stripTags(html) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

const KEYWORDS = [
  ["gpt", "ChatGPT"],
  ["openai", "OpenAI"],
  ["anthropic", "Anthropic"],
  ["gemini", "Gemini"],
  ["claude", "Claude"],
  ["agent", "エージェント"],
  ["rag", "RAG"],
  ["alignment", "アライメント"],
  ["regulation", "規制"],
  ["policy", "政策"],
  ["chip", "半導体"],
  ["gpu", "GPU"],
  ["economy", "経済"],
  ["investment", "投資"],
  ["stock", "株式"],
  ["safety", "安全"],
  ["evaluation", "評価"]
];

function extractTags(text) {
  const lower = normalizeTitle(text);
  const tags = new Set();
  for (const [key, label] of KEYWORDS) {
    if (lower.includes(key)) tags.add(label);
  }
  return Array.from(tags);
}

function deriveCategory({ title, description, hint }) {
  const lower = normalizeTitle(`${title} ${description}`);
  if (/(regulat|policy|law|ban|copyright|ethic)/.test(lower)) return "regulation";
  if (/(incident|leak|outage|bug|attack|breach|事故|漏洩)/.test(lower)) return "incident";
  if (/(research|paper|benchmark|arxiv|dataset)/.test(lower)) return "research";
  if (/(product|launch|release|beta|api|pricing)/.test(lower)) return "product";
  if (/(economy|market|investment|stock|finance|earnings|ipo)/.test(lower)) return "economy";
  if (/(frontier|state of the art|breakthrough|sota|breakthrough)/.test(lower)) return "frontier";
  if (/(debate|controversy|issue|risk|safety|alignment)/.test(lower)) return "issue";
  if (/(trend|viral|buzz|hot|話題)/.test(lower)) return "trend";
  return hint || "trend";
}

function scoreFromPriority(priority, ageHours) {
  const freshness = Math.max(0, 100 - ageHours * 3);
  return Math.round(Math.min(100, 30 + priority * 0.5 + freshness * 0.4));
}

function scoreImpact(priority, category) {
  const base = Math.min(100, 40 + priority * 0.6);
  const bump = ["regulation", "economy", "incident"].includes(category) ? 10 : 0;
  return Math.min(100, Math.round(base + bump));
}

function pickSlotTimes(count) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const slots = [];
  for (let i = 0; i < count; i += 1) {
    const slot = TIME_SLOTS[i % TIME_SLOTS.length];
    const dayOffset = Math.floor(i / TIME_SLOTS.length);
    const date = new Date(now);
    date.setDate(now.getDate() + dayOffset);
    const dateStr = date.toISOString().slice(0, 10);
    const iso = `${dateStr}T${slot}:00+09:00`;
    slots.push({ date: dateStr === today ? iso : iso });
  }
  return slots;
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "user-agent": "ai-pulse-ingest/1.0" } });
  if (!res.ok) throw new Error(`Fetch failed: ${res.status} ${url}`);
  return res.text();
}

function parseFeed(xml) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    trimValues: true
  });
  const data = parser.parse(xml);
  if (data.rss && data.rss.channel && data.rss.channel.item) {
    return [].concat(data.rss.channel.item);
  }
  if (data.feed && data.feed.entry) {
    return [].concat(data.feed.entry);
  }
  return [];
}

function normalizeItem(item) {
  const title = item.title?.["#text"] || item.title || "";
  const link = item.link?.href || item.link?.["#text"] || item.link || "";
  const date =
    item.pubDate ||
    item.published ||
    item.updated ||
    item["dc:date"] ||
    new Date().toISOString();
  const description = item.description || item.summary || item["content:encoded"] || "";
  return {
    title: String(title).trim(),
    link: String(link).trim(),
    date: new Date(date).toISOString(),
    description: stripTags(description)
  };
}

async function generateWithLLM({ title, sourceName, summarySeed }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const prompt = `You are an editor for a Japanese AI news summary site.
Create:
1) summary: 200-260 Japanese characters, readable and structured.
2) body: 4-6 short paragraphs, each 1-2 sentences, Japanese.
3) editor_comment: 1 short line, blue-comment style, Japanese.
Input:
Source: ${sourceName}
Title: ${title}
Seed: ${summarySeed}
Return JSON with keys summary, body, editor_comment.`;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: "system", content: "You are a concise Japanese editor." },
        { role: "user", content: prompt }
      ]
    })
  });
  if (!res.ok) throw new Error(`OpenAI error: ${res.status}`);
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content || "";
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function fallbackDraft({ summarySeed }) {
  const summary = summarySeed.slice(0, 240);
  const paragraphs = summarySeed
    .split(/[。.!?]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const body = paragraphs.length
    ? paragraphs.map((s) => `<p>${s}。</p>`).join("")
    : `<p>${summarySeed}</p>`;
  return {
    summary,
    body,
    editor_comment: "今後の続報や現場の反応に注目です。"
  };
}

async function buildDraftFromItem(item, source) {
  const summarySeed = item.description || item.title;
  const llm = await generateWithLLM({
    title: item.title,
    sourceName: source.name,
    summarySeed
  }).catch(() => null);
  const draft = llm || fallbackDraft({ summarySeed });
  const category = deriveCategory({
    title: item.title,
    description: item.description,
    hint: source.category_hint
  });
  const tags = Array.from(
    new Set([...extractTags(item.title), ...extractTags(item.description)])
  );
  const ageHours = Math.abs(Date.now() - new Date(item.date).getTime()) / 36e5;
  return {
    id: makeId(item.date, item.title, source.id),
    status: "draft",
    title: item.title,
    category,
    tags,
    created_at: item.date,
    source_url: item.link,
    source_name: source.name,
    summary: draft.summary,
    content_html: draft.body,
    editor_comment: draft.editor_comment,
    impact: scoreImpact(source.priority || 70, category),
    trend_score: scoreFromPriority(source.priority || 70, ageHours)
  };
}

function shouldSkip(candidate, existing) {
  const candidateTokens = tokenize(candidate.title);
  return existing.some((item) => {
    if (item.source_url && candidate.source_url && item.source_url === candidate.source_url) {
      return true;
    }
    const sim = jaccard(candidateTokens, tokenize(item.title));
    return sim > 0.82;
  });
}

async function ingestRss() {
  const rsshubBase = process.env.RSSHUB_BASE || "https://rsshub.app";
  const sources = readJson(SOURCES_PATH).sources.filter(
    (s) => s.type === "rss" || s.type === "rsshub"
  );
  const articles = readJson(ARTICLES_PATH);
  const drafts = [];

  for (const source of sources) {
    try {
      let feedUrl = source.url;
      if (source.type === "rsshub") {
        if (source.rsshub_url) {
          feedUrl = source.rsshub_url;
        } else if (source.rsshub_path) {
          feedUrl = `${rsshubBase}${source.rsshub_path}`;
        } else {
          console.warn(`Skip ${source.name}: rsshub_path not set`);
          continue;
        }
      }
      const xml = await fetchText(feedUrl);
      const items = parseFeed(xml).map(normalizeItem);
      for (const item of items) {
        if (drafts.length >= limit) break;
        const draft = await buildDraftFromItem(item, source);
        if (shouldSkip(draft, articles.concat(drafts))) continue;
        drafts.push(draft);
      }
    } catch (error) {
      console.warn(`Skip ${source.name}: ${error.message}`);
    }
  }

  if (!drafts.length) {
    console.log("No new drafts.");
    return;
  }

  const slots = pickSlotTimes(drafts.length);
  drafts.forEach((draft, idx) => {
    draft.publish_at = slots[idx]?.date;
  });

  writeJson(ARTICLES_PATH, articles.concat(drafts));
  console.log(`Added ${drafts.length} draft(s).`);
}

async function ingestManual() {
  if (!manualUrl || !manualTitle || !manualSource) {
    console.error("Manual mode requires --url, --title, --source.");
    process.exit(1);
  }
  const articles = readJson(ARTICLES_PATH);
  const item = {
    title: manualTitle,
    link: manualUrl,
    date: new Date().toISOString(),
    description: manualSummary || manualTitle
  };
  const source = {
    id: normalizeTitle(manualSource),
    name: manualSource,
    category_hint: "trend",
    priority: 75
  };
  const draft = await buildDraftFromItem(item, source);
  if (shouldSkip(draft, articles)) {
    console.log("Skipped: similar draft already exists.");
    return;
  }
  writeJson(ARTICLES_PATH, articles.concat([draft]));
  console.log("Added 1 manual draft.");
}

if (args.has("--rss")) {
  ingestRss();
} else if (manualUrl) {
  ingestManual();
} else {
  console.error("Specify --rss or --url. Use --help for usage.");
  process.exit(1);
}
