// IMMA News Editorial Studio — find a FREE-TO-USE photograph on Wikimedia Commons and add it to the media
// library with its licence, author and source filled in from the file's own Commons record.
//
// Only freely licensed files are offered: public domain, CC0, CC BY and CC BY-SA (any version). Files that are
// non-commercial (NC), no-derivatives (ND), GFDL-only, "fair use" or marked non-free are never shown.
// Nothing is guessed: if a file's licence or author is missing from its record, it is left out.
import { sb, esc, modal, toast, errText } from "./util.js";
import { prepareImage } from "./media.js";

const API = "https://commons.wikimedia.org/w/api.php";
const FIELDS = "LicenseShortName|License|LicenseUrl|Artist|Credit|AttributionRequired|ImageDescription|Restrictions|NonFree|ObjectName";
const text = (html) => { const d = document.createElement("div"); d.innerHTML = String(html || ""); return (d.textContent || "").replace(/\s+/g, " ").trim(); };

// The licence of a Commons file, as the Studio records it, or null if it is not free to use
export function freeLicence(meta) {
  const m = meta || {}, v = (k) => String((m[k] && m[k].value) || "").trim();
  if (/^true$/i.test(v("NonFree"))) return null;
  const lic = v("License").toLowerCase(), short = v("LicenseShortName");
  if (!lic || /nc|nd|gfdl|fair|copyright/.test(lic.replace(/^cc-by(-sa)?-/, "x"))) return null;
  let type = null;
  if (lic === "cc0") type = "cc0";
  else if (/^pd/.test(lic)) type = "public-domain";
  else if (/^cc-by-sa-\d/.test(lic)) type = "cc-by-sa";
  else if (/^cc-by-\d/.test(lic)) type = "cc-by";
  if (!type) return null;
  const author = text(v("Artist"));
  if (type !== "public-domain" && type !== "cc0" && !author) return null;   // attribution needed but unknown: leave it out
  return { type, short: short || lic.toUpperCase(), url: /^https?:\/\//.test(v("LicenseUrl")) ? v("LicenseUrl") : "",
    author: author.slice(0, 200), description: text(v("ImageDescription")).slice(0, 400), restrictions: v("Restrictions"), name: text(v("ObjectName")).slice(0, 120) };
}

export async function searchCommons(query, width = 330) {
  const u = `${API}?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch=${encodeURIComponent(query + " filetype:bitmap")}` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=${width}&iiextmetadatafilter=${FIELDS}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error(`Wikimedia Commons answered HTTP ${r.status}.`);
  const j = await r.json();
  return Object.values((j.query && j.query.pages) || {})
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .map((p) => { const i = (p.imageinfo || [])[0]; if (!i) return null; const lic = freeLicence(i.extmetadata); return lic && { title: p.title, page: i.descriptionurl, thumb: i.thumburl, w: i.width, h: i.height, mime: i.mime, lic }; })
    .filter((x) => x && /^image\/(jpeg|png)$/.test(x.mime) && x.w >= 1200 && /^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(x.thumb || ""));
}

async function downloadLarge(file) {
  const u = `${API}?action=query&format=json&origin=*&titles=${encodeURIComponent(file.title)}&prop=imageinfo&iiprop=url&iiurlwidth=1600`;
  const j = await (await fetch(u)).json();
  const i = (Object.values((j.query && j.query.pages) || {})[0] || {}).imageinfo;
  const url = i && i[0] && i[0].thumburl;
  if (!/^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(url || "")) throw new Error("Wikimedia Commons did not return a download address.");
  const r = await fetch(url);
  if (!r.ok) throw new Error(`The photograph could not be downloaded (HTTP ${r.status}).`);
  const blob = await r.blob();
  return new File([blob], file.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "") + (blob.type === "image/png" ? ".png" : ".jpg"), { type: blob.type });
}

// Upload the chosen photograph to the private media library with its licence record
async function addToLibrary(file, alt) {
  const f = await downloadLarge(file);
  const { blob, width, height } = await prepareImage(f);
  const d = new Date(), today = d.toISOString().slice(0, 10);
  const path = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.webp`;
  const up = await sb.storage.from("cms-media").upload(path, blob, { contentType: "image/webp", upsert: false });
  if (up.error) throw up.error;
  const L = file.lic, sa = L.type === "cc-by-sa";
  const row = {
    path, file_name: f.name.slice(0, 200), mime: "image/webp", size_bytes: blob.size, width, height,
    title: (L.name || f.name).slice(0, 120), alt, caption: L.description.slice(0, 300),
    photographer: L.author || (L.type === "public-domain" ? "Public domain" : "Unknown (CC0)"), copyright_holder: "",
    source_url: file.page, licence_type: L.type, licence_url: L.url,
    // the site shows "photographer. attribution", so the author is not repeated here
    attribution: `Wikimedia Commons, ${L.short}`.slice(0, 300),
    commercial_use: "yes", modification: sa ? "Adaptations must be shared under the same licence (CC BY-SA)." : "",
    verified_on: today,
    notes: `Licence, author and source taken from the file's Wikimedia Commons record on ${today}.${L.restrictions ? " Commons notes restrictions: " + L.restrictions + "." : ""}`,
  };
  const { data, error } = await sb.from("cms_media").insert(row).select().single();
  if (error) throw error;
  return data;
}

// The search window. Resolves with the new media row (or null if closed).
export function findFreePhoto(suggestion = "") {
  return new Promise((resolve) => {
    const m = modal({ title: "Find a free photograph", wide: true, onClose: () => resolve(null),
      body: `<p class="hint" style="margin-top:0">Searches <b>Wikimedia Commons</b> and shows only photographs that are free to use: public domain, CC0, CC BY or CC BY-SA. Their licence, author and source are filled in from each file's Commons record, and the credit appears on the article.</p>
        <form id="fp-form" class="quick" style="margin:0 0 12px"><input id="fp-q" type="search" style="flex:1;min-width:200px" value="${esc(suggestion)}" aria-label="Search words" placeholder="For example: Nairobi skyline"><button class="btn btn-primary" type="submit">Search</button></form>
        <div id="fp-res" aria-live="polite"></div>` });
    const res = m.el.querySelector("#fp-res");
    const run = async () => {
      const q = m.el.querySelector("#fp-q").value.trim();
      if (q.length < 2) return;
      res.innerHTML = `<p class="hint">Searching…</p>`;
      let list;
      try { list = await searchCommons(q); } catch (e) { res.innerHTML = `<div class="notice bad">${esc(errText(e))}</div>`; return; }
      if (!list.length) { res.innerHTML = `<p class="hint">No free photographs found. Try simpler words (a place, an object, an institution).</p>`; return; }
      res.innerHTML = `<div class="fp-grid">${list.slice(0, 24).map((x, i) => `<button type="button" class="fp-item" data-i="${i}"><img src="${esc(x.thumb)}" alt="" loading="lazy">
          <span><b>${esc(x.lic.short)}</b> · ${esc(x.lic.author || "no author needed")}${x.lic.restrictions ? `<br><i>Check: ${esc(x.lic.restrictions.replace(/\|/g, ", "))}</i>` : ""}</span></button>`).join("")}</div>`;
      res.querySelectorAll(".fp-item").forEach((b) => (b.onclick = () => choose(list[Number(b.dataset.i)])));
    };
    const choose = (x) => {
      res.innerHTML = `<div class="grid two"><div><img src="${esc(x.thumb)}" alt="" style="width:100%;border-radius:8px"></div><div>
          <p><b>${esc(x.title.replace(/^File:/, ""))}</b></p>
          <p>Licence: <b>${esc(x.lic.short)}</b>${x.lic.url ? ` (<a href="${esc(x.lic.url)}" target="_blank" rel="noopener noreferrer">terms</a>)` : ""}<br>Author: ${esc(x.lic.author || "not required")}<br><a href="${esc(x.page)}" target="_blank" rel="noopener noreferrer">Open its Wikimedia Commons page</a></p>
          ${x.lic.restrictions ? `<div class="notice warn">Commons notes: <b>${esc(x.lic.restrictions.replace(/\|/g, ", "))}</b>. For example, identifiable people or trademarks: make sure the photograph does not suggest they are part of the story.</div>` : ""}
          <div class="field"><label for="fp-alt">Alternative text *</label><textarea id="fp-alt" rows="2" maxlength="300" placeholder="What the photograph shows, for readers who cannot see it">${esc(x.lic.description.slice(0, 200))}</textarea></div>
          <label class="check"><input type="checkbox" id="fp-ok"> The photograph suits this story and does not wrongly suggest that anyone shown is part of it.</label>
          <div class="quick" style="margin-top:10px"><button type="button" class="btn btn-primary" id="fp-use">Use this photograph</button><button type="button" class="btn btn-ghost" id="fp-back">Back to results</button></div>
          <p class="hint" id="fp-status"></p></div></div>`;
      res.querySelector("#fp-back").onclick = run;
      res.querySelector("#fp-use").onclick = async () => {
        const alt = res.querySelector("#fp-alt").value.trim();
        if (alt.length < 5) return toast("Describe the photograph in the alternative text.", "bad");
        if (!res.querySelector("#fp-ok").checked) return toast("Confirm that the photograph suits the story.", "bad");
        const btn = res.querySelector("#fp-use"); btn.disabled = true;
        res.querySelector("#fp-status").textContent = "Downloading and adding it to the media library…";
        try { const row = await addToLibrary(x, alt); toast(`Photograph added with its licence (${x.lic.short}).`, "good"); resolve(row); m.close(); }
        catch (e) { btn.disabled = false; res.querySelector("#fp-status").textContent = ""; toast(errText(e), "bad"); }
      };
    };
    m.el.querySelector("#fp-form").onsubmit = (e) => { e.preventDefault(); run(); };
    if (suggestion) run();
  });
}
