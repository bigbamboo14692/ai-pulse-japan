# AI Pulse Japan (Templates + Draft Flow)

## Goal
- Fix the local UI as static templates.
- Generate draft articles in another process (DB/JSON + admin UI).
- Publish only after human approval.

## Front (templates)
- `index.html`: top page (new/popular/category)
- `article.html`: article detail
- `category.html`: category list
- `assets/`: CSS/JS/images

The front renders from a JSON feed so it can connect to any backend later.

## Data shape (minimum)
```
{
  "id": "20251223-001",
  "title": "【悲報】生成AI、ついに〇〇を超える",
  "category": "ai-news",
  "created_at": "2025-12-23T12:00:00+09:00",
  "status": "draft",
  "content_html": "<div class='res'>...</div>",
  "tags": ["ChatGPT", "生成AI"],
  "source_url": "https://example.com/thread",
  "risk_flags": ["pii_checked", "toxicity_checked"]
}
```

## Local data
- `data/articles.json` is used when served via HTTP.
- When opened as a file, the app falls back to built-in demo data.

## Draft ingest (half-auto)
Create draft articles from RSS feeds and manual URLs.

```
npm run ingest
```

Manual URL input:
```
node scripts/ingest.mjs --url "https://example.com" --title "Title" --source "Site Name"
```

Optional AI summary:
- set `OPENAI_API_KEY` and `OPENAI_MODEL` before running.
- drafts are saved with `status: "draft"` and require manual publish.

## Admin (future)
- Draft queue
- Source input + AI formatting
- Save draft
- Approve & publish (manual)
