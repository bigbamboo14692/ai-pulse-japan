// scripts/og.mjs
// OG画像を「カテゴリ + タイトル文言」で自動推定し、1200x630 PNGを生成する。
// 依存: npm i canvas
//
// 使い方（build.mjsから呼ぶ想定）:
//   import { generateOgImages } from "./scripts/og.mjs";
//   await generateOgImages({ articles, outDir, siteName });
//
// articles: [{id,title,category,created_at,status, ... , og_image? , visual_override? }]

import fs from "fs";
import path from "path";
import { createCanvas, registerFont } from "canvas";

// 任意: ローカルフォントを使う場合（環境に合わせて）
// registerFont(path.join(process.cwd(), "src/assets/fonts/ZenKakuGothicNew-Regular.ttf"), { family: "ZenKakuGothicNew" });
// registerFont(path.join(process.cwd(), "src/assets/fonts/Orbitron-Bold.ttf"), { family: "Orbitron" });

const W = 1200;
const H = 630;

const CATEGORY_VISUAL = {
  research: "breakthrough",
  product: "business",
  regulation: "regulation",
  incident: "alert",
  frontier: "breakthrough",
  issue: "vs",
  trend: "breakthrough",
  economy: "business",
  model: "breakthrough",
  usecase: "business"
};

const TITLE_RULES = [
  { re: /(悲報|終了|オワコン|失業|奪う|消える|リストラ|淘汰)/, visual: "job_loss" },
  { re: /(朗報|成功|突破|覇権|最強|爆速|革命|進化|新モデル)/, visual: "breakthrough" },
  { re: /(規制|禁止|炎上|問題|訴訟|違法|著作権|倫理)/, visual: "regulation" },
  { re: /(vs|対決|論争|賛否|どっち|派|アンチ)/, visual: "vs" },
  { re: /(注意|警告|危険|不具合|事故|障害|漏洩)/, visual: "alert" },
  { re: /(株|決算|上場|買収|資金|投資|利益|赤字)/, visual: "business" }
];

const PRESETS = {
  job_loss: { accent: "#ff5c7a", bgA: "#0b0f1f", bgB: "#3b0a1e", icon: "human_gear", pattern: "grid" },
  regulation: { accent: "#ffd166", bgA: "#0a0f1a", bgB: "#2a1f06", icon: "warning_bot", pattern: "circuit" },
  breakthrough: { accent: "#4cc9f0", bgA: "#070b18", bgB: "#082a3a", icon: "glow_chip", pattern: "circuit" },
  vs: { accent: "#b5179e", bgA: "#090b14", bgB: "#1a0b24", icon: "human_vs_bot", pattern: "split" },
  business: { accent: "#80ed99", bgA: "#07130f", bgB: "#0b2a1b", icon: "chart_up", pattern: "grid" },
  alert: { accent: "#f72585", bgA: "#0b0b12", bgB: "#2a0715", icon: "alert", pattern: "dots" },
  neutral: { accent: "#adb5bd", bgA: "#0b0f1a", bgB: "#142038", icon: "ai_dot", pattern: "dots" }
};

function inferVisualType({ category, title, visual_override }) {
  if (visual_override && PRESETS[visual_override]) return visual_override;
  let visual = CATEGORY_VISUAL[category] || "neutral";
  for (const rule of TITLE_RULES) {
    if (rule.re.test(title || "")) {
      visual = rule.visual;
      break;
    }
  }
  return visual;
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function isoToYMD(iso) {
  try {
    const d = new Date(iso);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}.${m}.${day}`;
  } catch {
    return "";
  }
}

/** 1200x630の枠で、最大3行に整形（溢れは…） */
function wrapTitle(ctx, text, maxWidth, maxLines) {
  const words = (text || "").replace(/\s+/g, " ").trim();
  if (!words) return [""];

  // 日本語は単語分割が難しいので、文字単位で安全にwrap
  const chars = Array.from(words);
  const lines = [];
  let line = "";

  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    const w = ctx.measureText(test).width;
    if (w <= maxWidth) {
      line = test;
      continue;
    }
    if (line) lines.push(line);
    line = chars[i];

    if (lines.length === maxLines) {
      // すでに最大行数 -> 末尾に…を付けて終了
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = ellipsize(ctx, last, maxWidth);
      return lines;
    }
  }

  if (line) lines.push(line);

  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    trimmed[maxLines - 1] = ellipsize(ctx, trimmed[maxLines - 1], maxWidth);
    return trimmed;
  }
  // 最終行も溢れる場合は念のため
  lines[lines.length - 1] = ellipsize(ctx, lines[lines.length - 1], maxWidth);
  return lines;
}

function ellipsize(ctx, s, maxWidth) {
  const ell = "…";
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 0 && ctx.measureText(out + ell).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + ell;
}

function drawGradientBackground(ctx, preset) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, preset.bgA);
  g.addColorStop(1, preset.bgB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawPattern(ctx, preset) {
  ctx.save();
  ctx.globalAlpha = 0.18;

  if (preset.pattern === "grid") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x <= W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  } else if (preset.pattern === "dots") {
    ctx.fillStyle = "#ffffff";
    const step = 40;
    for (let y = 20; y < H; y += step) {
      for (let x = 20; x < W; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (preset.pattern === "split") {
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(W / 2 - 2, 0, 4, H);
    ctx.globalAlpha = 0.12;
    ctx.fillRect(0, 0, W / 2, H);
    ctx.globalAlpha = 0.08;
    ctx.fillRect(W / 2, 0, W / 2, H);
  } else if (preset.pattern === "circuit") {
    // 簡易回路風（線＋ノード）
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    const paths = [
      [[80, 120], [360, 120], [360, 220], [520, 220]],
      [[940, 160], [760, 160], [760, 300], [620, 300]],
      [[120, 480], [380, 480], [380, 380], [520, 380]],
      [[1080, 460], [820, 460], [820, 360], [660, 360]]
    ];
    for (const seg of paths) {
      ctx.beginPath();
      ctx.moveTo(seg[0][0], seg[0][1]);
      for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i][0], seg[i][1]);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      for (const [x, y] of seg) {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // アクセントのソフトな光
  ctx.globalAlpha = 0.22;
  const glow = ctx.createRadialGradient(W * 0.75, H * 0.35, 30, W * 0.75, H * 0.35, 420);
  glow.addColorStop(0, preset.accent);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
}

function drawIcon(ctx, preset) {
  // 絵は不要：抽象アイコンを図形で描く（読み取りやすさ優先）
  ctx.save();
  ctx.translate(110, 150);

  const a = preset.accent;

  if (preset.icon === "glow_chip") {
    // チップ
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    roundRect(ctx, 0, 0, 180, 180, 22);
    ctx.fill();

    ctx.strokeStyle = a;
    ctx.lineWidth = 4;
    roundRect(ctx, 10, 10, 160, 160, 18);
    ctx.stroke();

    ctx.fillStyle = a;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(90, 90, 26, 0, Math.PI * 2);
    ctx.fill();

    // ピン
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i++) {
      const x = 20 + i * 28;
      ctx.beginPath();
      ctx.moveTo(x, -14);
      ctx.lineTo(x, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, 180);
      ctx.lineTo(x, 194);
      ctx.stroke();
    }
  } else if (preset.icon === "warning_bot") {
    // 警告三角＋簡易ロボ
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.beginPath();
    ctx.moveTo(90, 0);
    ctx.lineTo(180, 170);
    ctx.lineTo(0, 170);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = a;
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = a;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(84, 52, 12, 56);
    ctx.beginPath();
    ctx.arc(90, 132, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset.icon === "human_gear") {
    // 人＋歯車（抽象）
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(56, 54, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(24, 90, 64, 88);

    ctx.strokeStyle = a;
    ctx.lineWidth = 5;
    // 歯車
    const cx = 150, cy = 120, r = 34;
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8;
      const x = cx + Math.cos(ang) * (r + 10);
      const y = cy + Math.sin(ang) * (r + 10);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = a;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset.icon === "human_vs_bot") {
    // 左：人 右：AI（抽象）
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(0, 0, 180, 180);

    ctx.strokeStyle = a;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(90, 10);
    ctx.lineTo(90, 170);
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(45, 60, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(22, 90, 46, 70);

    ctx.fillStyle = "rgba(255,255,255,0.18)";
    roundRect(ctx, 110, 44, 56, 52, 12);
    ctx.fill();
    ctx.fillRect(118, 100, 40, 60);
    ctx.fillStyle = a;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(126, 70, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(150, 70, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset.icon === "chart_up") {
    // チャート上昇
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    roundRect(ctx, 0, 0, 180, 180, 22);
    ctx.fill();

    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, 150);
    ctx.lineTo(160, 150);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(20, 150);
    ctx.lineTo(20, 30);
    ctx.stroke();

    ctx.strokeStyle = a;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(26, 132);
    ctx.lineTo(70, 110);
    ctx.lineTo(100, 124);
    ctx.lineTo(150, 70);
    ctx.stroke();

    ctx.fillStyle = a;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(150, 70);
    ctx.lineTo(150, 46);
    ctx.lineTo(172, 46);
    ctx.closePath();
    ctx.fill();
  } else {
    // neutral: AI dot
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    roundRect(ctx, 0, 0, 180, 180, 22);
    ctx.fill();
    ctx.fillStyle = preset.accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(90, 90, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8;
      ctx.beginPath();
      ctx.arc(90 + Math.cos(ang) * 44, 90 + Math.sin(ang) * 44, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawTextBlock(ctx, { siteName, title, categoryLabel, dateText, preset }) {
  const left = 360;
  const rightPad = 90;
  const maxWidth = W - left - rightPad;

  // Site name
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = '600 28px "Orbitron", "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(siteName, left, 110);
  ctx.restore();

  // Title
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.font = '700 56px "Zen Kaku Gothic New", "Hiragino Sans", "Noto Sans JP", sans-serif';
  ctx.textBaseline = "top";

  const lines = wrapTitle(ctx, title, maxWidth, 3);
  const lineHeight = 70;
  const startY = 165;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], left, startY + i * lineHeight);
  }
  ctx.restore();

  // Category pill
  const pillY = 520;
  const pillH = 44;
  const pillPadX = 18;
  ctx.save();
  ctx.font = '700 22px "Zen Kaku Gothic New", "Hiragino Sans", "Noto Sans JP", sans-serif';
  const pillText = categoryLabel || "AI";
  const pillW = Math.min(ctx.measureText(pillText).width + pillPadX * 2, maxWidth * 0.6);

  // pill bg
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, left, pillY, pillW, pillH, 999);
  ctx.fill();

  // pill accent line
  ctx.fillStyle = preset.accent;
  ctx.globalAlpha = 0.85;
  roundRect(ctx, left, pillY, 8, pillH, 999);
  ctx.fill();

  // pill text
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillText(pillText, left + pillPadX, pillY + 12);
  ctx.restore();

  // date
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.70)";
  ctx.font = '600 22px "Orbitron", "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(dateText || "", left + pillW + 24, pillY + 30);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function makeOgCanvas({ siteName, title, categoryLabel, dateText, preset }) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  drawGradientBackground(ctx, preset);
  drawPattern(ctx, preset);
  drawIcon(ctx, preset);
  drawTextBlock(ctx, { siteName, title, categoryLabel, dateText, preset });

  return canvas;
}

export async function generateOgImages({
  articles,
  outDir,
  siteName = "AI Pulse Japan",
  defaultTitle = "AI Pulse Japan"
}) {
  if (!articles || !Array.isArray(articles)) throw new Error("generateOgImages: articles must be an array");
  ensureDir(outDir);

  // default.png
  {
    const preset = PRESETS.neutral;
    const canvas = makeOgCanvas({
      siteName,
      title: defaultTitle,
      categoryLabel: "AIまとめ",
      dateText: "",
      preset
    });
    fs.writeFileSync(path.join(outDir, "default.png"), canvas.toBuffer("image/png"));
  }

  for (const a of articles) {
    if (a.status !== "published") continue;

    const visualType = inferVisualType({
      category: a.category,
      title: a.title,
      visual_override: a.visual_override
    });
    const preset = PRESETS[visualType] || PRESETS.neutral;

    const canvas = makeOgCanvas({
      siteName,
      title: a.title || defaultTitle,
      categoryLabel: a.category || "AI",
      dateText: isoToYMD(a.created_at),
      preset
    });

    fs.writeFileSync(path.join(outDir, `${a.id}.png`), canvas.toBuffer("image/png"));
  }
}
