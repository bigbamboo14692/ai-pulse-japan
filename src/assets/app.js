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
const CATEGORY_SLUGS = Object.fromEntries(
  Object.entries(CATEGORY_LABELS).map(([slug, label]) => [label, slug])
);

const CATEGORY_PALETTE = {
  研究: ["#5fa8d3", "#3a86ff"],
  プロダクト: ["#2cf5a0", "#00f5d4"],
  規制: ["#f72585", "#ff4d6d"],
  事故: ["#ff9f1c", "#ff6b6b"],
  最先端: ["#4cc9f0", "#4361ee"],
  問題: ["#8338ec", "#5a189a"],
  話題: ["#ffd166", "#ff7a00"],
  経済影響: ["#80ed99", "#2a9d8f"],
  モデル: ["#4cc9f0", "#4361ee"],
  活用: ["#ffd166", "#ff7a00"]
};

const DATA_URL = "/data/articles.json";
const PREFERENCES_KEY = "site-preferences";
const DEFAULT_PREFERENCES = {
  theme: "sand",
  fontSize: "md",
  preferredCategories: ["研究", "プロダクト"],
  useFocus: true
};

const STATE = {
  query: "",
  category: "すべて",
  sort: "trend",
  showSummary: true,
  compact: false,
  autoUpdate: true,
  groupByCategory: false,
  flashIds: new Set(),
  pendingNewCount: 0,
  articles: [],
  tagName: ""
};

const elements = {
  articles: document.getElementById("articles"),
  ranking: document.getElementById("ranking"),
  topics: document.getElementById("topics"),
  saved: document.getElementById("saved"),
  highlight: document.getElementById("highlight"),
  top3: document.getElementById("top3"),
  latestComments: document.getElementById("latest-comments"),
  search: document.getElementById("search"),
  sort: document.getElementById("sort"),
  categoryChips: document.getElementById("category-chips"),
  lastUpdated: document.getElementById("last-updated"),
  toggleSummary: document.getElementById("toggle-summary"),
  toggleDensity: document.getElementById("toggle-density"),
  toggleAuto: document.getElementById("toggle-auto"),
  toggleGroup: document.getElementById("toggle-group"),
  prefTheme: document.getElementById("pref-theme"),
  prefFont: document.getElementById("pref-font"),
  prefUseFocus: document.getElementById("pref-use-focus"),
  prefReset: document.getElementById("pref-reset"),
  settingsCategories: document.getElementById("settings-categories"),
  modal: document.getElementById("article-modal"),
  modalCategory: document.getElementById("modal-category"),
  modalTitle: document.getElementById("modal-title"),
  modalMeta: document.getElementById("modal-meta"),
  modalSummary: document.getElementById("modal-summary"),
  modalTags: document.getElementById("modal-tags"),
  modalLink: document.getElementById("modal-link"),
  liveToast: document.getElementById("live-toast"),
  liveText: document.getElementById("live-text"),
  liveView: document.getElementById("live-view"),
  liveClose: document.getElementById("live-close"),
  articleDetail: document.getElementById("article-detail"),
  relatedDetail: document.getElementById("related-detail"),
  nextbar: document.getElementById("nextbar"),
  nextbarLink: document.getElementById("nextbar-link"),
  nextbarTitle: document.getElementById("nextbar-title"),
  nextbarCategory: document.getElementById("nextbar-category"),
  nextbarClose: document.getElementById("nextbar-close"),
  categorySort: document.getElementById("category-sort")
};

function getPreferences() {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
  } catch (error) {
    return { ...DEFAULT_PREFERENCES };
  }
}

function setPreferences(preferences) {
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
}

function applyPreferences(preferences) {
  document.body.dataset.theme = preferences.theme;
  document.body.dataset.font = preferences.fontSize;
  if (elements.prefTheme) elements.prefTheme.value = preferences.theme;
  if (elements.prefFont) elements.prefFont.value = preferences.fontSize;
  if (elements.prefUseFocus) elements.prefUseFocus.checked = preferences.useFocus;
  if (elements.settingsCategories) renderSettingsCategories(preferences);
  if (
    document.body.dataset.page === "home" &&
    preferences.useFocus &&
    preferences.preferredCategories.length
  ) {
    STATE.category = "おすすめ";
  }
}

function renderSettingsCategories(preferences) {
  if (!elements.settingsCategories) return;
  const categoryOptions = Object.values(CATEGORY_LABELS);
  elements.settingsCategories.innerHTML = categoryOptions
    .map((category) => {
      const checked = preferences.preferredCategories.includes(category);
      return `
        <label>
          <input type="checkbox" value="${category}" ${checked ? "checked" : ""} />
          ${category}
        </label>
      `;
    })
    .join("");
}

async function loadArticles() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.warn("Failed to load articles.json", error);
    return [];
  }
}

function mapArticle(raw) {
  const categoryLabel = CATEGORY_LABELS[raw.category] || raw.category;
  return {
    ...raw,
    categoryLabel,
    createdDate: new Date(raw.created_at),
    summary: raw.summary || "",
    tags: raw.tags || [],
    trendScore: Number(raw.trend_score) || 0,
    impact: Number(raw.impact) || 0,
    source: raw.source_url || "",
    thumb: raw.thumb || ""
  };
}

function getCategories() {
  return ["すべて", ...Object.values(CATEGORY_LABELS)];
}

function getCategorySlug(label) {
  return CATEGORY_SLUGS[label] || "";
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

function generateThumbnail(title, categoryLabel, tags = []) {
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 300;
  const ctx = canvas.getContext("2d");
  const palette = CATEGORY_PALETTE[categoryLabel] || ["#00f5d4", "#ff7ad9"];
  const gradient = ctx.createLinearGradient(0, 0, 400, 300);
  gradient.addColorStop(0, palette[0]);
  gradient.addColorStop(1, palette[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 400, 300);

  ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
  ctx.fillRect(20, 20, 360, 260);

  ctx.fillStyle = "#1d1d1f";
  ctx.font = "20px 'Orbitron', sans-serif";
  wrapText(ctx, categoryLabel, 30, 60, 340, 24);

  ctx.fillStyle = "#5b5b5f";
  ctx.font = "16px 'Zen Kaku Gothic New', sans-serif";
  wrapText(ctx, title, 30, 100, 340, 22);

  ctx.fillStyle = "rgba(29, 29, 31, 0.6)";
  ctx.font = "12px 'Zen Kaku Gothic New', sans-serif";
  wrapText(ctx, tags.slice(0, 3).join(" · "), 30, 250, 340, 18);

  return canvas.toDataURL("image/png");
}

function getThumbUrl(article) {
  return article.thumb || "/assets/placeholder.svg";
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split("");
  let line = "";
  for (let i = 0; i < words.length; i += 1) {
    const testLine = line + words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, x, y);
}

function getAgeInDays(date) {
  const diff = Date.now() - date.getTime();
  return Math.max(0, diff / 86400000);
}

function isNewArticle(article) {
  return getAgeInDays(article.createdDate) <= 2;
}

function getRelatedArticles(article, limit = 3) {
  return STATE.articles.filter(
    (item) => item.id !== article.id && item.category === article.category
  ).slice(0, limit);
}

function formatTakeaway(text) {
  if (!text) return "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 24) return cleaned;
  return `${cleaned.slice(0, 22)}…`;
}

function renderChips() {
  if (!elements.categoryChips) return;
  const preferences = getPreferences();
  const categories = getCategories();
  if (preferences.preferredCategories.length && !categories.includes("おすすめ")) {
    categories.splice(1, 0, "おすすめ");
  }
  elements.categoryChips.innerHTML = categories
    .map((category) => {
      const active = category === STATE.category ? "active" : "";
      if (category === "すべて" || category === "おすすめ") {
        return `<a class="chip ${active}" href="/index.html">${category}</a>`;
      }
      const slug = getCategorySlug(category);
      return `<a class="chip ${active}" href="/category/${slug}.html">${category}</a>`;
    })
    .join("");
}

function filterArticles(list) {
  const query = STATE.query.toLowerCase();
  const preferences = getPreferences();
  return list.filter((article) => {
    const matchesQuery =
      article.title.toLowerCase().includes(query) ||
      article.summary.toLowerCase().includes(query) ||
      article.tags.some((tag) => tag.toLowerCase().includes(query));
    const matchesCategory =
      STATE.category === "すべて" ||
      article.categoryLabel === STATE.category ||
      (STATE.category === "おすすめ" &&
        preferences.preferredCategories.includes(article.categoryLabel));
    const matchesTag =
      document.body.dataset.page !== "tag" ||
      article.tags.some((tag) => tag === STATE.tagName);
    return matchesQuery && matchesCategory && matchesTag;
  });
}

function sortArticles(list) {
  if (STATE.sort === "new") {
    return [...list].sort((a, b) => b.createdDate - a.createdDate);
  }
  if (STATE.sort === "impact") {
    return [...list].sort((a, b) => b.impact - a.impact);
  }
  return [...list].sort((a, b) => {
    if (b.trendScore !== a.trendScore) return b.trendScore - a.trendScore;
    return b.createdDate - a.createdDate;
  });
}

function renderArticle(article, index) {
  const saved = getSaved().includes(article.id);
  const thumb = getThumbUrl(article);
  const delay = `${Math.min(index * 0.05, 0.6)}s`;
  const flash = STATE.flashIds.has(article.id) ? "flash" : "";
  const articleUrl = `/articles/${article.id}.html`;
  const commentCount = Math.max(1, Math.floor(article.trendScore / 5));
  const tagsInline = article.tags
    .slice(0, 3)
    .map((tag) => {
      const slug = tagSlug(tag);
      return `<a class="tag-pill" href="/tag/${slug}.html">${tag}</a>`;
    })
    .join("");
  return `
    <article class="article ${flash} ${STATE.compact ? "compact" : ""}" data-category="${article.categoryLabel}" style="animation-delay:${delay}">
      <div class="thumb"><img alt="${article.title}" src="${thumb}" /></div>
      <div>
        <h3><a class="article-link" href="${articleUrl}">${article.title}</a></h3>
        <div class="meta">
          <span>${formatDate(article.createdDate)}</span>
          <span>コメント (${commentCount})</span>
          ${tagsInline}
        </div>
      </div>
    </article>
  `;
}

function renderGroupedArticles(list) {
  if (list.length === 0) return "";
  const groups = list.reduce((acc, article) => {
    acc[article.categoryLabel] = acc[article.categoryLabel] || [];
    acc[article.categoryLabel].push(article);
    return acc;
  }, {});
  return Object.keys(groups)
    .map((category) => {
      const items = groups[category] || [];
      const header = `<div class="group-header">${category} (${items.length})</div>`;
      const cards = items.map((article, index) => renderArticle(article, index)).join("");
      return `${header}${cards}`;
    })
    .join("");
}

function renderArticles(list) {
  if (!elements.articles) return;
  const filtered = sortArticles(filterArticles(list));
  const page = document.body.dataset.page;
  const pageIndex = Number(document.body.dataset.pageIndex || 1);
  const pageSize = Number(document.body.dataset.pageSize || 0);
  let paged = filtered;
  if (page === "category" && pageSize) {
    paged = filtered.slice((pageIndex - 1) * pageSize, pageIndex * pageSize);
  } else if (page === "home") {
    paged = filtered.slice(0, 12);
  }
  if (STATE.groupByCategory) {
    elements.articles.innerHTML = renderGroupedArticles(paged);
  } else {
    elements.articles.innerHTML = paged.map((article, index) => renderArticle(article, index)).join("");
  }
  renderSaved();
}

function renderRanking(list) {
  if (!elements.ranking) return;
  const ranking = [...list].sort((a, b) => b.trendScore - a.trendScore).slice(0, 10);
  elements.ranking.innerHTML = ranking
    .map((article) => `<li>${article.title}</li>`)
    .join("");
}

function renderTopics(list) {
  if (!elements.topics) return;
  const tags = list.flatMap((article) => article.tags);
  const counts = tags.reduce((acc, tag) => {
    acc[tag] = (acc[tag] || 0) + 1;
    return acc;
  }, {});
  const topics = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a])
    .slice(0, 8);
  elements.topics.innerHTML = topics.map((topic) => `<span class="topic">${topic}</span>`).join("");
}

function renderHighlight(list) {
  if (!elements.highlight) return;
  const top = sortArticles(list)[0];
  if (!top) return;
  elements.highlight.innerHTML = `
    <div class="highlight-title">${top.title}</div>
    <div class="summary">${top.summary}</div>
    <div class="meta">${formatDate(top.createdDate)} | 影響度 ${top.impact}</div>
    <a class="ghost highlight-btn" href="/articles/${top.id}.html">今すぐ読む</a>
  `;
}

function getCategorySortMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get("sort") === "popular" ? "popular" : "latest";
}

function updateCategorySortUI(mode) {
  if (!elements.categorySort) return;
  const buttons = elements.categorySort.querySelectorAll("button[data-sort]");
  buttons.forEach((button) => {
    button.classList.toggle("active", button.dataset.sort === mode);
  });
}

function updatePaginationLinks(mode) {
  const links = document.querySelectorAll(".pagination a");
  if (!links.length) return;
  links.forEach((link) => {
    const url = new URL(link.getAttribute("href"), window.location.origin);
    if (mode === "popular") {
      url.searchParams.set("sort", "popular");
    } else {
      url.searchParams.delete("sort");
    }
    link.setAttribute("href", `${url.pathname}${url.search}`);
  });
}

function renderTop3(list) {
  if (!elements.top3) return;
  const topList = sortArticles(list).slice(0, 3);
  elements.top3.innerHTML = topList
    .map(
      (article, index) => `
        <a class="top3-item" href="/articles/${article.id}.html">
          <span class="top3-rank">#${index + 1}</span>
          <span>${article.title}</span>
        </a>
      `
    )
    .join("");
}

function getLatestComments(list, limit = 10) {
  const names = ["Kaito", "Mika", "Sora", "Yui", "Ren", "Hana", "Yuma", "Rin"];
  return list
    .slice(0, limit)
    .map((article, index) => ({
      id: `${article.id}-c${index}`,
      user: names[index % names.length],
      date: formatDate(article.createdDate),
      text: article.summary
    }));
}

function getCommentLikeCount(id) {
  try {
    const map = JSON.parse(localStorage.getItem("comment-likes") || "{}");
    return map[id] || 0;
  } catch (error) {
    return 0;
  }
}

function setCommentLikeCount(id, value) {
  const map = JSON.parse(localStorage.getItem("comment-likes") || "{}");
  map[id] = value;
  localStorage.setItem("comment-likes", JSON.stringify(map));
}

function hasLikedComment(id) {
  try {
    const map = JSON.parse(localStorage.getItem("comment-liked") || "{}");
    return Boolean(map[id]);
  } catch (error) {
    return false;
  }
}

function setLikedComment(id) {
  const map = JSON.parse(localStorage.getItem("comment-liked") || "{}");
  map[id] = true;
  localStorage.setItem("comment-liked", JSON.stringify(map));
}

function renderLatestComments(list) {
  if (!elements.latestComments) return;
  const comments = getLatestComments(list, 10);
  elements.latestComments.innerHTML = comments
    .map((comment) => {
      const likes = getCommentLikeCount(comment.id);
      const liked = hasLikedComment(comment.id);
      return `
        <div class="comment">
          <div class="comment-user">${comment.user}</div>
          <div class="comment-meta">${comment.date}</div>
          <div class="comment-text">${comment.text}</div>
          <button class="comment-like" data-like="${comment.id}" ${liked ? "disabled" : ""}>いいね (${likes})</button>
        </div>
      `;
    })
    .join("");
}

function updateLastUpdated() {
  if (!elements.lastUpdated) return;
  const now = new Date();
  const time = now.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
  elements.lastUpdated.textContent = time;
}

function getSaved() {
  try {
    return JSON.parse(localStorage.getItem("saved-articles") || "[]");
  } catch (error) {
    return [];
  }
}

function setSaved(ids) {
  localStorage.setItem("saved-articles", JSON.stringify(ids));
}

function renderSaved() {
  if (!elements.saved) return;
  const saved = getSaved();
  if (!saved.length) {
    elements.saved.textContent = "まだ保存はありません";
    return;
  }
  const items = STATE.articles.filter((article) => saved.includes(article.id));
  elements.saved.innerHTML = items
    .map((article) => `<div><a href="/articles/${article.id}.html">${article.title}</a></div>`)
    .join("");
}

function handleSave(id) {
  const saved = getSaved();
  if (saved.includes(id)) {
    setSaved(saved.filter((item) => item !== id));
  } else {
    setSaved([...saved, id]);
  }
  renderArticles(STATE.articles);
}

function openModal(article) {
  if (!elements.modal) return;
  elements.modalTitle.textContent = article.title;
  elements.modalCategory.textContent = article.categoryLabel;
  elements.modalCategory.dataset.category = article.categoryLabel;
  elements.modalMeta.textContent = `${formatDate(article.createdDate)} | 影響度 ${article.impact}`;
  elements.modalSummary.textContent = article.summary;
  elements.modalTags.innerHTML = article.tags.map((tag) => `<span>${tag}</span>`).join("");
  elements.modalLink.href = `article.html?id=${article.id}`;
  elements.modalLink.style.display = "inline-flex";
  elements.modal.classList.add("active");
  elements.modal.setAttribute("aria-hidden", "false");
}

function closeModal() {
  if (!elements.modal) return;
  elements.modal.classList.remove("active");
  elements.modal.setAttribute("aria-hidden", "true");
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function extractTakeaway(html) {
  if (!html) return "";
  const match = html.match(/<div class='takeaway'>(.*?)<\/div>/);
  return match ? match[1].replace(/<[^>]*>/g, "") : "";
}

function renderArticleDetail(article) {
  if (!elements.articleDetail) return;
  const thumb = getThumbUrl(article);
  elements.articleDetail.innerHTML = `
    <div class="article-hero">
      <img src="${thumb}" alt="${article.title}" />
      <div>
        <div class="meta">
          <span class="category-pill" data-category="${article.categoryLabel}">${article.categoryLabel}</span>
          <span>${formatDate(article.createdDate)}</span>
          <span>影響度 ${article.impact}</span>
        </div>
        <h1>${article.title}</h1>
        <p class="summary">${article.summary}</p>
      </div>
    </div>
    <div class="content-body">${article.content_html}</div>
    <div class="article-footer">
      <a href="${article.source_url}" target="_blank" rel="noopener">ソースを見る</a>
    </div>
  `;
  const related = getRelatedArticles(article, 4);
  if (elements.relatedDetail) {
    elements.relatedDetail.innerHTML = related
      .map((item) => `<button class="related-item" data-open="${item.id}">${item.title}</button>`)
      .join("");
  }
}

function simulateAutoUpdate() {
  if (!STATE.autoUpdate) return;
  STATE.pendingNewCount += 1;
}

function bindEvents() {
  if (elements.search) {
    elements.search.addEventListener("input", (event) => {
      STATE.query = event.target.value;
      renderArticles(STATE.articles);
    });
  }

  if (elements.sort) {
    elements.sort.addEventListener("change", (event) => {
      STATE.sort = event.target.value;
      renderArticles(STATE.articles);
      renderHighlight(STATE.articles);
      renderTop3(STATE.articles);
    });
  }

  if (elements.categoryChips) {
    elements.categoryChips.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      STATE.category = button.dataset.category;
      renderChips();
      renderArticles(STATE.articles);
    });
  }

  if (elements.categorySort) {
    elements.categorySort.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-sort]");
      if (!button) return;
      const mode = button.dataset.sort;
      STATE.sort = mode === "popular" ? "trend" : "new";
      const url = new URL(window.location.href);
      if (mode === "popular") {
        url.searchParams.set("sort", "popular");
      } else {
        url.searchParams.delete("sort");
      }
      window.history.replaceState({}, "", `${url.pathname}${url.search}`);
      updateCategorySortUI(mode);
      updatePaginationLinks(mode);
      renderArticles(STATE.articles);
    });
  }

  if (elements.toggleSummary) {
    elements.toggleSummary.addEventListener("click", () => {
      STATE.showSummary = !STATE.showSummary;
      elements.toggleSummary.textContent = STATE.showSummary ? "要約: 表示" : "要約: 非表示";
      renderArticles(STATE.articles);
    });
  }

  if (elements.toggleDensity) {
    elements.toggleDensity.addEventListener("click", () => {
      STATE.compact = !STATE.compact;
      document.body.classList.toggle("compact", STATE.compact);
      elements.toggleDensity.textContent = STATE.compact ? "密度: 高" : "密度: 標準";
      renderArticles(STATE.articles);
    });
  }

  if (elements.toggleAuto) {
    elements.toggleAuto.addEventListener("click", () => {
      STATE.autoUpdate = !STATE.autoUpdate;
      elements.toggleAuto.textContent = STATE.autoUpdate ? "自動更新: ON" : "自動更新: OFF";
    });
  }

  if (elements.toggleGroup) {
    elements.toggleGroup.addEventListener("click", () => {
      STATE.groupByCategory = !STATE.groupByCategory;
      elements.toggleGroup.textContent = STATE.groupByCategory ? "表示: カテゴリ別" : "表示: 通常";
      renderArticles(STATE.articles);
    });
  }

  if (elements.articles) {
    elements.articles.addEventListener("click", (event) => {
      const saveButton = event.target.closest("button[data-save]");
      if (saveButton) {
        handleSave(saveButton.dataset.save);
        return;
      }
      const openButton = event.target.closest("button[data-open]");
      if (openButton) {
        const article = STATE.articles.find((item) => item.id === openButton.dataset.open);
        if (article) openModal(article);
      }
    });
  }

  if (elements.highlight) {
    elements.highlight.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-open]");
      if (!button) return;
      const article = STATE.articles.find((item) => item.id === button.dataset.open);
      if (article) openModal(article);
    });
  }

  if (elements.top3) {
    elements.top3.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-open]");
      if (!button) return;
      const article = STATE.articles.find((item) => item.id === button.dataset.open);
      if (article) openModal(article);
    });
  }

  if (elements.relatedDetail) {
    elements.relatedDetail.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-open]");
      if (!button) return;
      window.location.href = `article.html?id=${button.dataset.open}`;
    });
  }

  if (elements.modal) {
    elements.modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-close]")) {
        closeModal();
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (elements.search) elements.search.focus();
    }
    if (event.key === "Escape") {
      closeModal();
    }
  });

  if (elements.prefTheme) {
    elements.prefTheme.addEventListener("change", (event) => {
      const preferences = getPreferences();
      preferences.theme = event.target.value;
      setPreferences(preferences);
      applyPreferences(preferences);
    });
  }

  if (elements.prefFont) {
    elements.prefFont.addEventListener("change", (event) => {
      const preferences = getPreferences();
      preferences.fontSize = event.target.value;
      setPreferences(preferences);
      applyPreferences(preferences);
    });
  }

  if (elements.prefUseFocus) {
    elements.prefUseFocus.addEventListener("change", (event) => {
      const preferences = getPreferences();
      preferences.useFocus = event.target.checked;
      setPreferences(preferences);
      if (preferences.useFocus && preferences.preferredCategories.length) {
        STATE.category = "おすすめ";
      } else if (STATE.category === "おすすめ") {
        STATE.category = "すべて";
      }
      renderChips();
      renderArticles(STATE.articles);
    });
  }

  if (elements.settingsCategories) {
    elements.settingsCategories.addEventListener("change", () => {
      const preferences = getPreferences();
      const selections = Array.from(
        elements.settingsCategories.querySelectorAll("input[type=\"checkbox\"]")
      )
        .filter((input) => input.checked)
        .map((input) => input.value);
      preferences.preferredCategories = selections;
      setPreferences(preferences);
      if (preferences.useFocus && selections.length) {
        STATE.category = "おすすめ";
      } else if (STATE.category === "おすすめ") {
        STATE.category = "すべて";
      }
      renderChips();
      renderArticles(STATE.articles);
    });
  }

  if (elements.prefReset) {
    elements.prefReset.addEventListener("click", () => {
      setPreferences({ ...DEFAULT_PREFERENCES });
      applyPreferences(DEFAULT_PREFERENCES);
      STATE.category = "すべて";
      renderChips();
      renderArticles(STATE.articles);
    });
  }

  // new toast removed

  if (elements.latestComments) {
    elements.latestComments.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-like]");
      if (!button) return;
      const id = button.dataset.like;
      if (hasLikedComment(id)) return;
      const current = getCommentLikeCount(id);
      const next = current + 1;
      setCommentLikeCount(id, next);
      setLikedComment(id);
      button.textContent = `いいね (${next})`;
      button.setAttribute("disabled", "disabled");
    });
  }
}

function initHomePage() {
  renderChips();
  renderArticles(STATE.articles);
  renderRanking(STATE.articles);
  renderLatestComments(sortArticles(STATE.articles));
}

function initCategoryPage() {
  const categoryLabel = document.body.dataset.categoryLabel;
  if (categoryLabel) {
    STATE.category = categoryLabel;
  }
  const mode = getCategorySortMode();
  STATE.sort = mode === "popular" ? "trend" : "new";
  updateCategorySortUI(mode);
  updatePaginationLinks(mode);
  renderChips();
  renderArticles(STATE.articles);
  renderTopics(STATE.articles);
}

function initTagPage() {
  const tagName = document.body.dataset.tagName;
  if (tagName) {
    STATE.tagName = tagName;
  }
  const mode = getCategorySortMode();
  STATE.sort = mode === "popular" ? "trend" : "new";
  updateCategorySortUI(mode);
  updatePaginationLinks(mode);
  renderArticles(STATE.articles);
  renderTopics(STATE.articles);
}

function initArticlePage() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const article = STATE.articles.find((item) => item.id === id) || STATE.articles[0];
  if (article) {
    renderArticleDetail(article);
  }
}

function initNextBar() {
  if (document.body.dataset.page !== "article") return;
  if (!elements.nextbar || !elements.nextbarLink) return;
  const nextUrl = document.body.dataset.nextUrl;
  const nextTitle = document.body.dataset.nextTitle;
  const nextCategory = document.body.dataset.nextCategory;
  const articleId = document.body.dataset.articleId;
  if (!nextUrl || !nextTitle || !nextCategory || !articleId) return;
  const dismissKey = `nextbar-dismissed-${articleId}`;
  if (localStorage.getItem(dismissKey) === "1") return;

  elements.nextbarLink.href = nextUrl;
  elements.nextbarTitle.textContent = nextTitle;
  elements.nextbarCategory.textContent = nextCategory;
  elements.nextbarCategory.dataset.category = nextCategory;

  let shown = false;
  const showBar = () => {
    if (shown) return;
    shown = true;
    elements.nextbar.classList.add("active");
    elements.nextbar.setAttribute("aria-hidden", "false");
    document.body.classList.add("nextbar-visible");
  };

  const onScroll = () => {
    const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollHeight <= 0) return;
    const progress = window.scrollY / scrollHeight;
    if (progress >= 0.6) showBar();
  };

  const target = document.getElementById("next-read");
  if (target && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) showBar();
        });
      },
      { rootMargin: "0px 0px -20% 0px" }
    );
    observer.observe(target);
  }

  window.addEventListener("scroll", onScroll, { passive: true });

  elements.nextbarClose.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    elements.nextbar.classList.remove("active");
    elements.nextbar.setAttribute("aria-hidden", "true");
    document.body.classList.remove("nextbar-visible");
    localStorage.setItem(dismissKey, "1");
  });
}

async function bootstrap() {
  const raw = await loadArticles();
  STATE.articles = raw
    .map(mapArticle)
    .filter((item) => item.status === "published" && CATEGORY_LABELS[item.category]);
  const preferences = getPreferences();
  applyPreferences(preferences);

  const page = document.body.dataset.page;
  if (page === "home") {
    initHomePage();
  } else if (page === "category") {
    initCategoryPage();
  } else if (page === "tag") {
    initTagPage();
  } else if (page === "article" && document.body.dataset.static !== "true") {
    initArticlePage();
  }

  bindEvents();
  initNextBar();
  if (elements.latestComments) {
    renderLatestComments(sortArticles(STATE.articles));
  }

  setInterval(() => {
    updateLastUpdated();
    simulateAutoUpdate();
  }, 15000);
}

bootstrap();
