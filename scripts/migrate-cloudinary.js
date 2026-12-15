/**
 * Moves the store's Cloudinary media to a NEW Cloudinary account (the one in .env) and
 * switches every link in the database to it. Nothing is deleted from the old account.
 *
 *   node scripts/migrate-cloudinary.js <backup-folder>                 plan only, changes nothing
 *   node scripts/migrate-cloudinary.js <backup-folder> --upload        copy files to the new account
 *   node scripts/migrate-cloudinary.js <backup-folder> --fetch-stragglers  copy files uploaded to the old
 *                                                                      account after the backup was taken
 *   node scripts/migrate-cloudinary.js <backup-folder> --rewrite-db    switch database links
 *                                                                      (saves a snapshot first)
 *   node scripts/migrate-cloudinary.js <backup-folder> --rewrite-db --undo <snapshot.json>
 *
 * <backup-folder> is the output of backup-cloudinary.js (manifest.json + the files).
 * Safe to re-run: files already in the new account are skipped.
 */
const fs = require("fs");
const path = require("path");
try {
  process.loadEnvFile(path.join(__dirname, "../.env"));
} catch {
  /* use variables already in the environment */
}
const cloudinary = require("cloudinary").v2;
const { PrismaClient } = require("@prisma/client");

const args = process.argv.slice(2);
const backupDir = args.find((a) => !a.startsWith("--"));
const doUpload = args.includes("--upload");
const doRewrite = args.includes("--rewrite-db");
const doStragglers = args.includes("--fetch-stragglers");
const undoIdx = args.indexOf("--undo");
const undoFile = undoIdx >= 0 ? args[undoIdx + 1] : null;
if (!backupDir) {
  console.error("Usage: node scripts/migrate-cloudinary.js <backup-folder> [--upload | --rewrite-db [--undo file]]");
  process.exit(1);
}

const NEW_CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
cloudinary.config({
  cloud_name: NEW_CLOUD,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, "manifest.json"), "utf8"));
const OLD_CLOUD = manifest[0].secure_url.split("/")[3];
if (OLD_CLOUD === NEW_CLOUD) {
  console.error(`.env still points at the old account (${OLD_CLOUD}). Put the NEW account's keys in .env first.`);
  process.exit(1);
}

// Cloudinary gives every account its own demo images; no point copying those.
const isDemo = (a) => a.public_id.startsWith("samples/") || /^cld-sample/.test(a.public_id) || a.public_id === "main-sample" || a.public_id === "sample";
const toMove = manifest.filter((a) => !isDemo(a));
const key = (a) => `${a.resource_type}:${a.public_id}`;
const mb = (n) => (n / 1048576).toFixed(1) + " MB";

function localFile(a) {
  const ext = a.resource_type === "raw" || !a.format ? "" : "." + a.format;
  const parts = a.public_id.split("/").map((x) => x.replace(/[<>:"|?*\\]/g, "_"));
  return path.join(backupDir, a.resource_type, ...parts) + ext;
}

async function listNew() {
  const found = new Map();
  for (const resource_type of ["image", "video", "raw"]) {
    let next_cursor;
    do {
      const res = await cloudinary.api.resources({ resource_type, type: "upload", max_results: 500, next_cursor });
      for (const r of res.resources) found.set(`${resource_type}:${r.public_id}`, r);
      next_cursor = res.next_cursor;
    } while (next_cursor);
  }
  return found;
}

async function uploadOne(a) {
  const file = localFile(a);
  if (!fs.existsSync(file) || fs.statSync(file).size !== a.bytes) throw new Error("backup file missing or wrong size");
  const opts = {
    public_id: a.public_id,
    resource_type: a.resource_type,
    type: "upload",
    overwrite: false,
    unique_filename: false,
    use_filename: false,
    invalidate: false,
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (a.resource_type === "video") return await cloudinary.uploader.upload_large(file, { ...opts, chunk_size: 20_000_000 });
      return await cloudinary.uploader.upload(file, opts);
    } catch (err) {
      if (attempt === 3) throw new Error(err.error?.message || err.message || String(err));
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

async function upload() {
  const existing = await listNew();
  const todo = toMove.filter((a) => !existing.has(key(a)));
  console.log(`Already in new account: ${toMove.length - todo.length}. To upload: ${todo.length} (${mb(todo.reduce((s, a) => s + a.bytes, 0))})`);
  let done = 0;
  const failures = [];
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const a = queue.shift();
        try {
          await uploadOne(a);
        } catch (err) {
          failures.push({ public_id: a.public_id, error: err.message });
        }
        if (++done % 25 === 0 || done === todo.length) console.log(`  ${done}/${todo.length}`);
      }
    })
  );
  console.log(`Upload finished. failed=${failures.length}`);
  if (failures.length) console.log(JSON.stringify(failures, null, 2));
}

// Compare the new account against the backup, file by file.
async function verify() {
  const found = await listNew();
  const missing = [];
  const sizeDiff = [];
  const urlMap = new Map(); // old secure_url -> new secure_url
  for (const a of toMove) {
    const r = found.get(key(a));
    if (!r) {
      missing.push(a.public_id);
      continue;
    }
    if (r.bytes !== a.bytes) sizeDiff.push({ public_id: a.public_id, old: a.bytes, new: r.bytes });
    urlMap.set(a.secure_url, r.secure_url);
  }
  return { missing, sizeDiff, urlMap, found };
}

// Reads resource type and public id out of a Cloudinary delivery URL (no transformations).
function parseCloudUrl(u) {
  const m = u.match(/\/(image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/);
  if (!m) return null;
  const resource_type = m[1];
  const public_id = resource_type === "raw" ? m[2] : m[2].replace(/\.[A-Za-z0-9]+$/, "");
  return { resource_type, public_id };
}

function makeResolver(urlMap, found) {
  return (u) => {
    if (urlMap.has(u)) return urlMap.get(u);
    const p = parseCloudUrl(u);
    return p ? found.get(`${p.resource_type}:${p.public_id}`)?.secure_url : undefined;
  };
}

const URL_RE = /https:\/\/res\.cloudinary\.com\/[^/\s"'\\)]+\/(?:image|video|raw)\/upload\/[^\s"'\\)]+/g;

function rewriteText(text, resolve, stats) {
  if (typeof text !== "string" || !text.includes("res.cloudinary.com")) return text;
  return text.replace(URL_RE, (u) => {
    if (!u.includes(`/${OLD_CLOUD}/`)) return u;
    const next = resolve(u);
    if (next) {
      stats.replaced++;
      return next;
    }
    stats.unmatched.add(u);
    return u;
  });
}

async function rewriteDb(resolve) {
  const prisma = new PrismaClient();
  const stats = { replaced: 0, unmatched: new Set() };
  const snapshot = { categories: [], products: [], orderItems: [], testimonials: [], settings: [] };
  const writes = [];
  try {
    const [cats, prods, items, tests, sets] = await Promise.all([
      prisma.category.findMany({ select: { id: true, image: true } }),
      prisma.product.findMany({ select: { id: true, images: true } }),
      prisma.orderItem.findMany({ select: { id: true, image: true } }),
      prisma.testimonial.findMany({ select: { id: true, image: true } }),
      prisma.setting.findMany({ select: { key: true, value: true } }),
    ]);
    for (const c of cats) {
      const image = rewriteText(c.image, resolve, stats);
      if (image !== c.image) {
        snapshot.categories.push({ id: c.id, image: c.image });
        writes.push(prisma.category.update({ where: { id: c.id }, data: { image } }));
      }
    }
    for (const p of prods) {
      const images = p.images.map((u) => rewriteText(u, resolve, stats));
      if (images.some((u, i) => u !== p.images[i])) {
        snapshot.products.push({ id: p.id, images: p.images });
        writes.push(prisma.product.update({ where: { id: p.id }, data: { images } }));
      }
    }
    for (const it of items) {
      const image = rewriteText(it.image, resolve, stats);
      if (image !== it.image) {
        snapshot.orderItems.push({ id: it.id, image: it.image });
        writes.push(prisma.orderItem.update({ where: { id: it.id }, data: { image } }));
      }
    }
    for (const t of tests) {
      const image = rewriteText(t.image, resolve, stats);
      if (image !== t.image) {
        snapshot.testimonials.push({ id: t.id, image: t.image });
        writes.push(prisma.testimonial.update({ where: { id: t.id }, data: { image } }));
      }
    }
    for (const s of sets) {
      const value = rewriteText(s.value, resolve, stats);
      if (value !== s.value) {
        snapshot.settings.push({ key: s.key, value: s.value });
        writes.push(prisma.setting.update({ where: { key: s.key }, data: { value } }));
      }
    }

    console.log(
      `Rows to change: categories ${snapshot.categories.length}, products ${snapshot.products.length}, order items ${snapshot.orderItems.length}, testimonials ${snapshot.testimonials.length}, settings ${snapshot.settings.length}. Links replaced: ${stats.replaced}`
    );
    if (stats.unmatched.size) {
      console.log(`Links to the old account with no copy in the new one (left unchanged): ${stats.unmatched.size}`);
      [...stats.unmatched].slice(0, 10).forEach((u) => console.log("  " + u));
    }
    if (!doRewrite) return stats.unmatched;
    if (stats.unmatched.size) {
      console.error("Refusing to change the database while some links have no copy. Fix the uploads first.");
      process.exit(1);
    }
    const snapFile = path.join(backupDir, `db-links-before-${Date.now()}.json`);
    fs.writeFileSync(snapFile, JSON.stringify(snapshot, null, 2));
    console.log(`Snapshot of original values saved: ${snapFile}`);
    for (let i = 0; i < writes.length; i += 50) await prisma.$transaction(writes.slice(i, i + 50));
    console.log(`Database updated (${writes.length} rows).`);
    return stats.unmatched;
  } finally {
    await prisma.$disconnect();
  }
}

// Files uploaded to the old account after the backup was taken: fetch them from their public
// links (no old-account keys needed) and add them to the new account under the same public id.
async function copyStragglers(urls) {
  const os = require("os");
  for (const u of urls) {
    const p = parseCloudUrl(u);
    if (!p) {
      console.log("  cannot read link, skipped:", u);
      continue;
    }
    const res = await fetch(u);
    if (!res.ok) {
      console.log(`  could not download (HTTP ${res.status}): ${u}`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const tmp = path.join(os.tmpdir(), "cld-straggler-" + Date.now() + "-" + path.basename(u));
    fs.writeFileSync(tmp, buf);
    try {
      await cloudinary.uploader.upload(tmp, { public_id: p.public_id, resource_type: p.resource_type, type: "upload", overwrite: false, unique_filename: false, use_filename: false });
      console.log(`  copied ${p.public_id} (${mb(buf.length)})`);
    } catch (err) {
      console.log(`  upload failed for ${p.public_id}: ${err.error?.message || err.message}`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
}

async function undo(file) {
  const snap = JSON.parse(fs.readFileSync(file, "utf8"));
  const prisma = new PrismaClient();
  try {
    for (const c of snap.categories) await prisma.category.update({ where: { id: c.id }, data: { image: c.image } });
    for (const p of snap.products) await prisma.product.update({ where: { id: p.id }, data: { images: p.images } });
    for (const i of snap.orderItems) await prisma.orderItem.update({ where: { id: i.id }, data: { image: i.image } });
    for (const t of snap.testimonials) await prisma.testimonial.update({ where: { id: t.id }, data: { image: t.image } });
    for (const s of snap.settings) await prisma.setting.update({ where: { key: s.key }, data: { value: s.value } });
    console.log("Database links restored from snapshot.");
  } finally {
    await prisma.$disconnect();
  }
}

(async () => {
  console.log(`Old account: ${OLD_CLOUD}  ->  New account: ${NEW_CLOUD}`);
  if (undoFile) return undo(undoFile);

  const skipped = manifest.length - toMove.length;
  console.log(`Files in backup: ${manifest.length}. Skipping ${skipped} Cloudinary demo files. To move: ${toMove.length} (${mb(toMove.reduce((s, a) => s + a.bytes, 0))})`);

  if (doUpload) await upload();

  let { missing, sizeDiff, urlMap, found } = await verify();
  console.log(`New account has ${toMove.length - missing.length} of ${toMove.length} files. Missing: ${missing.length}. Size differences: ${sizeDiff.length}`);
  if (missing.length && (doUpload || doRewrite)) console.log("Missing (first 10):", missing.slice(0, 10).join(", "));
  if (sizeDiff.length) console.log("Size differences (first 5):", JSON.stringify(sizeDiff.slice(0, 5)));

  if (doStragglers) {
    const unmatched = await rewriteDb(makeResolver(urlMap, found)); // dry pass: just collects them
    if (unmatched && unmatched.size) {
      console.log(`Copying ${unmatched.size} file(s) that were added after the backup…`);
      await copyStragglers([...unmatched]);
      ({ found } = await verify());
    }
  }

  if (doRewrite || (!doUpload && !doStragglers && missing.length === 0)) await rewriteDb(makeResolver(urlMap, found));
  else if (!doRewrite && !doStragglers) console.log("Database untouched. After the upload is complete, run again with --rewrite-db.");
  else if (doStragglers && !doRewrite) {
    console.log("Re-checking links…");
    await rewriteDb(makeResolver(urlMap, found));
  }
})().catch((err) => {
  console.error("Migration stopped:", err.error?.message || err.message || err);
  process.exit(1);
});
