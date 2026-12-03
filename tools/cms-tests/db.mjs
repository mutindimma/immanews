// Database tests for supabase/cms.sql on a real Postgres (PGlite, in memory)
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
export async function makeDb(repo) {
  const db = new PGlite();
  await db.exec(fs.readFileSync(new URL("./prelude.sql", import.meta.url), "utf8"));
  await db.exec(fs.readFileSync(repo + "/supabase/cms.sql", "utf8"));
  return db;
}
export const ED = "11111111-1111-1111-1111-111111111111", RD = "22222222-2222-2222-2222-222222222222";
export const claims = { editor2: { sub: ED, role: "authenticated", aal: "aal2" }, editor1: { sub: ED, role: "authenticated", aal: "aal1" }, reader: { sub: RD, role: "authenticated", aal: "aal2" }, anon: { role: "anon" } };
export async function as(db, who, sql, params = []) {
  const role = who === "service" ? "service_role" : who === "anon" ? "anon" : "authenticated";
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims[who] || {})]);
    if (role !== "service_role") await tx.query(`set local role ${role}`); else await tx.query(`set local role postgres`);
    return tx.query(sql, params);
  });
}
if (process.argv[1] && process.argv[1].endsWith("db.mjs")) {
  const repo = process.argv[2];
  const db = await makeDb(repo);
  let pass = 0, fail = 0;
  const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); } };
  const tryErr = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
  const fields = (o = {}) => JSON.stringify({ slug: "studio-test-article", title: "IMMA Editorial Studio test — not a news story", category: "Kenya", author_id: "desk", tags: ["test"], doc: { subtitle: "A test", excerpt: "Test excerpt", body_md: "Test paragraph. ".repeat(30) }, ...o });

  console.log("Access control");
  ok("anonymous visitor cannot read articles", (await tryErr(() => as(db, "anon", "select * from cms_articles"))) !== null);
  ok("non-admin cannot save", /not an IMMA News administrator/.test(await tryErr(() => as(db, "reader", "select * from cms_save_article(null, null, $1)", [fields()]))));
  ok("admin without MFA cannot save", /authenticator code/.test(await tryErr(() => as(db, "editor1", "select * from cms_save_article(null, null, $1)", [fields()]))));
  ok("admin without MFA sees no drafts", (await as(db, "editor1", "select count(*)::int n from cms_articles")).rows[0].n === 0);
  ok("direct insert is refused", (await tryErr(() => as(db, "editor2", "insert into cms_articles (slug, title) values ('x-y-z', 'x')"))) !== null);
  ok("publisher functions refuse a wrong key", /Not authorised/.test(await tryErr(() => as(db, "anon", "select * from cms_publisher_claim('wrong', null)"))));
  ok("anonymous cannot set the publisher key", (await tryErr(() => as(db, "anon", "select cms_set_publish_key($1)", ["x".repeat(50)]))) !== null);

  console.log("Drafts, versions and conflicts");
  let a = (await as(db, "editor2", "select * from cms_save_article(null, null, $1)", [fields()])).rows[0];
  ok("create draft", a && a.version === 1 && a.status === "draft");
  ok("bad slug refused", /web address/.test(await tryErr(() => as(db, "editor2", "select * from cms_save_article(null, null, $1)", [fields({ slug: "Bad Slug!" })]))));
  ok("duplicate slug refused", /already uses/.test(await tryErr(() => as(db, "editor2", "select * from cms_save_article(null, null, $1)", [fields()]))));
  a = (await as(db, "editor2", "select * from cms_save_article($1, 1, $2)", [a.id, fields({ title: "Edited test headline" })])).rows[0];
  ok("save increments version", a.version === 2 && a.title === "Edited test headline");
  ok("stale save refused (no silent overwrite)", /CONFLICT/.test(await tryErr(() => as(db, "editor2", "select * from cms_save_article($1, 1, $2)", [a.id, fields()]))));
  ok("revisions kept", (await as(db, "editor2", "select count(*)::int n from cms_revisions where article_id = $1", [a.id])).rows[0].n >= 2);
  ok("activity logged", (await as(db, "editor2", "select count(*)::int n from cms_activity")).rows[0].n >= 1);
  ok("audit log cannot be edited", (await tryErr(() => as(db, "editor2", "delete from cms_activity"))) !== null || (await as(db, "editor2", "select count(*)::int n from cms_activity")).rows[0].n >= 1);

  console.log("Approval and publish checks");
  ok("publish refused before approval", /not been approved/.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 2, 'publish')", [a.id]))));
  ok("approval refused with incomplete checklist", /checklist/.test(await tryErr(() => as(db, "editor2", "select * from cms_workflow($1, 2, 'approve', $2)", [a.id, JSON.stringify({ checklist: { facts: true } })]))));
  const full = { checklist: Object.fromEntries(["facts", "sources", "names_dates", "quotes", "originality", "copyright", "grammar", "headline", "seo", "final"].map((k) => [k, true])) };
  a = (await as(db, "editor2", "select * from cms_workflow($1, 2, 'approve', $2)", [a.id, JSON.stringify(full)])).rows[0];
  ok("approve with full checklist", a.status === "approved" && a.approved_version === 2 && a.approved_by === ED);
  ok("publish refused without a photograph", /featured photograph/.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 2, 'publish')", [a.id]))));
  // add an unverified picture
  await as(db, "editor2", "insert into storage.objects (bucket_id, name) values ('cms-media', '2026/12/a.webp')");
  const m = (await as(db, "editor2", "insert into cms_media (path, mime, size_bytes, width, height, title) values ('2026/12/a.webp', 'image/webp', 1000, 1600, 900, 'Test picture') returning *")).rows[0];
  a = (await as(db, "editor2", "select * from cms_save_article($1, 2, $2)", [a.id, fields({ title: "Edited test headline", featured_media: m.id })])).rows[0];
  ok("editing an approved article sends it back to draft", a.status === "draft" && a.version === 3);
  a = (await as(db, "editor2", "select * from cms_workflow($1, 3, 'approve', $2)", [a.id, JSON.stringify(full)])).rows[0];
  ok("unverified licence blocks publication", /licence/.test(await tryErr(() => as(db, "editor2", "select cms_request_publish($1, 3, 'publish')", [a.id]))));
  await as(db, "editor2", "update cms_media set alt = 'A test picture', photographer = 'IMMA News', licence_type = 'original', verified_on = current_date where id = $1", [m.id]);
  ok("media path cannot be changed by update", (await as(db, "editor2", "update cms_media set path = 'evil' where id = $1 returning path", [m.id])).rows[0].path === "2026/12/a.webp");
  const job = (await as(db, "editor2", "select cms_request_publish($1, 3, 'publish') j", [a.id])).rows[0].j;
  ok("publish request queued", !!job);
  const job2 = (await as(db, "editor2", "select cms_request_publish($1, 3, 'publish') j", [a.id])).rows[0].j;
  ok("double click returns the same job (no duplicate)", job2 === job);
  ok("editing while publishing refused", /being published/.test(await tryErr(() => as(db, "editor2", "select * from cms_save_article($1, 3, $2)", [a.id, fields()]))));
  ok("media in use cannot be deleted", /used in/.test(await tryErr(() => as(db, "editor2", "select cms_delete_media($1)", [m.id]))));

  console.log("Publisher");
  await as(db, "editor2", "select cms_set_publish_key($1)", ["k".repeat(48)]);
  ok("publisher key stored only as a hash", !(await db.query("select hash from cms_secrets")).rows[0].hash.includes("kkkk"));
  const claimed = (await as(db, "anon", "select * from cms_publisher_claim($1, null)", ["k".repeat(48)])).rows;
  ok("publisher claims the job once", claimed.length === 1 && claimed[0].id === job);
  ok("second claim gets nothing", (await as(db, "anon", "select * from cms_publisher_claim($1, null)", ["k".repeat(48)])).rows.length === 0);
  await as(db, "anon", "select cms_publisher_report($1, $2, 'Building', 'x')", ["k".repeat(48), job]);
  await as(db, "anon", "select cms_publisher_report($1, $2, 'Published', 'ok', 'done', 'https://immanews.com/news/kenya/studio-test-article/', '/news/kenya/studio-test-article/', 'abc')", ["k".repeat(48), job]);
  a = (await as(db, "editor2", "select * from cms_articles where id = $1", [a.id])).rows[0];
  ok("article marked published only after the publisher confirms", a.status === "published" && a.live_version === 3 && a.live_path === "/news/kenya/studio-test-article/");
  ok("slug locked after publication", /cannot change/.test(await tryErr(() => as(db, "editor2", "select * from cms_save_article($1, 3, $2)", [a.id, fields({ slug: "new-slug", featured_media: m.id })]))));
  a = (await as(db, "editor2", "select * from cms_save_article($1, 3, $2)", [a.id, fields({ title: "Edited after publication", featured_media: m.id })])).rows[0];
  ok("editing a published article keeps it live with pending changes", a.status === "published" && a.version === 4 && a.live_version === 3);
  ok("trash refused while published", /Unpublish/.test(await tryErr(() => as(db, "editor2", "select * from cms_workflow($1, 4, 'trash')", [a.id]))));
  const uj = (await as(db, "editor2", "select cms_request_publish($1, 4, 'unpublish') j", [a.id])).rows[0].j;
  await as(db, "anon", "select * from cms_publisher_claim($1, $2)", ["k".repeat(48), uj]);
  await as(db, "anon", "select cms_publisher_report($1, $2, 'Unpublished', '', 'done')", ["k".repeat(48), uj]);
  a = (await as(db, "editor2", "select * from cms_articles where id = $1", [a.id])).rows[0];
  ok("unpublish returns it to a private draft", a.status === "draft" && a.live_path === null && a.approved_version === null);

  console.log("Failure, restore, trash");
  a = (await as(db, "editor2", "select * from cms_workflow($1, 4, 'approve', $2)", [a.id, JSON.stringify(full)])).rows[0];
  const fj = (await as(db, "editor2", "select cms_request_publish($1, 4, 'publish') j", [a.id])).rows[0].j;
  await as(db, "anon", "select * from cms_publisher_claim($1, $2)", ["k".repeat(48), fj]);
  await as(db, "anon", "select cms_publisher_report($1, $2, 'Failed', 'Build broke', 'failed')", ["k".repeat(48), fj]);
  a = (await as(db, "editor2", "select * from cms_articles where id = $1", [a.id])).rows[0];
  ok("failed publication is recorded and the article kept", a.status === "failed" && a.title === "Edited after publication");
  const fj2 = (await as(db, "editor2", "select cms_request_publish($1, 4, 'publish') j", [a.id])).rows[0].j;
  ok("retry after failure creates a new job", fj2 && fj2 !== fj);
  await as(db, "service", "select cms_fail_job($1, 'GitHub unreachable')", [fj2]);
  const rev = (await as(db, "editor2", "select id from cms_revisions where article_id = $1 and version = 2", [a.id])).rows[0];
  a = (await as(db, "editor2", "select * from cms_restore_revision($1, 4, $2)", [a.id, rev.id])).rows[0];
  ok("restore previous version creates a new version", a.version === 5 && a.title === "Edited test headline");
  a = (await as(db, "editor2", "select * from cms_workflow($1, 5, 'trash')", [a.id])).rows[0];
  ok("move to trash", !!a.deleted_at);
  a = (await as(db, "editor2", "select * from cms_workflow($1, 5, 'untrash')", [a.id])).rows[0];
  ok("restore from trash", !a.deleted_at && a.status === "draft");
  const dup = (await as(db, "editor2", "select * from cms_workflow($1, 5, 'duplicate')", [a.id])).rows[0];
  ok("duplicate creates a separate draft", dup.slug === "studio-test-article-copy" && dup.id !== a.id);
  const dash = (await as(db, "editor2", "select cms_dashboard() d")).rows[0].d;
  ok("dashboard returns real counts", dash.media === 1 && typeof dash.drafts === "number");
  const exp = (await as(db, "editor2", "select cms_export() e")).rows[0].e;
  ok("export contains articles, revisions and media", exp.articles.length === 2 && exp.revisions.length > 3 && exp.media.length === 1);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
