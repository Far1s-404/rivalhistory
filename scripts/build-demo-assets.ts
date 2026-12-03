/**
 * Renders the demo storefront pages and product illustrations with Playwright (real screenshots of real
 * HTML) into demo-assets/. Run once by the developer: npx tsx scripts/build-demo-assets.ts
 * The app ships the output; loading demo data never needs a browser.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { DEMO_COMPETITORS, stateAt, versionsFor, money, type Kind, type DemoCompetitor, type ShopState } from "../lib/demo/story";

const OUT = path.resolve("demo-assets");

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("")}`;
}

export function garment(kind: Kind, color: string): string {
  const d = shade(color, -40), l = shade(color, 30);
  const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${color}"/></linearGradient><filter id="s"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-opacity=".22"/></filter></defs><rect width="400" height="400" fill="#efebe4"/><g filter="url(#s)">${inner}</g></svg>`;
  const f = 'fill="url(#g)" stroke="' + d + '" stroke-width="3" stroke-linejoin="round"';
  switch (kind) {
    case "tee": return wrap(`<path ${f} d="M140 70 L95 95 L50 150 L90 180 L115 155 L115 340 L285 340 L285 155 L310 180 L350 150 L305 95 L260 70 Q200 110 140 70Z"/><path d="M140 70 Q200 110 260 70" fill="none" stroke="${d}" stroke-width="4"/>`);
    case "shirt": return wrap(`<path ${f} d="M145 65 L90 90 L45 190 L90 205 L112 160 L112 345 L288 345 L288 160 L310 205 L355 190 L310 90 L255 65 L200 105Z"/><path d="M200 105 L200 345 M145 65 L200 105 L255 65" fill="none" stroke="${d}" stroke-width="3"/><circle cx="200" cy="150" r="4" fill="${d}"/><circle cx="200" cy="200" r="4" fill="${d}"/><circle cx="200" cy="250" r="4" fill="${d}"/>`);
    case "hoodie": return wrap(`<path ${f} d="M150 60 L90 90 L40 230 L85 245 L110 185 L110 350 L290 350 L290 185 L315 245 L360 230 L310 90 L250 60 Q200 130 150 60Z"/><path d="M150 60 Q200 20 250 60 Q200 130 150 60Z" fill="${d}" opacity=".55"/><path d="M135 285 H265 V345 H135Z" fill="none" stroke="${d}" stroke-width="3"/><path d="M185 125 V175 M215 125 V175" stroke="${d}" stroke-width="4" stroke-linecap="round"/>`);
    case "shorts": return wrap(`<path ${f} d="M110 100 H290 L315 305 H215 L200 205 L185 305 H85Z"/><path d="M110 125 H290" stroke="${d}" stroke-width="4"/><path d="M200 125 V205" stroke="${d}" stroke-width="3"/>`);
    case "joggers": return wrap(`<path ${f} d="M120 55 H280 L310 345 H232 L200 150 L168 345 H90Z"/><path d="M120 85 H280" stroke="${d}" stroke-width="5"/><path d="M90 345 H168 M232 345 H310" stroke="${d}" stroke-width="10"/>`);
    case "socks": return wrap(`<path ${f} d="M135 50 H215 V230 L295 275 Q325 300 295 330 Q265 355 235 335 L130 265 Q115 255 115 235Z"/><path d="M135 85 H215 M135 115 H215" stroke="${l}" stroke-width="8"/>`);
    case "cap": return wrap(`<path ${f} d="M80 235 Q75 110 200 100 Q325 110 320 235Z"/><path d="M80 235 Q200 215 320 235 L395 262 Q300 290 200 262 Q120 245 80 235Z" fill="${d}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/><circle cx="200" cy="100" r="9" fill="${d}"/>`);
    case "beanie": return wrap(`<path ${f} d="M85 250 Q80 80 200 80 Q320 80 315 250Z"/><rect x="75" y="235" width="250" height="60" rx="14" fill="${d}"/><path d="M110 235 V295 M145 235 V295 M180 235 V295 M215 235 V295 M250 235 V295 M285 235 V295" stroke="${l}" stroke-width="3" opacity=".6"/><circle cx="200" cy="72" r="26" fill="${l}" stroke="${d}" stroke-width="3"/>`);
    case "mug": return wrap(`<path ${f} d="M110 120 H270 L262 320 Q260 345 235 345 H145 Q120 345 118 320Z"/><path d="M270 150 Q335 150 335 210 Q335 270 262 275" fill="none" stroke="${d}" stroke-width="16" stroke-linecap="round"/><ellipse cx="190" cy="120" rx="80" ry="14" fill="${d}" opacity=".6"/>`);
    case "plate": return wrap(`<ellipse cx="200" cy="215" rx="165" ry="150" ${f}/><ellipse cx="200" cy="215" rx="120" ry="104" fill="${l}" stroke="${d}" stroke-width="3" opacity=".85"/>`);
    case "bowl": return wrap(`<path ${f} d="M50 150 H350 Q345 300 270 335 Q200 355 130 335 Q55 300 50 150Z"/><ellipse cx="200" cy="150" rx="150" ry="26" fill="${d}" opacity=".65"/><ellipse cx="200" cy="156" rx="125" ry="18" fill="${l}" opacity=".6"/>`);
    case "planter": return wrap(`<path ${f} d="M95 190 H305 L285 345 H115Z"/><rect x="85" y="165" width="230" height="38" rx="10" fill="${d}"/><path d="M200 165 Q180 90 130 80 Q150 130 200 165 M200 165 Q215 70 270 55 Q255 125 200 165" fill="#3f6b4a" stroke="#2c4d35" stroke-width="3"/>`);
    case "teaset": return wrap(`<path ${f} d="M80 170 H220 L212 260 Q210 285 185 285 H115 Q90 285 88 260Z"/><path d="M220 190 Q255 190 255 220 Q255 250 214 252" fill="none" stroke="${d}" stroke-width="10" stroke-linecap="round"/><path d="M250 210 H360 L350 330 Q348 350 325 350 H285 Q262 350 260 330Z" ${f}/><path d="M235 120 Q255 100 235 80" fill="none" stroke="${d}" stroke-width="3" opacity=".5"/>`);
  }
}

function productCard(p: { name: string; price: number; kind: Kind; color: string; soldOut?: boolean }, accent: string) {
  const img = `data:image/svg+xml;base64,${Buffer.from(garment(p.kind, p.color)).toString("base64")}`;
  return `<div class="card"><div class="img"><img src="${img}"/>${p.soldOut ? '<span class="so">Sold out</span>' : ""}</div><div class="n">${p.name}</div><div class="p" style="${p.soldOut ? "color:#999" : ""}">${money(p.price)}</div></div>`;
}

const base = (c: DemoCompetitor, body: string, path2: string) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;font-family:Georgia,'Times New Roman',serif;background:${c.bg};color:#1d1d1d;width:1280px}
.top{display:flex;align-items:center;gap:28px;padding:20px 48px;border-bottom:1px solid #0001;font-family:Helvetica,Arial,sans-serif;font-size:14px}
.logo{font-size:22px;font-weight:700;letter-spacing:.04em;color:${c.accent};margin-right:auto;font-family:Georgia,serif}
.ban{background:${c.accent};color:#fff;text-align:center;padding:10px;font:600 13px Helvetica,Arial,sans-serif;letter-spacing:.05em}
.hero{padding:90px 48px 60px}h1{font-size:64px;margin:0 0 14px;max-width:760px;line-height:1.05}.sub{font-size:22px;color:#555;margin-bottom:32px}
.cta{display:inline-block;background:${c.accent};color:#fff;padding:16px 34px;font:600 16px Helvetica,Arial,sans-serif;border-radius:4px}
.feat{margin:40px 48px;padding:22px 26px;border:1px solid ${c.accent}66;border-radius:6px;font:16px Helvetica,Arial,sans-serif;color:#333;background:#fff8}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:22px;padding:30px 48px}.card .img{position:relative;border-radius:6px;overflow:hidden}.card img{width:100%;display:block}
.so{position:absolute;top:10px;left:10px;background:#111;color:#fff;font:600 11px Helvetica,Arial,sans-serif;padding:4px 8px;border-radius:3px}
.n{margin-top:10px;font-size:18px}.p{font:600 16px Helvetica,Arial,sans-serif;margin-top:4px}
h2{margin:36px 48px 0;font-size:34px}.foot{padding:28px 48px;font:12px Helvetica,Arial,sans-serif;color:#888;border-top:1px solid #0001;margin-top:30px}
</style>${body}<div class="foot">${c.domain}${path2} - demo storefront rendered by RivalHistory (fictional store, not a real website)</div>`;

export function homeHtml(c: DemoCompetitor, s: ShopState) {
  const strip = s.products.slice(0, 4).map((p) => productCard(p, c.accent)).join("");
  return base(c, `${s.home.banner ? `<div class="ban">${s.home.banner}</div>` : ""}<div class="top"><span class="logo">${c.name}</span><span>Shop</span><span>About</span><span>Journal</span></div>
<div class="hero"><h1>${s.home.headline}</h1><div class="sub">${s.home.sub}</div><span class="cta">${s.home.cta}</span></div>
${s.home.feature ? `<div class="feat"><b>New:</b> ${s.home.feature}</div>` : ""}<div class="grid">${strip}</div>`, "/");
}
export function shopHtml(c: DemoCompetitor, s: ShopState) {
  return base(c, `${s.home.banner ? `<div class="ban">${s.home.banner}</div>` : ""}<div class="top"><span class="logo">${c.name}</span><span>Shop</span><span>About</span></div><h2>All products (${s.products.length})</h2><div class="grid">${s.products.map((p) => productCard(p, c.accent)).join("")}</div>`, "/shop");
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  fs.mkdirSync(path.join(OUT, "img"), { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const seen = new Set<string>();
  for (const c of DEMO_COMPETITORS) {
    for (const pg of ["home", "shop"] as const) {
      for (const v of versionsFor(c, pg)) {
        const s = stateAt(c, v.day);
        await page.setContent(pg === "home" ? homeHtml(c, s) : shopHtml(c, s), { waitUntil: "load" });
        const png = await page.screenshot({ fullPage: true });
        const jpg = await sharp(png).jpeg({ quality: 68 }).toBuffer();
        fs.writeFileSync(path.join(OUT, "shots", `${c.key}-${pg}-${v.index}.jpg`), jpg);
      }
    }
    for (const p of [...c.products, ...c.events.flatMap((e) => (e.type === "added" ? [e.product] : []))]) {
      const k = `${p.kind}-${p.color.slice(1)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const png = await sharp(Buffer.from(garment(p.kind, p.color))).resize(480, 480).png().toBuffer();
      fs.writeFileSync(path.join(OUT, "img", `${k}.webp`), await sharp(png).webp({ quality: 72 }).toBuffer());
    }
  }
  await browser.close();
  console.log("assets:", fs.readdirSync(path.join(OUT, "shots")).length, "shots,", fs.readdirSync(path.join(OUT, "img")).length, "images");
}
if (process.argv[1]?.includes("build-demo-assets")) main().catch((e) => { console.error(e); process.exit(1); });
