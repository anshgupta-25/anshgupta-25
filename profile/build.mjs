// Draws every profile card as an animated SVG: dark + light, desktop + phone.
// Usage:  node profile/build.mjs            (uses profile/stats.json, or sample data)
//         node profile/build.mjs --fetch    (fetches real numbers with GITHUB_TOKEN first)
// All text lives in config.json. No dependencies: Node 22+ only.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const OUT = join(DIR, "cards");
mkdirSync(OUT, { recursive: true });

const cfg = JSON.parse(readFileSync(join(DIR, "config.json"), "utf8"));
const icons = JSON.parse(readFileSync(join(DIR, "icons.json"), "utf8"));
const avatar = JSON.parse(readFileSync(join(DIR, "avatar-grid.json"), "utf8"));
const STATS_FILE = join(DIR, "stats.json");

// ---------------------------------------------------------------- themes
const THEMES = {
  dark: {
    name: "dark", bg: "#150b0c", bg2: "#0d0809", border: "#3a1d20", tile: "#1e1113", grid: "#2a1a1c",
    text: "#f7eeee", muted: "#a99798", accent: "#ff4a43", peak: "#ffc2b8", glow: 0.26, ok: "#3fb950",
    lv: ["#2a1a1c", "#5a1719", "#8c2022", "#c42b2b", "#ef3b36", "#ff7a6e"],
  },
  light: {
    name: "light", bg: "#fffaf8", bg2: "#fbeeea", border: "#efd5cd", tile: "#fdf1ed", grid: "#f1e0da",
    text: "#231a1a", muted: "#755f5a", accent: "#c92a25", peak: "#ff8d80", glow: 0.13, ok: "#1a7f37",
    lv: ["#efdfda", "#f7c4bc", "#ee8a7f", "#e0453d", "#c4211c", "#8f1512"],
  },
};
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const CH = 0.605; // width of one monospace character, in em (widest of the fonts above)

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r2 = (n) => Math.round(n * 100) / 100;
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n));

function lum(hex) {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function iconColor(hex, t) {
  const c = "#" + hex;
  if (t.name === "light") return lum(c) > 0.82 ? "#555555" : c;
  if (lum(c) < 0.18) return t.text;
  if (lum(c) >= 0.45) return c;
  const n = parseInt(hex, 16); // too dim on a dark card: mix in some white
  return "#" + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * 0.65 + 255 * 0.35).toString(16).padStart(2, "0")).join("");
}

// Splits text into lines of at most n characters.
function wrap(text, n) {
  const out = []; let line = "";
  for (const w of text.split(" ")) {
    if (line && (line + " " + w).length > n) { out.push(line); line = w; } else line = line ? line + " " + w : w;
  }
  if (line) out.push(line);
  return out;
}
const chars = (px, size) => Math.floor(px / (size * CH));

// One line of text. With `max` it shrinks a little, then truncates, so it can never leave its box.
function txt(x, y, s, { size = 13, fill, bold, anchor, max, sans, cls } = {}) {
  s = String(s);
  if (max && s.length * size * CH > max) {
    size = Math.max(size * 0.86, max / (s.length * CH));
    const n = chars(max, size);
    if (s.length > n) { console.warn(`Text shortened to fit: "${s}"`); s = s.slice(0, n - 1) + "…"; }
  }
  const c = [sans && "sans", cls].filter(Boolean).join(" ");
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${r2(size)}" fill="${fill}"${bold ? ' font-weight="700"' : ""}${anchor ? ` text-anchor="${anchor}"` : ""}${c ? ` class="${c}"` : ""}>${esc(s)}</text>`;
}
const box = (x, y, w, h, fill, rx = 2, extra = "") => `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="${rx}" fill="${fill}"${extra ? " " + extra : ""}/>`;
// Animation classes. Text only enters once and then stays; squares keep looping.
//   up/pop/flip/drop  one-shot entrances      redraw  squares vanish and rebuild every loop
//   wave              ripple of light          fx      purely decorative, hidden for reduced motion
const an = (cls, delay) => `class="${cls}" style="animation-delay:${r2(delay)}s"`;
const g = (cls, delay, body) => `<g ${an(cls, delay)}>${body}</g>`;

function css(t) {
  return `text{font-family:${MONO}}.sans{font-family:${SANS}}
.up,.pop,.flip,.drop,.redraw{transform-box:fill-box;transform-origin:center}
.up{animation:up .8s cubic-bezier(.2,.7,.2,1) both}.pop{animation:pop .6s cubic-bezier(.3,1.5,.5,1) both}
.flip{animation:flip .7s cubic-bezier(.2,.7,.2,1) both}
.redraw{animation:redraw 14s cubic-bezier(.3,1.3,.5,1) infinite both}.drop{animation:drop 14s cubic-bezier(.2,.8,.3,1) infinite both}
.wave{animation:wave 6s ease-in-out infinite}.hop{animation:hop 6s ease-in-out infinite}
.spark{opacity:0;animation:spark 5s ease-in-out infinite}.blink{animation:blink 1.1s steps(1) infinite}
.pulse{transform-box:fill-box;transform-origin:center;opacity:0;animation:pulse 2.4s ease-out infinite}
.orbit{stroke-dasharray:9 91;animation:orbit 9s linear infinite}
.shine{animation:shine 7s ease-in-out infinite}.drift{animation:drift 12s ease-in-out infinite alternate}
@keyframes up{from{opacity:0;transform:translateY(10px)}}
@keyframes pop{from{opacity:0;transform:scale(.2)}}
@keyframes flip{from{opacity:0;transform:scaleX(0)}}
@keyframes redraw{0%{opacity:0;transform:scale(.2)}5%,95%{opacity:1;transform:none}98%,100%{opacity:0;transform:scale(.2)}}
@keyframes drop{0%{opacity:0;transform:translateY(-40px)}5%,95%{opacity:1;transform:none}98%,100%{opacity:0;transform:translateY(6px)}}
@keyframes wave{0%,18%,100%{opacity:1}9%{opacity:.4}}
@keyframes hop{0%,14%,100%{transform:none}7%{transform:translateY(-5px)}}
@keyframes spark{0%,100%{opacity:0}50%{opacity:1}}
@keyframes blink{50%{fill-opacity:0}}
@keyframes pulse{0%{opacity:.7;transform:scale(1)}80%,100%{opacity:0;transform:scale(3)}}
@keyframes orbit{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
@keyframes shine{0%,55%{transform:translateX(-140px)}85%,100%{transform:translateX(900px)}}
@keyframes drift{to{transform:translate(-60px,24px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}.fx,.spark,.pulse{opacity:0!important}}`;
}

// Card frame: soft gradient, drifting red glow and a light that travels along the border.
// `show` is the display width when it differs from the drawing width.
function card(t, w, h, body, { orbit = true, show = w } = {}) {
  h = Math.round(h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${show}" height="${r2((h * show) / w)}" viewBox="0 0 ${w} ${h}">
<style>${css(t)}</style>
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.bg}"/><stop offset="1" stop-color="${t.bg2}"/></linearGradient>
<radialGradient id="gl"><stop offset="0" stop-color="${t.accent}" stop-opacity="${t.glow}"/><stop offset="1" stop-color="${t.accent}" stop-opacity="0"/></radialGradient>
<linearGradient id="sh"><stop offset="0" stop-color="${t.peak}" stop-opacity="0"/><stop offset=".5" stop-color="${t.peak}" stop-opacity=".2"/><stop offset="1" stop-color="${t.peak}" stop-opacity="0"/></linearGradient>
<clipPath id="cl"><rect width="${w}" height="${h}" rx="16"/></clipPath></defs>
<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="16" fill="url(#bg)" stroke="${t.border}" stroke-width="1.5"/>
<g clip-path="url(#cl)"><ellipse class="drift" cx="${w * 0.88}" cy="0" rx="${w * 0.42}" ry="${Math.min(200, h * 0.8)}" fill="url(#gl)"/></g>
${orbit ? `<rect class="orbit fx" x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="16" pathLength="100" fill="none" stroke="${t.accent}" stroke-width="1.5" stroke-linecap="round"/>` : ""}
${body}
</svg>
`;
}
function heading(t, L, title, cmd, sample) {
  const x = L.pad, y = 38, tx = x + 20, cx = tx + title.length * 16 * CH + 12;
  const right = L.w - L.pad - (sample ? 108 : 0);
  let out = box(x, y - 11, 11, 11, t.accent, 2.5, 'class="pulse"') + box(x, y - 11, 11, 11, t.accent, 2.5) + txt(tx, y, title, { size: 16, fill: t.text, bold: true });
  if (cx + cmd.length * 12.5 * CH <= right) out += txt(cx, y, cmd, { size: 12.5, fill: t.muted });
  if (sample) out += box(L.w - L.pad - 98, 21, 98, 24, t.tile, 12, `stroke="${t.border}"`) + txt(L.w - L.pad - 49, 37, "sample data", { size: 12, fill: t.muted, anchor: "middle" });
  return out;
}
const tile = (t, x, y, w, h) => box(x, y, w, h, t.tile, 12, `stroke="${t.border}"`);
// Two layouts. Phone cards are redrawn for a narrow screen instead of being shrunk.
const DESKTOP = { w: 840, pad: 26, m: false };
const PHONE = { w: 380, pad: 20, m: true };

// 5x7 pixel font
const FONT = {
  A: ["01110","10001","10001","11111","10001","10001","10001"], B: ["11110","10001","10001","11110","10001","10001","11110"],
  C: ["01111","10000","10000","10000","10000","10000","01111"], D: ["11110","10001","10001","10001","10001","10001","11110"],
  E: ["11111","10000","10000","11110","10000","10000","11111"], F: ["11111","10000","10000","11110","10000","10000","10000"],
  G: ["01111","10000","10000","10111","10001","10001","01111"], H: ["10001","10001","10001","11111","10001","10001","10001"],
  I: ["11111","00100","00100","00100","00100","00100","11111"], J: ["00111","00010","00010","00010","00010","10010","01100"],
  K: ["10001","10010","10100","11000","10100","10010","10001"], L: ["10000","10000","10000","10000","10000","10000","11111"],
  M: ["10001","11011","10101","10101","10001","10001","10001"], N: ["10001","11001","10101","10011","10001","10001","10001"],
  O: ["01110","10001","10001","10001","10001","10001","01110"], P: ["11110","10001","10001","11110","10000","10000","10000"],
  Q: ["01110","10001","10001","10001","10101","10010","01101"], R: ["11110","10001","10001","11110","10100","10010","10001"],
  S: ["01111","10000","10000","01110","00001","00001","11110"], T: ["11111","00100","00100","00100","00100","00100","00100"],
  U: ["10001","10001","10001","10001","10001","10001","01110"], V: ["10001","10001","10001","10001","10001","01010","00100"],
  W: ["10001","10001","10001","10101","10101","10101","01010"], X: ["10001","10001","01010","00100","01010","10001","10001"],
  Y: ["10001","10001","01010","00100","00100","00100","00100"], Z: ["11111","00001","00010","00100","01000","10000","11111"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

// ---------------------------------------------------------------- data
function sampleStats() {
  seed = 42;
  const days = [];
  const start = new Date(); start.setUTCDate(start.getUTCDate() - 364);
  for (let i = 0; i < 365; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    const busy = rand();
    days.push({ date: d.toISOString().slice(0, 10), count: busy < 0.35 ? 0 : Math.floor(busy * busy * 12) });
  }
  return {
    sample: true, commits: 640, prs: 48, issues: 21, stars: 36, repos: 24,
    languages: [["Python", 38], ["TypeScript", 24], ["JavaScript", 18], ["Java", 9], ["Other", 11]],
    days,
  };
}

async function fetchStats(login) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is not set");
  const query = `query($login:String!){user(login:$login){
    repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){totalCount nodes{stargazerCount
      languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}
    pullRequests{totalCount} issues{totalCount}
    contributionsCollection{totalCommitContributions restrictedContributionsCount
      contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  const u = json.data.user;
  const langSize = {};
  let stars = 0;
  for (const r of u.repositories.nodes) {
    stars += r.stargazerCount;
    // notebooks store their outputs, so their size would drown out real code
    for (const e of r.languages.edges) if (e.node.name !== "Jupyter Notebook") langSize[e.node.name] = (langSize[e.node.name] || 0) + e.size;
  }
  const total = Object.values(langSize).reduce((a, b) => a + b, 0) || 1;
  let langs = Object.entries(langSize).sort((a, b) => b[1] - a[1]).map(([n, s]) => [n, Math.round((s / total) * 100)]);
  const top = langs.slice(0, 5);
  const other = 100 - top.reduce((a, b) => a + b[1], 0);
  if (other > 0) top.push(["Other", other]);
  const cc = u.contributionsCollection;
  return {
    sample: false,
    fetchedAt: new Date().toISOString(),
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    stars,
    repos: u.repositories.totalCount,
    languages: top.length ? top : [["Other", 100]],
    days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
  };
}

// ---------------------------------------------------------------- cards
// Mixes a list of colours: p = 0 gives the first, p = 1 the last.
function ramp(list, p) {
  const f = Math.max(0, Math.min(1, p)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f)), k = f - i;
  const c = (h, s) => (parseInt(h.slice(1), 16) >> s) & 255;
  return "#" + [16, 8, 0].map((s) => Math.round(c(list[i], s) * (1 - k) + c(list[i + 1], s) * k).toString(16).padStart(2, "0")).join("");
}
function headerCard(t, L) {
  const light = t.name === "light", words = cfg.fullName.toUpperCase().split(" ");
  const cols = Math.max(...words.map((w) => w.length * 6 - 1)), rows = words.length * 9 - 2;
  const size = L.m ? 262 : 316, px = L.m ? (L.w - size) / 2 : 30, py = 30;
  const left = L.m ? L.pad : px + size + 36, avail = L.w - left - L.pad;

  // portrait on a dark screen in both themes, so the face always glows
  // avatar-grid.json holds brightness 1-100 per cell, 0 for background
  const n = avatar.length, st = size / n, cs = r2(st - 0.55), tones = ["#3d0d11", "#6d161b", "#b32629", "#ee4a42", "#ff8a7b", "#ffc9bc", "#fff3ee"];
  let body = `<defs><radialGradient id="scr" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#5c1518"/><stop offset=".6" stop-color="#26090c"/><stop offset="1" stop-color="#120607"/></radialGradient>
<pattern id="pg" x="${px}" y="${py}" width="${r2(st * 2)}" height="${r2(st * 2)}" patternUnits="userSpaceOnUse"><circle cx="${r2(st)}" cy="${r2(st)}" r=".9" fill="#ff7466" opacity=".16"/></pattern>
<clipPath id="pc"><rect x="${px}" y="${py}" width="${size}" height="${size}" rx="18"/></clipPath></defs>`;
  const diag = [];
  avatar.forEach((row, i) => row.forEach((v, j) => {
    if (!v) return;
    const fill = ramp(tones, Math.round(Math.max(0, (v - 5) / 72) ** 0.85 * 16) / 16);
    ((diag[(i + j) >> 1] ??= {})[fill] ??= []).push(`M${r2(px + j * st)} ${r2(py + i * st)}h${cs}v${cs}h-${cs}z`);
  }));
  let face = "";
  diag.forEach((byFill, d) => {
    face += g("pop", 0.1 + d * 0.025, g("wave", 2.5 + d * 0.035, Object.entries(byFill).map(([f, p]) => `<path fill="${f}" d="${p.join("")}"/>`).join("")));
  });
  body += box(px, py, size, size, "url(#scr)", 18) + `<g clip-path="url(#pc)"><rect x="${px}" y="${py}" width="${size}" height="${size}" fill="url(#pg)"/>${face}</g>`
    + box(px, py, size, size, "none", 18, `stroke="${light ? "#c4211c" : "#7a2326"}" stroke-width="1.5"`);

  // full name, one word per line, coloured from top to bottom
  const ns = Math.min(15.2, (avail + 1) / cols), cw = r2(ns - 1.2), ny = L.m ? py + size + 28 : py + 2;
  const shades = light ? ["#ff5a4f", "#d92f2a", "#8f1512"] : ["#ffc9be", "#ff5a50", "#c42b2b"];
  words.forEach((word, wi) => {
    const top = wi * 9;
    [...word].forEach((ch, li) => {
      for (let c = 0; c < 5; c++) {
        let lit = "";
        (FONT[ch] || FONT[" "]).forEach((row, r) => { if (row[c] === "1") lit += box(left + (li * 6 + c) * ns, ny + (top + r) * ns, cw, cw, ramp(shades, r / 6), 2.5); });
        const k = li * 6 + c + wi * 6;
        if (lit) body += g("pop", 0.4 + k * 0.035, g("hop", 2.5 + k * 0.06, lit));
      }
    });
    // spare columns after a short word become a small twinkling field
    seed = 11 + wi;
    for (let c = word.length * 6; c < cols; c++) for (let r = 0; r < 7; r++) {
      const x = left + c * ns, y = ny + (top + r) * ns;
      body += box(x, y, cw, cw, t.grid, 2.5, 'opacity=".7"');
      if (rand() < 0.6) body += box(x, y, cw, cw, t.lv[1 + Math.floor(rand() * 4)], 2.5, an("spark", rand() * 5));
    }
  });

  // tagline, university, status
  const ts = L.m ? 16 : 15, lines = wrap(cfg.tagline, chars(avail - 14, ts));
  let y = ny + rows * ns + (L.m ? 32 : 30);
  lines.forEach((l, i) => {
    const caret = i === lines.length - 1 ? `<tspan class="blink" fill="${t.accent}"> ▍</tspan></text>` : "</text>";
    body += g("up", 1.5 + i * 0.15, txt(left, y, l, { size: ts, fill: t.text, bold: true }).replace("</text>", caret));
    y += 23;
  });
  y += 3;
  body += g("up", 1.9, box(left, y - 10, 9, 9, t.accent, 2) + txt(left + 19, y, cfg.university, { size: 13, fill: t.muted, max: avail - 19 }));
  if (cfg.status) {
    y += 23;
    const dot = `cx="${left + 4.5}" cy="${r2(y - 5)}" r="4.5" fill="${t.ok}"/>`;
    body += g("up", 2.1, `<circle class="pulse" ${dot}<circle ${dot}` + txt(left + 19, y, cfg.status, { size: 13, fill: t.text, max: avail - 19 }));
  }
  return card(t, L.w, Math.max(y + 26, L.m ? 0 : py + size + 30), body);
}

function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 7);
}
function aboutCard(t, L) {
  const x0 = L.pad + 7, tx = x0 + 24;
  let y = L.m ? 74 : 78, body = "", ys = [];
  cfg.about.forEach((r, i) => {
    ys.push(y - 5);
    const mark = r.head
      ? `<circle class="pulse" cx="${x0}" cy="${y - 5}" r="7" fill="${t.accent}"/><circle cx="${x0}" cy="${y - 5}" r="7" fill="${t.bg}" stroke="${t.accent}" stroke-width="3"/>`
      : box(x0 - 6, y - 11, 12, 12, t.accent, 3);
    let s;
    if (L.m) {
      const lines = wrap(r.msg, chars(L.w - tx - L.pad, 13.5));
      s = `<text x="${tx}" y="${y}" font-size="12" fill="${t.muted}">${esc(r.when)}${r.head ? `<tspan fill="${t.accent}" font-weight="700"> (HEAD → main)</tspan>` : ` · ${hash(r.msg)}`}</text>`;
      lines.forEach((l, k) => { s += txt(tx, y + 19 + k * 18, l, { size: 13.5, fill: t.text }); });
      y += 19 + lines.length * 18 + 14;
    } else {
      const head = r.head ? "(HEAD → main) " : "";
      s = `<text x="${tx}" y="${y}" font-size="13" fill="${t.muted}">${hash(r.msg)}</text>`;
      if (head) s += txt(tx + 68, y, head, { size: 13, fill: t.accent, bold: true });
      s += txt(tx + 68 + head.length * 13 * CH, y, r.msg, { size: 13, fill: t.text, max: L.w - L.pad - 80 - (tx + 68 + head.length * 13 * CH) });
      s += txt(L.w - L.pad, y, r.when, { size: 12.5, fill: t.muted, anchor: "end" });
      y += 32;
    }
    body += g("up", 0.2 + i * 0.12, mark + s);
  });
  // branch line, with commits travelling along it
  const y0 = ys[0], len = ys.at(-1) - y0;
  let line = `<style>@keyframes run{0%{transform:translateY(${len}px);opacity:0}8%{opacity:1}92%{opacity:1}100%{transform:none;opacity:0}}.run{opacity:0;animation:run 5s ease-in-out infinite}</style>`;
  line += `<rect x="${x0 - 1.5}" y="${y0}" width="3" height="${len}" fill="${t.lv[2]}"/>`;
  for (const d of [0, 0.25, 0.5]) line += `<circle class="run fx" style="animation-delay:${1.5 + d}s" cx="${x0}" cy="${y0}" r="${r2(4 - d * 4)}" fill="${t.peak}"/>`;
  return card(t, L.w, y - (L.m ? 2 : 6), heading(t, L, "about", "git log --graph") + line + body);
}

// Experience: one tile per role, with one square for every month since the first role began.
const month = (s) => { const [y, m] = s.split("-").map(Number); return y * 12 + m - 1; };
function experienceCard(t, L) {
  const now = new Date(), cur = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const list = cfg.experience, first = Math.min(...list.map((e) => month(e.start))), n = Math.max(1, cur - first + 1);
  const x = L.pad, w = L.w - 2 * L.pad, ix = x + 20, iw = w - 40;
  let y = 58, body = heading(t, L, "experience", "git shortlog --by-role");
  list.forEach((e, i) => {
    const to = e.end ? month(e.end) : cur, live = !e.end;
    const dWidth = L.m ? iw : iw - e.when.length * 12.5 * CH - 24;
    const lines = wrap(e.desc, chars(iw, 13));
    const role = L.m ? wrap(e.role, chars(iw, 15.5)) : [e.role];
    let s = "", yy = y + 30;
    role.forEach((l) => { s += txt(ix, yy, l, { size: L.m ? 15.5 : 16, fill: t.text, bold: true, max: dWidth }); yy += 21; });
    s += txt(ix, yy, e.org, { size: 13.5, fill: t.accent, bold: true, max: iw });
    const dy = L.m ? yy + 21 : y + 30;
    if (L.m) yy += 21;
    const dx = L.m ? ix + (live ? 18 : 0) : x + w - 20;
    s += txt(dx, dy, e.when, { size: 12.5, fill: live ? t.text : t.muted, anchor: L.m ? undefined : "end" });
    if (live) {
      const cx = L.m ? ix + 5 : dx - e.when.length * 12.5 * CH - 12;
      s += `<circle class="pulse" cx="${r2(cx)}" cy="${dy - 4.5}" r="4" fill="${t.ok}"/><circle cx="${r2(cx)}" cy="${dy - 4.5}" r="4" fill="${t.ok}"/>`;
    }
    yy += 24;
    lines.forEach((l) => { s += txt(ix, yy, l, { size: 13, fill: t.muted }); yy += 19; });
    const st = Math.min(L.m ? 20 : 26, iw / n), c = Math.min(st - 3, 12);
    let sq = "";
    for (let k = 0; k < n; k++) {
      const active = first + k >= month(e.start) && first + k <= to, bx = ix + k * st;
      sq += box(bx, yy - 5, st - 3, c, t.grid, 3);
      if (active) sq += box(bx, yy - 5, st - 3, c, t.lv[live ? 5 : 4], 3, an("redraw", 0.8 + i * 0.3 + k * 0.09));
    }
    const h = yy - 5 + c + 18 - y;
    body += g("up", 0.2 + i * 0.2, tile(t, x, y, w, h) + box(x, y + 16, 3.5, h - 32, live ? t.accent : t.lv[2], 1.75) + s + sq);
    y += h + 12;
  });
  return card(t, L.w, y + 10, body);
}

function stackCard(t, L) {
  const list = cfg.stack.filter((s) => icons[s]);
  const per = L.m ? 3 : 8, gap = L.m ? 8 : 10, tw = (L.w - 2 * L.pad - (per - 1) * gap) / per, th = L.m ? 78 : 88, y0 = 60;
  let body = heading(t, L, "stack", `ls ~/stack | wc -l  # ${list.length}`);
  list.forEach((s, i) => {
    const r = Math.floor(i / per), c = i % per, x = L.pad + c * (tw + gap), y = y0 + r * (th + gap), ic = icons[s];
    body += g("flip", 0.15 + i * 0.05, tile(t, x, y, tw, th)
      + `<rect class="spark" style="animation-delay:${r2(2 + (r + c) * 0.3)}s" x="${r2(x)}" y="${y}" width="${r2(tw)}" height="${th}" rx="12" fill="none" stroke="${t.accent}" stroke-width="1.5"/>`
      + `<path transform="translate(${r2(x + tw / 2 - 15)} ${y + 14}) scale(1.25)" d="${ic.path}" fill="${iconColor(ic.hex, t)}"/>`
      + txt(x + tw / 2, y + th - 14, ic.label, { size: L.m ? 12.5 : 11.5, fill: t.text, anchor: "middle", max: tw - 6 }));
  });
  return card(t, L.w, y0 + Math.ceil(list.length / per) * (th + gap) + 14, body);
}

function statsCard(t, L, stats) {
  const items = [["commits", stats.commits], ["stars", stats.stars], ["repos", stats.repos]];
  const max = Math.max(...items.map((x) => x[1]), 1);
  const colW = (L.w - 2 * L.pad) / items.length, base = L.m ? 218 : 244, bs = L.m ? 11 : 14, gap = 3, nc = L.m ? 3 : 4;
  let body = heading(t, L, "stats", "git shortlog -sn --all", stats.sample);
  items.forEach(([label, v], i) => {
    const n = v <= 0 ? 0 : Math.max(1, Math.round((10 * Math.log10(v + 1)) / Math.log10(max + 1)));
    const cx = L.pad + colW * i + colW / 2, x0 = cx - (nc * (bs + gap) - gap) / 2;
    for (let k = 0; k < 10; k++) {
      const y = base - (k + 1) * (bs + gap);
      let ghost = "", row = "";
      for (let c = 0; c < nc; c++) { ghost += box(x0 + c * (bs + gap), y, bs, bs, t.grid, 3, 'opacity=".55"'); row += box(x0 + c * (bs + gap), y, bs, bs, t.lv[Math.min(5, 1 + Math.floor(k / 2))], 3); }
      body += ghost + (k < n ? g("drop", 0.2 + i * 0.2 + k * 0.08, row) : "");
    }
    body += g("up", 0.6 + i * 0.12, txt(cx, base + 32, fmt(v), { size: L.m ? 19 : 24, fill: t.text, bold: true, anchor: "middle" }) + txt(cx, base + 53, label, { size: 12.5, fill: t.muted, anchor: "middle", max: colW - 4 }));
  });
  body += txt(L.w / 2, base + 80, "commits: past year · public stars and repos", { size: 12, fill: t.muted, anchor: "middle", max: L.w - 2 * L.pad });
  return card(t, L.w, base + 100, body);
}

function langCard(t, L, stats) {
  const langs = stats.languages.filter((l) => l[1] > 0).slice(0, 6);
  const shades = [t.lv[5], t.lv[4], t.lv[3], t.lv[2], t.lv[1], t.muted];
  const cells = [];
  langs.forEach(([, p], li) => { for (let k = 0; k < p && cells.length < 100; k++) cells.push(li); });
  while (cells.length < 100) cells.push(langs.length - 1);
  const per = L.m ? 20 : 10, st = L.m ? (L.w - 2 * L.pad + 3) / 20 : 23, s = st - 3, y0 = 62;
  let body = heading(t, L, "languages", L.m ? "excludes notebooks" : "100 squares = 100% of code, excludes notebooks", stats.sample);
  cells.forEach((li, i) => {
    const r = Math.floor(i / per), c = i % per, x = L.pad + c * st, y = y0 + r * st;
    body += box(x, y, s, s, t.grid, 3) + box(x, y, s, s, shades[li], 3, an("redraw", 0.2 + (r + c) * 0.09));
  });
  const lx = L.m ? L.pad : L.pad + 10 * st + 44, ly = L.m ? y0 + 5 * st + 28 : y0 + 16, gapY = L.m ? 31 : 38;
  const bx = lx + (L.m ? 156 : 166), bw = L.w - L.pad - 52 - bx;
  langs.forEach(([n, p], i) => {
    const y = ly + i * gapY;
    body += g("up", 0.4 + i * 0.12, box(lx, y - 12, 14, 14, shades[i], 3.5) + txt(lx + 24, y, n, { size: 13.5, fill: t.text, max: bx - lx - 26 })
      + box(bx, y - 9, bw, 8, t.grid, 4) + box(bx, y - 9, Math.max(8, bw * (p / 100)), 8, shades[i], 4)
      + txt(L.w - L.pad, y, p + "%", { size: 13.5, fill: t.text, bold: true, anchor: "end" }));
  });
  return card(t, L.w, L.m ? ly + (langs.length - 1) * gapY + 24 : y0 + 10 * st + 22, body);
}

function streakCard(t, L, stats) {
  const days = stats.days.slice(-371), counts = days.map((d) => d.count);
  const total = counts.reduce((a, b) => a + b, 0);
  let best = 0, bestEnd = -1, run = 0;
  counts.forEach((c, i) => { run = c > 0 ? run + 1 : 0; if (run > best) { best = run; bestEnd = i; } });
  let end = counts.length - 1, cur = 0;
  if (counts[end] === 0) end--; // today may simply not have a commit yet
  for (let i = end; i >= 0 && counts[i] > 0; i--) cur++;
  const nz = counts.filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(nz.length * p))] : 1);
  const lvl = (c) => (c <= 0 ? 0 : c <= q(0.25) ? 1 : c <= q(0.5) ? 2 : c <= q(0.75) ? 3 : 4);
  const firstDow = new Date(days[0].date + "T00:00:00Z").getUTCDay();
  const allWeeks = Math.ceil((days.length + firstDow) / 7), weeks = Math.min(allWeeks, L.m ? 24 : 54), skip = allWeeks - weeks;
  const st = (L.w - 2 * L.pad + 3) / weeks, s = st - 3, y0 = 62;
  let body = heading(t, L, "streak", L.m ? `last ${weeks} weeks` : "git log --since='1 year ago'", stats.sample);
  const col = Array.from({ length: weeks }, () => ""); let hot = "";
  days.forEach((d, i) => {
    const c = Math.floor((i + firstDow) / 7) - skip, r = (i + firstDow) % 7;
    if (c < 0) return;
    const x = L.pad + c * st, y = y0 + r * st;
    col[c] += box(x, y, s, s, t.lv[lvl(d.count)], 2.5);
    if (best > 0 && i > bestEnd - best && i <= bestEnd) hot += box(x - 0.5, y - 0.5, s + 1, s + 1, t.lv[5], 2.5, `stroke="${t.text}" ${an("redraw", 0.8 + Math.min(3, (i - bestEnd + best) * 0.08))}`);
  });
  col.forEach((c, i) => { body += g("wave", 1 + i * 0.07, c); });
  body += hot;
  const by = y0 + 7 * st + 36, cw = (L.w - 2 * L.pad) / 3;
  [[best, L.m ? "longest" : "longest streak", " days"], [cur, L.m ? "current" : "current streak", " days"], [fmt(total), L.m ? "past year" : "contributions, past year", ""]].forEach(([n, label, unit], i) => {
    const x = L.pad + i * cw;
    body += g("up", 0.4 + i * 0.15, `<text x="${r2(x)}" y="${r2(by)}" font-size="${L.m ? 21 : 26}" font-weight="700" fill="${i ? t.text : t.accent}">${n}<tspan font-size="12.5" font-weight="400" fill="${t.muted}">${n === 1 ? " day" : unit}</tspan></text>` + txt(x, by + 22, label, { size: 12.5, fill: t.muted, max: cw - 8 }));
  });
  return card(t, L.w, by + 44, body);
}

// 9x9 pixel emblems for the projects. Digits are brightness levels.
const ART = {
  plane: ["000050000", "000454000", "000454000", "003454300", "034454430", "344454443", "000454000", "003454300", "000030000"],
  scan: ["001222100", "012333210", "123333321", "123333321", "123355321", "123355321", "123333321", "012333210", "001222100"],
  rupee: ["044444440", "000003400", "055555550", "000003400", "044444000", "003400000", "000340000", "000034000", "000003400"],
  ghost: ["001444100", "014444410", "044444440", "440044004", "440544054", "444444444", "444444444", "444444444", "404404404"],
  briefcase: ["000333000", "000303000", "444444444", "444444444", "444454444", "222252222", "444444444", "444444444", "333333333"],
  cursor: ["050000000", "054000000", "054400000", "054440000", "054444000", "054444400", "054440000", "050344000", "000034000"],
};
function projectCard(t, L, p, i) {
  const w = L.m ? 360 : 412, h = L.m ? 234 : 216, x = 22, as = 7;
  let body = tile(t, x - 1, 20, 9 * as + 13, 9 * as + 13);
  const art = ART[p.art];
  if (art) art.forEach((row, r) => {
    let base = "", lit = "";
    [...row].forEach((v, c) => { const X = x + 6 + c * as, Y = 27 + r * as; base += box(X, Y, as - 1, as - 1, t.grid, 1.2); if (+v) lit += box(X, Y, as - 1, as - 1, t.lv[+v], 1.2); });
    body += base + g("pop", 0.3 + r * 0.06, g("wave", 2 + i * 0.4 + r * 0.09, lit));
  });
  const bw = p.badge.length * 12 * CH + 24;
  body += box(w - 22 - bw, 20, bw, 25, t.tile, 12.5, `stroke="${t.lv[t.name === "dark" ? 2 : 1]}"`) + txt(w - 22 - bw / 2, 36.5, p.badge, { size: 12, fill: t.accent, anchor: "middle" });
  body += txt(w - 22, 92, p.url ? "↗" : "", { size: 18, fill: t.accent, anchor: "end" });
  body += g("up", 0.2, txt(x, 126, p.title, { size: 20, fill: t.text, bold: true, sans: true, max: w - 44 }));
  const lines = wrap(p.desc, chars(w - 40, 12.8));
  if (lines.length > (L.m ? 3 : 2)) console.warn(`Project text too long: ${p.title}`);
  lines.forEach((l, k) => { body += g("up", 0.35 + k * 0.1, txt(x, 149 + k * 18, l, { size: 12.8, fill: t.muted })); });
  body += txt(x, h - 17, p.tags, { size: 12, fill: t.text, max: w - 44 });
  return card(t, w, h, body, { show: L.m ? 420 : 412 });
}

function linkIcon(name, t, x, y) {
  if (icons[name]) return `<path transform="translate(${x} ${y}) scale(${r2(22 / 24)})" d="${icons[name].path}" fill="${iconColor(icons[name].hex, t)}"/>`;
  if (name === "linkedin") return box(x, y, 22, 22, "#0A66C2", 4) + txt(x + 11, y + 16.5, "in", { size: 13, fill: "#fff", bold: true, anchor: "middle", sans: true });
  return `<g fill="none" stroke="${t.accent}" stroke-width="1.8"><circle cx="${x + 11}" cy="${y + 11}" r="10"/><ellipse cx="${x + 11}" cy="${y + 11}" rx="4.5" ry="10"/><path d="M${x + 1} ${y + 11}h20"/></g>`;
}
function linkCard(t, L, l, i) {
  const w = L.m ? 152 : 200, h = 62, x = L.m ? 14 : 20;
  let body = linkIcon(l.icon, t, x, 20) + txt(x + 32, 33, l.label, { size: 14.5, fill: t.text, bold: true, sans: true }) + txt(w - x + 2, 34, "↗", { size: 14, fill: t.accent, anchor: "end" });
  for (let k = 0; k < 6; k++) body += box(x + 32 + k * 9, 42, 6.5, 6.5, t.lv[1 + (k % 5)], 1.5, an("wave", i * 0.2 + k * 0.14));
  return card(t, w, h, body);
}

function footerCard(t, L) {
  const n = L.m ? 20 : 44, st = (L.w - 2 * L.pad + 4) / n, s = st - 4, y0 = 58;
  let body = `<text x="${L.pad}" y="40" font-size="14" fill="${t.text}"><tspan fill="${t.accent}">$</tspan> git push origin main<tspan class="blink" fill="${t.accent}"> ▍</tspan></text>`;
  for (let k = 0; k < n; k++) body += box(L.pad + k * st, y0, s, s, t.grid, 3) + box(L.pad + k * st, y0, s, s, t.lv[Math.min(5, 1 + Math.floor((k / n) * 5))], 3, an("redraw", 0.3 + k * (2.4 / n)));
  const y = y0 + s + 28;
  body += txt(L.pad, y, "Everything up-to-date.", { size: 13.5, fill: t.muted });
  body += L.m ? txt(L.pad, y + 22, "Thanks for visiting.", { size: 13.5, fill: t.text, bold: true }) : txt(L.w - L.pad, y, "Thanks for visiting.", { size: 13.5, fill: t.text, bold: true, anchor: "end" });
  return card(t, L.w, y + (L.m ? 44 : 24), body);
}

function winsCard(t, L) {
  const n = cfg.wins.length, gap = 14, w = L.m ? L.w - 2 * L.pad : (L.w - 2 * L.pad - gap * (n - 1)) / n, h = L.m ? 116 : 142, y0 = 60;
  let body = heading(t, L, "wins", "git tag --list 'v*'"), clip = "";
  cfg.wins.forEach((v, i) => {
    const x = L.m ? L.pad : L.pad + i * (w + gap), y = L.m ? y0 + i * (h + 12) : y0;
    clip += `<rect x="${r2(x)}" y="${y}" width="${r2(w)}" height="${h}" rx="12"/>`;
    const lift = L.m ? 14 : 0; // phone tiles are wide enough for number and context on one line
    body += g("flip", 0.2 + i * 0.2, tile(t, x, y, w, h) + txt(x + 18, y + 46 - lift / 4, v.big, { size: 34, fill: t.accent, bold: true })
      + (L.m ? txt(x + w - 18, y + 42, v.of, { size: 13, fill: t.muted, anchor: "end" }) : txt(x + 18, y + 69, v.of, { size: 13, fill: t.muted, max: w - 36 }))
      + txt(x + 18, y + h - 41, v.title, { size: 15, fill: t.text, bold: true, max: w - 36 }) + txt(x + 18, y + h - 19, v.sub, { size: 12.5, fill: t.muted, max: w - 36 }));
  });
  const H = L.m ? y0 + n * (h + 12) + 10 : y0 + h + 24;
  body += `<clipPath id="wc">${clip}</clipPath><g clip-path="url(#wc)" class="fx"><rect class="shine" x="0" y="${y0}" width="130" height="${H}" fill="url(#sh)"/></g>`;
  return card(t, L.w, H, body);
}

function certsCard(t, L) {
  const right = L.w - L.pad, tx = L.pad + 24;
  let y = L.m ? 76 : 78, body = heading(t, L, "certifications", "git verify-commit --all");
  // 20 squares, each worth 50 points
  const bar = (c, i, x, yy, st) => Array.from({ length: 20 }, (_, k) => box(x + k * st, yy, st - 2.5, 9, t.grid, 2) + (k < Math.round(c.score / 50) ? box(x + k * st, yy, st - 2.5, 9, t.lv[k < 7 ? 3 : k < 14 ? 4 : 5], 2, an("redraw", 0.5 + i * 0.25 + k * 0.05)) : "")).join("");
  cfg.certs.forEach((c, i) => {
    const mark = `<path d="M${L.pad + 1} ${y - 5}l4 4.5 8-9" fill="none" stroke="${t.accent}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    const result = (x, yy, anchor) => c.score
      ? `<text x="${x}" y="${yy}" font-size="13" font-weight="700" fill="${t.text}"${anchor ? ` text-anchor="${anchor}"` : ""}>${c.score}<tspan fill="${t.muted}" font-weight="400">/1000</tspan></text>`
      : txt(x, yy, "passed", { size: 13, fill: t.accent, anchor });
    let s = mark;
    if (L.m) {
      s += txt(tx, y, c.name, { size: 13.5, fill: t.text, bold: true, max: right - tx }) + txt(tx, y + 20, `${c.code} · ${c.when}`, { size: 12.5, fill: t.muted }) + result(right, y + 20, "end");
      if (c.score) s += bar(c, i, tx, y + 31, (right - tx + 2.5) / 20);
    } else {
      s += txt(tx, y, c.code, { size: 13, fill: t.muted }) + txt(tx + 62, y, c.name, { size: 13, fill: t.text, max: 300 });
      s += c.score ? bar(c, i, 424, y - 9, 11.5) + result(666, y) : result(424, y);
      s += txt(right, y, c.when, { size: 12.5, fill: t.muted, anchor: "end" });
    }
    body += g("up", 0.2 + i * 0.12, s);
    y += L.m ? (c.score ? 66 : 48) : 32;
  });
  return card(t, L.w, y - (L.m ? 8 : 6), body);
}

// The README is generated too, so links and cards always match config.json.
function readme() {
  const narrow = "(max-width: 1080px)", dark = "(prefers-color-scheme: dark)";
  const pic = (n, alt, full) => `<picture><source media="${narrow} and ${dark}" srcset="profile/cards/${n}-phone-dark.svg"><source media="${narrow}" srcset="profile/cards/${n}-phone-light.svg"><source media="${dark}" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg"${full ? ' width="100%"' : ""} alt="${esc(alt)}"></picture>`;
  const full = (n, alt) => `<p align="center">\n  ${pic(n, alt, true)}\n</p>\n`;
  const link = (url, html) => (url ? `<a href="${esc(url)}">${html}</a>` : html);
  return [
    "<!-- Generated by profile/build.mjs. Edit profile/config.json instead of this file. -->\n",
    full("header", `${cfg.fullName}. ${cfg.tagline}. ${cfg.university}. ${cfg.status}`),
    full("about", "About: " + cfg.about.map((a) => `${a.msg} (${a.when})`).join("; ")),
    full("experience", "Experience: " + cfg.experience.map((e) => `${e.role}, ${e.org} (${e.when}): ${e.desc}`).join("; ")),
    `<p align="center">\n${cfg.projects.map((p, i) => "  " + link(p.url, pic(`project-${i + 1}`, `${p.title}: ${p.desc}`))).join("\n")}\n</p>\n`,
    full("wins", "Wins: " + cfg.wins.map((v) => `${v.title}, ${v.big} ${v.of}`).join("; ")),
    full("certs", "Certifications: " + cfg.certs.map((c) => `${c.name} (${c.code})`).join("; ")),
    full("stack", "Stack: " + cfg.stack.filter((s) => icons[s]).map((s) => icons[s].label).join(", ")),
    full("stats", "GitHub stats"), full("languages", "Top languages"), full("streak", "Contribution streak"),
    `<p align="center">\n${cfg.links.map((l, i) => "  " + link(l.url, pic(`link-${i + 1}`, l.label))).join("\n")}\n</p>\n`,
    full("footer", "git push origin main. Everything up-to-date. Thanks for visiting."),
  ].join("\n");
}

// ---------------------------------------------------------------- main
let stats;
if (process.argv.includes("--fetch")) {
  try {
    stats = await fetchStats(cfg.username);
    writeFileSync(STATS_FILE, JSON.stringify(stats, null, 1));
    console.log("Fetched real GitHub numbers.");
  } catch (e) {
    console.warn("Could not fetch stats, keeping the last saved numbers:", e.message);
  }
}
if (!stats) stats = existsSync(STATS_FILE) ? JSON.parse(readFileSync(STATS_FILE, "utf8")) : sampleStats();

for (const t of Object.values(THEMES)) for (const L of [DESKTOP, PHONE]) {
  const write = (name, svg) => writeFileSync(join(OUT, `${name}${L.m ? "-phone" : ""}-${t.name}.svg`), svg);
  write("header", headerCard(t, L));
  write("about", aboutCard(t, L));
  write("experience", experienceCard(t, L));
  write("stack", stackCard(t, L));
  write("wins", winsCard(t, L));
  write("certs", certsCard(t, L));
  write("stats", statsCard(t, L, stats));
  write("languages", langCard(t, L, stats));
  write("streak", streakCard(t, L, stats));
  cfg.projects.forEach((p, i) => write(`project-${i + 1}`, projectCard(t, L, p, i)));
  cfg.links.forEach((l, i) => write(`link-${i + 1}`, linkCard(t, L, l, i)));
  write("footer", footerCard(t, L));
}
writeFileSync(join(DIR, "..", "README.md"), readme());
console.log(`Cards written to profile/cards (${stats.sample ? "sample data" : "real data"}).`);
