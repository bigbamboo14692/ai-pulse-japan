import fs from "fs";
import path from "path";
import { generateOgImages } from "./og.mjs";

const root = process.cwd();
const src = (...p) => path.join(root, "src", ...p);
const dist = (...p) => path.join(root, "dist", ...p);
const SITE_URL = process.env.SITE_URL || "https://example.com";
const PAGE_SIZE = 20;
const CATEGORY_LABELS = {
  research: "研究",
  product: "プロダクト",
  regulation: "規制",
  incident: "事故",
  frontier: "最先端",
  issue: "問題",
  trend: "話題",
  economy: "経済影響",
  model: "モデル",
  usecase: "活用"
};

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyDir(from, to) {
  ensureDir(to);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDir(a, b);
    } else {
      fs.copyFileSync(a, b);
    }
  }
}

function render(layout, body, vars) {
  let html = layout.replace("{{BODY}}", body);
  for (const [k, v] of Object.entries(vars)) {
    html = html.replaceAll(`{{${k}}}`, v);
  }
  return html;
}

ensureDir(dist());
copyDir(src("assets"), dist("assets"));
copyDir(src("data"), dist("data"));
ensureDir(dist("assets", "og"));
ensureDir(dist("tag"));

const layout = fs.readFileSync(src("templates", "layout.html"), "utf8");
const indexBody = fs.readFileSync(src("templates", "index.html"), "utf8");
const articleBody = fs.readFileSync(src("templates", "article.html"), "utf8");
const categoryBody = fs.readFileSync(src("templates", "category.html"), "utf8");
const privacyBody = fs.readFileSync(src("templates", "privacy.html"), "utf8");
const aboutBody = fs.readFileSync(src("templates", "about.html"), "utf8");
const articles = JSON.parse(fs.readFileSync(src("data", "articles.json"), "utf8"));
let ogReady = false;
try {
  await generateOgImages({
    articles,
    outDir: dist("assets", "og"),
    siteName: "AI Pulse Japan",
    defaultTitle: "AI Pulse Japan"
  });
  ogReady = true;
} catch (error) {
  console.warn("OG image generation skipped:", error.message);
}

const articlesWithThumb = articles.map((article) => {
  if (article.thumb) return article;
  const ogPath = dist("assets", "og", `${article.id}.png`);
  if (ogReady && fs.existsSync(ogPath)) {
    return { ...article, thumb: `/assets/og/${article.id}.png` };
  }
  return article;
});

fs.writeFileSync(
  dist("data", "articles.json"),
  JSON.stringify(articlesWithThumb, null, 2) + "\n"
);

const published = articlesWithThumb.filter((item) => item.status === "published");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function excerpt(value, max = 90) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function stripHtml(value) {
  return String(value || "").replace(/<[^>]*>/g, " ");
}

function summaryToParagraphs(summary) {
  const sentences = String(summary || "")
    .split(/[。.!?]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (!sentences.length) return "";
  return sentences.map((s) => `<p>${escapeHtml(s)}。</p>`).join("");
}

function buildSummary(article) {
  const summary = article.summary || "";
  const extra = stripHtml(article.content_html || "")
    .replace(/\b(ボケ|ツッコミ|整理|疑問|まとめ)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const combined = `${summary} ${extra}`.trim();
  return excerpt(combined, 240);
}

function injectInlineAd(content) {
  const ad = '<div class="ad-slot" data-slot="article-inline"></div>';
  if (!content) return ad;
  const resRegex = /<div class='res'>[\s\S]*?<\/div>/g;
  let count = 0;
  let injected = false;
  const updated = content.replace(resRegex, (block) => {
    count += 1;
    if (count === 3) {
      injected = true;
      return `${block}${ad}`;
    }
    return block;
  });
  return injected ? updated : `${ad}${content}`;
}

function categoryLabel(slug) {
  return CATEGORY_LABELS[slug] || slug;
}

function tagSlug(tag) {
  const trimmed = String(tag || "").trim();
  const ascii = trimmed
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (ascii && /^[a-z0-9-]+$/.test(ascii)) return ascii;
  return encodeURIComponent(trimmed);
}

function pageUrl(pathname) {
  return `${SITE_URL}${pathname}`;
}

function renderTemplate(template, vars) {
  let html = template;
  for (const [k, v] of Object.entries(vars)) {
    html = html.replaceAll(`{{${k}}}`, v);
  }
  return html;
}

function buildLayout(body, vars) {
  return render(layout, body, vars);
}

const indexHtml = buildLayout(indexBody, {
  TITLE: "AI Pulse Japan | 海外AIを日本語で深掘り",
  PAGE: "home",
  ASSET_BASE: "assets",
  DESCRIPTION: "海外AI動向を日本語で要点整理。トップ3/新着/カテゴリで読み回れるまとめサイト。",
  CANONICAL: pageUrl("/index.html"),
  OG_TITLE: "AI Pulse Japan | 海外AIを日本語で深掘り",
  BODY_ATTRS: ""
});
fs.writeFileSync(dist("index.html"), indexHtml, "utf8");

ensureDir(dist("articles"));
ensureDir(dist("category"));

const sitemapUrls = ["/index.html"];

for (const article of published) {
  const articleThumb = article.thumb || "/assets/placeholder.svg";
  let sourceName = article.source_name || "";
  if (!sourceName && article.source_url) {
    try {
      const host = new URL(article.source_url).hostname.replace(/^www\./, "");
      sourceName = host;
    } catch {
      sourceName = "";
    }
  }
  const sourceBlock = sourceName
    ? `<a href="${article.source_url || "#"}" target="_blank" rel="noopener">${escapeHtml(sourceName)}</a>`
    : `<span class="tiny">元記事情報がありません</span>`;
  const summaryText = article.summary || buildSummary(article);
  const rawContent = String(article.content_html || "");
  const hasThread = /class=['"]res['"]/.test(rawContent);
  const contentHtml = !rawContent || hasThread
    ? summaryToParagraphs(summaryText) || `<p class="tiny">本文は準備中です。</p>`
    : rawContent;
  const editorComment = article.editor_comment
    ? `<p class="editor-comment">${escapeHtml(article.editor_comment)}</p>`
    : "";
  const tagsHtml = (article.tags || [])
    .map((tag) => {
      const slug = tagSlug(tag);
      return `<a class="tag-link" href="/tag/${slug}.html"><span>${escapeHtml(tag)}</span></a>`;
    })
    .join("");
  const sortedByDate = [...published].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
  const idx = sortedByDate.findIndex((item) => item.id === article.id);
  const nextArticle = sortedByDate[idx + 1];
  const nextThumb = nextArticle ? nextArticle.thumb || "/assets/placeholder.svg" : "";
  const nextBlock = nextArticle
    ? `<a class="next-item" href="/articles/${nextArticle.id}.html">
        <img class="next-item-thumb" src="${nextThumb}" alt="${escapeHtml(nextArticle.title)}" />
        <div class="next-item-body">
          <div class="next-item-title">${escapeHtml(nextArticle.title)}</div>
          <div class="next-item-meta">
            <span class="category-pill" data-category="${escapeHtml(categoryLabel(nextArticle.category))}">${escapeHtml(categoryLabel(nextArticle.category))}</span>
            <span>${formatDate(nextArticle.created_at)}</span>
          </div>
          <div class="next-item-summary">${escapeHtml(excerpt(nextArticle.summary, 80))}</div>
        </div>
      </a>`
    : `<div class="tiny">最新の記事です。</div>`;
  const relatedCandidates = published
    .filter((item) => item.id !== article.id)
    .map((item) => {
      const itemTags = new Set(item.tags || []);
      const shared = (article.tags || []).filter((tag) => itemTags.has(tag)).length;
      return {
        ...item,
        shared,
        sameCategory: item.category === article.category
      };
    })
    .sort((a, b) => {
      if (b.shared !== a.shared) return b.shared - a.shared;
      if (b.sameCategory !== a.sameCategory) return b.sameCategory ? 1 : -1;
      if (b.trend_score !== a.trend_score) return b.trend_score - a.trend_score;
      return new Date(b.created_at) - new Date(a.created_at);
    })
    .slice(0, 3);
  const related = relatedCandidates.length
    ? relatedCandidates
        .map(
          (item) => {
            const thumb = item.thumb || "/assets/placeholder.svg";
            return `<a class="next-item" href="/articles/${item.id}.html">
              <img class="next-item-thumb" src="${thumb}" alt="${escapeHtml(item.title)}" />
              <div class="next-item-body">
                <div class="next-item-title">${escapeHtml(item.title)}</div>
                <div class="next-item-meta">
                  <span class="category-pill" data-category="${escapeHtml(categoryLabel(item.category))}">${escapeHtml(categoryLabel(item.category))}</span>
                  <span>${formatDate(item.created_at)}</span>
                </div>
                <div class="next-item-summary">${escapeHtml(excerpt(item.summary, 80))}</div>
              </div>
            </a>`;
          }
        )
        .join("")
    : `<div class="tiny">関連記事は準備中です。</div>`;
  const nextBlockHtml = `
    <div class="next-group">
      <div class="next-label">次の記事 (時系列)</div>
      ${nextBlock}
    </div>
    <div class="next-group">
      <div class="next-label">関連記事</div>
      <div class="next-related">${related}</div>
    </div>
  `;
  const articleHtml = renderTemplate(articleBody, {
    ARTICLE_TITLE: escapeHtml(article.title),
    ARTICLE_DATE: formatDate(article.created_at),
    ARTICLE_CATEGORY: escapeHtml(categoryLabel(article.category)),
    ARTICLE_SUMMARY: escapeHtml(summaryText),
    ARTICLE_TAGS: tagsHtml,
    SOURCE_URL: article.source_url || "#",
    SOURCE_BLOCK: sourceBlock,
    CONTENT_HTML: contentHtml,
    EDITOR_COMMENT: editorComment,
    NEXT_BLOCK: nextBlockHtml,
    THUMB: articleThumb
  });
  const nextAttrs = nextArticle
    ? ` data-next-url="/articles/${nextArticle.id}.html" data-next-title="${escapeHtml(nextArticle.title)}" data-next-category="${escapeHtml(categoryLabel(nextArticle.category))}"`
    : "";
  const page = buildLayout(articleHtml, {
    TITLE: `AI Pulse Japan | ${escapeHtml(article.title)}`,
    PAGE: "article",
    ASSET_BASE: "../assets",
    DESCRIPTION: escapeHtml(article.summary || ""),
    CANONICAL: pageUrl(`/articles/${article.id}.html`),
    OG_TITLE: escapeHtml(article.title),
    BODY_ATTRS: `data-static=\"true\" data-article-id=\"${escapeHtml(article.id)}\"${nextAttrs}`
  });
  fs.writeFileSync(dist("articles", `${article.id}.html`), page, "utf8");
  sitemapUrls.push(`/articles/${article.id}.html`);
}

const categories = published.reduce((acc, item) => {
  acc[item.category] = acc[item.category] || [];
  acc[item.category].push(item);
  return acc;
}, {});

for (const [slug, items] of Object.entries(categories)) {
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  for (let pageIndex = 1; pageIndex <= totalPages; pageIndex += 1) {
    const pageName =
      pageIndex === 1 ? `/category/${slug}.html` : `/category/${slug}-page${pageIndex}.html`;
    const pagination = Array.from({ length: totalPages }, (_, i) => {
      const pageNum = i + 1;
      const href =
        pageNum === 1
          ? `/category/${slug}.html`
          : `/category/${slug}-page${pageNum}.html`;
      const active = pageNum === pageIndex ? "active" : "";
      return `<a class="${active}" href="${href}">${pageNum}</a>`;
    }).join("");
    const categoryHtml = renderTemplate(categoryBody, {
      CATEGORY_NAME: `${categoryLabel(slug)}のまとめ`,
      TOTAL_COUNT: items.length,
      PAGINATION: pagination
    });
    const page = buildLayout(categoryHtml, {
      TITLE: `AI Pulse Japan | ${categoryLabel(slug)}まとめ`,
      PAGE: "category",
      ASSET_BASE: "../assets",
      DESCRIPTION: `${categoryLabel(slug)}の最新まとめ記事一覧。`,
      CANONICAL: pageUrl(pageName),
      OG_TITLE: `${categoryLabel(slug)}まとめ`,
      BODY_ATTRS: `data-category-label=\"${escapeHtml(categoryLabel(slug))}\" data-page-index=\"${pageIndex}\" data-page-size=\"${PAGE_SIZE}\"`
    });
    fs.writeFileSync(dist(pageName.slice(1)), page, "utf8");
    sitemapUrls.push(pageName);
  }
}

const tags = published.reduce((acc, item) => {
  (item.tags || []).forEach((tag) => {
    acc[tag] = acc[tag] || [];
    acc[tag].push(item);
  });
  return acc;
}, {});

for (const [tagName, items] of Object.entries(tags)) {
  const slug = tagSlug(tagName);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  for (let pageIndex = 1; pageIndex <= totalPages; pageIndex += 1) {
    const pageName =
      pageIndex === 1 ? `/tag/${slug}.html` : `/tag/${slug}-page${pageIndex}.html`;
    const pagination = Array.from({ length: totalPages }, (_, i) => {
      const pageNum = i + 1;
      const href =
        pageNum === 1 ? `/tag/${slug}.html` : `/tag/${slug}-page${pageNum}.html`;
      const active = pageNum === pageIndex ? "active" : "";
      return `<a class="${active}" href="${href}">${pageNum}</a>`;
    }).join("");
    const tagHtml = renderTemplate(fs.readFileSync(src("templates", "tag.html"), "utf8"), {
      TAG_NAME: `#${escapeHtml(tagName)}`,
      TOTAL_COUNT: items.length,
      PAGINATION: pagination
    });
    const page = buildLayout(tagHtml, {
      TITLE: `AI Pulse Japan | #${escapeHtml(tagName)}`,
      PAGE: "tag",
      ASSET_BASE: "../assets",
      DESCRIPTION: `#${escapeHtml(tagName)} に関する最新まとめ。`,
      CANONICAL: pageUrl(`/tag/${slug}.html`),
      OG_TITLE: `#${escapeHtml(tagName)}`,
      BODY_ATTRS: `data-tag-name="${escapeHtml(tagName)}" data-page-index="${pageIndex}" data-page-size="${PAGE_SIZE}"`
    });
    fs.writeFileSync(dist(pageName.slice(1)), page, "utf8");
    sitemapUrls.push(pageName);
  }
}

const privacyHtml = buildLayout(privacyBody, {
  TITLE: "AI Pulse Japan | プライバシーポリシー",
  PAGE: "privacy",
  ASSET_BASE: "assets",
  DESCRIPTION: "AI Pulse Japanのプライバシーポリシー。",
  CANONICAL: pageUrl("/privacy.html"),
  OG_TITLE: "プライバシーポリシー",
  BODY_ATTRS: ""
});
fs.writeFileSync(dist("privacy.html"), privacyHtml, "utf8");
sitemapUrls.push("/privacy.html");

const aboutHtml = buildLayout(aboutBody, {
  TITLE: "AI Pulse Japan | 運営者情報",
  PAGE: "about",
  ASSET_BASE: "assets",
  DESCRIPTION: "AI Pulse Japanの運営者情報。",
  CANONICAL: pageUrl("/about.html"),
  OG_TITLE: "運営者情報",
  BODY_ATTRS: ""
});
fs.writeFileSync(dist("about.html"), aboutHtml, "utf8");
sitemapUrls.push("/about.html");

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls
  .map((url) => `  <url><loc>${pageUrl(url)}</loc></url>`)
  .join("\n")}\n</urlset>\n`;
fs.writeFileSync(dist("sitemap.xml"), sitemap, "utf8");

const robots = `User-agent: *\nAllow: /\nSitemap: ${pageUrl("/sitemap.xml")}\n`;
fs.writeFileSync(dist("robots.txt"), robots, "utf8");

console.log("Built dist/index.html and generated article/category pages.");
