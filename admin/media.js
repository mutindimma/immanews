// IMMA News Editorial Studio — media library: safe uploads, the image licence register, and the picker.
import { sb, esc, modal, toast, errText, fmtDay, confirmBox } from "./util.js";

export const LICENCES = [
  ["original", "Original IMMA News photograph"], ["public-domain", "Public domain"], ["cc0", "CC0"], ["cc-by", "CC BY"], ["cc-by-sa", "CC BY-SA"],
  ["commercial", "Commercially licensed"], ["permission", "Written permission obtained"], ["other-verified", "Other verified licence"], ["unverified", "Unverified"],
];
const LIC = Object.fromEntries(LICENCES);
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_EDGE = 2400;

// Check the real file type from its first bytes (not the name), then decode, resize and re-encode.
// Re-encoding removes hidden data such as GPS location from phone photos.
async function sniff(file) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}
export async function prepareImage(file) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 15 MB.`);
  const type = await sniff(file);
  if (!type) throw new Error(`${file.name} is not a JPG, PNG or WebP picture.`);
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) throw new Error(`${file.name} could not be opened as a picture.`);
  if (bmp.width < 600) throw new Error(`${file.name} is only ${bmp.width} px wide. Use a picture at least 600 px wide (1200 px or more is best).`);
  const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.9));
  if (!blob || blob.type !== "image/webp") throw new Error("This browser could not convert the picture. Try Chrome, Edge or Firefox.");
  return { blob, width: w, height: h };
}

export async function uploadFiles(files, onEach) {
  const done = [];
  for (const file of files) {
    try {
      const { blob, width, height } = await prepareImage(file);
      const d = new Date();
      const path = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.webp`;
      const up = await sb.storage.from("cms-media").upload(path, blob, { contentType: "image/webp", upsert: false });
      if (up.error) throw up.error;
      const title = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 120);
      const { data, error } = await sb.from("cms_media").insert({ path, file_name: file.name.slice(0, 200), mime: "image/webp", size_bytes: blob.size, width, height, title }).select().single();
      if (error) throw error;
      done.push(data);
      onEach && onEach(data, null);
    } catch (e) { onEach && onEach(null, `${file.name}: ${errText(e)}`); }
  }
  return done;
}

const urlCache = new Map();
export async function signedUrls(paths) {
  const need = paths.filter((p) => p && !(urlCache.has(p) && urlCache.get(p).exp > Date.now()));
  if (need.length) {
    const { data, error } = await sb.storage.from("cms-media").createSignedUrls(need, 3600);
    if (!error) for (const x of data || []) if (x.signedUrl) urlCache.set(x.path, { url: x.signedUrl, exp: Date.now() + 3300e3 });
  }
  return Object.fromEntries(paths.map((p) => [p, urlCache.has(p) ? urlCache.get(p).url : ""]));
}
export async function mediaByIds(ids) {
  if (!ids.length) return [];
  const { data } = await sb.from("cms_media").select("*").in("id", ids);
  return data || [];
}
export const licenceOk = (m) => m && !m.deleted_at && m.licence_type !== "unverified" && m.alt.trim() && (m.photographer.trim() || m.copyright_holder.trim());
export const creditOf = (m) => (m ? m.photographer || m.copyright_holder || "" : "");

// The licence and description form for one picture
export function editMedia(m) {
  return new Promise(async (resolve) => {
    const u = (await signedUrls([m.path]))[m.path];
    const sel = LICENCES.map(([k, v]) => `<option value="${k}"${m.licence_type === k ? " selected" : ""}>${esc(v)}</option>`).join("");
    const f = (id, label, val, hint = "", type = "text", full = false) => `<div class="field${full ? " full" : ""}"><label for="mf-${id}">${label}</label><input id="mf-${id}" type="${type}" value="${esc(val || "")}">${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
    const md = modal({
      title: "Picture details and licence", wide: true,
      body: `<div class="imp-grid"><div><img src="${esc(u)}" alt="" style="width:100%;height:auto;border-radius:8px"><p class="hint">${esc(m.file_name || "")} · ${m.width}×${m.height} px · ${(m.size_bytes / 1024).toFixed(0)} KB · added ${fmtDay(m.created_at)}</p>
        <div class="notice warn">Do not assume a picture found through Google or social media is free to use. Record exactly where it came from and what the licence allows.</div></div>
        <div class="mform">
          ${f("title", "Image title", m.title, "", "text", true)}
          <div class="field full"><label for="mf-alt">Alternative text (for blind readers) *</label><textarea id="mf-alt" rows="2" maxlength="300">${esc(m.alt)}</textarea><span class="hint">Describe what the picture shows, in one sentence.</span></div>
          <div class="field full"><label for="mf-caption">Caption</label><textarea id="mf-caption" rows="2" maxlength="400">${esc(m.caption)}</textarea></div>
          ${f("photographer", "Photographer *", m.photographer, "Or fill in the copyright holder.")}
          ${f("copyright_holder", "Copyright holder", m.copyright_holder)}
          ${f("source_url", "Original source address", m.source_url, "Where the picture was obtained.", "url", true)}
          <div class="field"><label for="mf-licence_type">Licence *</label><select id="mf-licence_type">${sel}</select></div>
          ${f("licence_url", "Licence address", m.licence_url, "", "url")}
          ${f("attribution", "Attribution required", m.attribution, "Exact wording the licence asks for, if any.", "text", true)}
          <div class="field"><label for="mf-commercial_use">Commercial use allowed</label><select id="mf-commercial_use"><option value="unknown">Not confirmed</option><option value="yes"${m.commercial_use === "yes" ? " selected" : ""}>Yes</option><option value="no"${m.commercial_use === "no" ? " selected" : ""}>No</option></select></div>
          ${f("verified_on", "Date permission was verified", m.verified_on, "", "date")}
          ${f("modification", "Modification restrictions", m.modification, "For example: no cropping, no colour changes.", "text", true)}
          <div class="field full"><label for="mf-notes">Editorial notes</label><textarea id="mf-notes" rows="2">${esc(m.notes)}</textarea></div>
        </div></div>`,
      foot: `<button type="button" class="btn btn-danger" data-del>Delete picture</button><span style="flex:1"></span><button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn btn-primary" data-ok>Save details</button>`,
    });
    md.el.querySelector("[data-no]").onclick = () => md.close();
    md.el.querySelector("[data-del]").onclick = async () => {
      if (!(await confirmBox("Delete this picture?", "It will be removed from the media library. Pictures used in an article cannot be deleted until a replacement is chosen.", "Delete", true))) return;
      const { error } = await sb.rpc("cms_delete_media", { p_id: m.id });
      if (error) return toast(errText(error), "bad");
      toast("Picture deleted.", "good"); md.close(); resolve({ deleted: true });
    };
    md.el.querySelector("[data-ok]").onclick = async () => {
      const g = (k) => md.el.querySelector("#mf-" + k).value.trim();
      const row = { title: g("title"), alt: g("alt"), caption: g("caption"), photographer: g("photographer"), copyright_holder: g("copyright_holder"), source_url: g("source_url"),
        licence_type: g("licence_type"), licence_url: g("licence_url"), attribution: g("attribution"), commercial_use: g("commercial_use"), verified_on: g("verified_on") || null, modification: g("modification"), notes: g("notes") };
      for (const k of ["source_url", "licence_url"]) if (row[k] && !/^https?:\/\//.test(row[k])) return toast("Web addresses must start with https://", "bad");
      if (row.licence_type !== "unverified" && !row.verified_on) return toast("Enter the date the licence or permission was verified.", "bad");
      const { data, error } = await sb.from("cms_media").update(row).eq("id", m.id).select().single();
      if (error) return toast(errText(error), "bad");
      toast(licenceOk(data) ? "Picture details saved." : "Saved. This picture cannot be published until the starred fields are complete and the licence is verified.", licenceOk(data) ? "good" : "");
      md.close(); resolve(data);
    };
  });
}

// Library grid (used by the Media page and the picker)
export async function renderLibrary(root, { pick } = {}) {
  root.innerHTML = `<div class="drop" id="ml-drop"><p><b>Drag pictures here</b> or <label class="btn btn-sm" for="ml-file" style="display:inline-flex">choose files</label> (JPG, PNG or WebP, up to 15 MB each; on a phone you can take or choose a photo).</p>
      <input id="ml-file" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple><p class="hint" id="ml-status" role="status"></p></div>
    <div class="toolbar-row"><input type="search" id="ml-q" placeholder="Search title, caption, photographer…" aria-label="Search pictures">
      <select id="ml-lic" aria-label="Filter by licence" style="max-width:240px"><option value="">All licences</option>${LICENCES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
    <div class="media-grid" id="ml-grid"><p>Loading…</p></div>`;
  const grid = root.querySelector("#ml-grid"), status = root.querySelector("#ml-status");
  let all = [];
  const draw = async () => {
    const q = root.querySelector("#ml-q").value.toLowerCase(), lic = root.querySelector("#ml-lic").value;
    const list = all.filter((m) => (!lic || m.licence_type === lic) && (!q || [m.title, m.caption, m.photographer, m.copyright_holder, m.file_name, m.alt].join(" ").toLowerCase().includes(q)));
    const urls = await signedUrls(list.map((m) => m.path));
    grid.innerHTML = list.length ? list.map((m) => `<button type="button" class="mitem" data-id="${m.id}"><img src="${esc(urls[m.path])}" alt="" loading="lazy"><span><b>${esc(m.title || m.file_name || "Untitled")}</b>${licenceOk(m) ? `<span class="badge published">${esc(LIC[m.licence_type])}</span>` : '<span class="badge failed">Licence needed</span>'}</span></button>`).join("") : "<p>No pictures yet.</p>";
    grid.querySelectorAll(".mitem").forEach((b) => (b.onclick = async () => {
      const m = all.find((x) => x.id === b.dataset.id);
      if (pick) return pick(m, urls[m.path]);
      const r = await editMedia(m);
      if (r) await load();
    }));
  };
  const load = async () => {
    const { data, error } = await sb.from("cms_media").select("*").is("deleted_at", null).order("created_at", { ascending: false }).limit(500);
    if (error) { grid.innerHTML = `<p class="error-text">${esc(errText(error))}</p>`; return; }
    all = data || [];
    await draw();
  };
  const handle = async (files) => {
    if (!files.length) return;
    status.textContent = `Uploading ${files.length} picture(s)…`;
    const errs = [];
    const added = await uploadFiles([...files], (m, err) => { if (err) errs.push(err); });
    status.textContent = `${added.length} uploaded.${errs.length ? " " + errs.join(" ") : ""}${added.length ? " Add the licence details next." : ""}`;
    await load();
    if (added.length === 1) { const r = await editMedia(added[0]); if (r) await load(); if (pick && r && !r.deleted) pick(r, (await signedUrls([r.path]))[r.path]); }
  };
  root.querySelector("#ml-file").onchange = (e) => handle(e.target.files);
  const drop = root.querySelector("#ml-drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); handle(e.dataTransfer.files); });
  root.querySelector("#ml-q").oninput = draw;
  root.querySelector("#ml-lic").onchange = draw;
  await load();
  return { reload: load };
}

export function pickMedia() {
  return new Promise((resolve) => {
    const m = modal({ title: "Choose a picture", wide: true, body: '<div id="pk"></div>' });
    renderLibrary(m.el.querySelector("#pk"), { pick: (media, url) => { m.close(); resolve({ media, url }); } });
    m.done.then(() => resolve(null));
  });
}

export function licenceCsv(rows) {
  const cols = ["id", "title", "file_name", "alt", "caption", "photographer", "copyright_holder", "source_url", "licence_type", "licence_url", "attribution", "commercial_use", "modification", "verified_on", "notes", "created_at", "deleted_at"];
  // a leading = + - @ would be run as a formula by spreadsheet programs: neutralise it
  const q = (v) => { let t = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\r\n");
}
