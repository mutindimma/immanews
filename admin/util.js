// IMMA News Editorial Studio — shared helpers (Supabase client, escaping, dialogs, toasts, icons)
/* global supabase, SUPABASE, IMMA_URL, IMMA_TAXONOMY */

export const cfg = typeof SUPABASE !== "undefined" ? SUPABASE : { url: "", anonKey: "" };
// A test harness may point the Studio at a local mock backend (never used on immanews.com)
const override = (() => { try { return location.hostname === "localhost" && JSON.parse(sessionStorage.getItem("imma_studio_backend") || "null"); } catch (e) { return null; } })();
export const API_URL = (override && override.url) || cfg.url;
export const sb = supabase.createClient(API_URL, (override && override.anonKey) || cfg.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "imma-studio-auth" },
});
export const U = window.IMMA_URL;
export const T = window.IMMA_TAXONOMY;
export const R = window.IMMA_RENDER;

export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const fmtDate = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "—";
export const fmtDay = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }) : "—";
export const ago = (d) => {
  if (!d) return "";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return fmtDay(d);
};

export function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  document.getElementById("toasts").appendChild(el);
  setTimeout(() => el.remove(), kind === "bad" ? 9000 : 4500);
}

// Friendly text for database / network errors
export function errText(e) {
  const m = (e && (e.message || e.error_description || e.error)) || String(e || "Something went wrong");
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "No connection to the server. Your work is kept on this device; try again when you are back online.";
  if (/JWT expired|invalid JWT|session/i.test(m)) return "Your session has expired. Please sign in again.";
  return m.replace(/^CONFLICT:\s*/, "");
}
export const isConflict = (e) => e && (e.code === "40001" || /^CONFLICT/.test(e.message || ""));

// Accessible modal dialog. Returns { el, body, close, done } — done resolves with the value passed to close().
export function modal({ title, body = "", foot = "", wide = false, onClose }) {
  const d = document.createElement("dialog");
  d.className = "modal" + (wide ? " wide" : "");
  d.setAttribute("aria-labelledby", "mh-" + Math.random().toString(36).slice(2));
  const hid = d.getAttribute("aria-labelledby");
  d.innerHTML = `<div class="modal-h"><h2 id="${hid}">${esc(title)}</h2><button type="button" class="btn btn-ghost btn-sm" data-x aria-label="Close">✕</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ""}`;
  document.body.appendChild(d);
  let resolve;
  const done = new Promise((r) => (resolve = r));
  const close = (v) => { if (d.open) d.close(); d.remove(); resolve(v); onClose && onClose(v); };
  d.addEventListener("cancel", (e) => { e.preventDefault(); close(undefined); });
  d.querySelector("[data-x]").addEventListener("click", () => close(undefined));
  d.showModal();
  return { el: d, body: d.querySelector(".modal-b"), foot: d.querySelector(".modal-f"), close, done };
}
export function confirmBox(title, text, okLabel = "Confirm", danger = false) {
  const m = modal({ title, body: `<p>${esc(text)}</p>`, foot: `<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-ok>${esc(okLabel)}</button>` });
  m.el.querySelector("[data-no]").onclick = () => m.close(false);
  m.el.querySelector("[data-ok]").onclick = () => m.close(true);
  m.el.querySelector("[data-ok]").focus();
  return m.done.then((v) => !!v);
}

// Inline SVG icons (stroke style, inherit the text colour)
const P = {
  dash: "M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z",
  plus: "M12 5v14M5 12h14",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  draft: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  import: "M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2",
  image: "M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  log: "M12 8v4l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  globe: "M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18",
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  menu: "M3 6h18M3 12h18M3 18h18",
  moon: "M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z",
  out: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  ad: "M3 7h18v10H3zM7 11h4M7 14h7",
  dir: "M4 21V8l8-5 8 5v13M9 21v-6h6v6",
  clock: "M12 7v5l3 3M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  bold: "M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z",
  italic: "M19 4h-9M14 20H5M15 4L9 20",
  underline: "M6 4v6a6 6 0 0012 0V4M4 21h16",
  strike: "M16 4H9a3 3 0 00-2.8 4M14 12a4 4 0 010 8H6M4 12h16",
  ul: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  ol: "M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1",
  quote: "M7 7H4v6h4v-3a4 4 0 00-1-3zM17 7h-3v6h4v-3a4 4 0 00-1-3z",
  link: "M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7",
  table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14",
  hr: "M3 12h18",
  video: "M3 6h13v12H3zM16 10l5-3v10l-5-3",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3",
  omega: "M5 20h4v-3a7 7 0 116 0v3h4",
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  heading: "M6 4v16M18 4v16M6 12h12",
  box: "M4 4h16v16H4zM8 9h8M8 13h8M8 17h5",
};
export const ico = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k] || ""}"/></svg>`;

// Site data the Studio reads from the public site itself (same origin)
let authorsCache;
export async function authors() {
  if (authorsCache) return authorsCache;
  try {
    const j = await (await fetch("/tools/authors.json", { cache: "no-cache" })).json();
    authorsCache = Object.entries(j).filter(([k, v]) => !k.startsWith("_") && v && v.name && v.published !== false).map(([id, v]) => ({ id, name: v.name, type: v.type || "Organization" }));
  } catch (e) { authorsCache = [{ id: "desk", name: "IMMA News Editorial Desk", type: "Organization" }]; }
  return authorsCache;
}
// Articles published before the Studio (news.js), read-only, for counts and slug checks
// Articles published before the Studio (news.js, loaded by admin/index.html as plain data), read-only
export async function legacyStories() {
  // news.js declares a global "NEWS" list (a classic-script global, visible to modules but not on window)
  // eslint-disable-next-line no-undef
  const list = typeof NEWS !== "undefined" ? NEWS : [];
  // articles migrated into the Studio carry "cms" and are listed with the Studio's own articles
  return list.filter((s) => s.title && s.date && !s.url && !s.cms);
}
export function categories() {
  const out = [];
  for (const p of (T && T.PILLARS) || []) for (const s of p.subs) for (const c of s.cats) out.push({ cat: c, pillar: p.key, pillarName: p.name, sub: s.name });
  return out;
}
export const pillarOf = (cat) => { try { return T.pillarOf(cat); } catch (e) { return null; } };
