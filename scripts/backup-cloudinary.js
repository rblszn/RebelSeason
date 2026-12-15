/**
 * Backs up every Cloudinary asset (original quality) to a local folder, plus a map of
 * which product / category / banner uses which file.
 *
 *   node scripts/backup-cloudinary.js --list              count + size only (no bandwidth used)
 *   node scripts/backup-cloudinary.js "D:\\backups\\x"     download everything (resumable)
 *
 * Re-running skips files that already downloaded completely, so it is safe to stop and
 * start again. Nothing is changed or deleted on Cloudinary or in the database.
 */
const fs = require("fs");
const path = require("path");
try {
  process.loadEnvFile(path.join(__dirname, "../.env")); // Node 20.12+, no dotenv package needed
} catch {
  /* fall back to variables already in the environment */
}
const cloudinary = require("cloudinary").v2;
const { PrismaClient } = require("@prisma/client");

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const args = process.argv.slice(2);
const listOnly = args.includes("--list");
const imagesOnly = args.includes("--images-only"); // skip videos to save Cloudinary bandwidth
const outDir = args.find((a) => !a.startsWith("--")) || path.join(__dirname, "../cloudinary-backup");
const CONCURRENCY = 4;

const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1) + " MB";

async function listAll() {
  const assets = [];
  for (const resource_type of ["image", "video", "raw"]) {
    let next_cursor;
    do {
      const res = await cloudinary.api.resources({ resource_type, type: "upload", max_results: 500, next_cursor });
      for (const r of res.resources) {
        assets.push({
          resource_type,
          public_id: r.public_id,
          format: r.format || null,
          bytes: r.bytes,
          width: r.width ?? null,
          height: r.height ?? null,
          created_at: r.created_at,
          secure_url: r.secure_url,
        });
      }
      next_cursor = res.next_cursor;
    } while (next_cursor);
  }
  return assets;
}

function localPath(a) {
  // raw files already carry their extension inside public_id
  const ext = a.resource_type === "raw" || !a.format ? "" : "." + a.format;
  return path.join(outDir, a.resource_type, ...a.public_id.split("/").map((p) => p.replace(/[<>:"|?*\\]/g, "_"))) + ext;
}

async function download(a) {
  const dest = localPath(a);
  if (fs.existsSync(dest) && fs.statSync(dest).size === a.bytes) return "skipped";
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(a.secure_url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== a.bytes) throw new Error(`size mismatch (${buf.length} vs ${a.bytes})`);
      fs.writeFileSync(dest + ".part", buf);
      fs.renameSync(dest + ".part", dest);
      return "downloaded";
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

// Which record uses which Cloudinary file, so enhanced images can be put back in the right place.
async function buildUsageMap() {
  const prisma = new PrismaClient();
  try {
    const [products, categories, testimonials, settings] = await Promise.all([
      prisma.product.findMany({ select: { id: true, name: true, slug: true, images: true } }),
      prisma.category.findMany({ select: { id: true, name: true, slug: true, image: true } }),
      prisma.testimonial.findMany({ select: { id: true, image: true } }),
      prisma.setting.findMany({ where: { key: { in: ["reels_array", "testimonials_array", "hero_banners"] } } }),
    ]);
    return {
      products: products.map((p) => ({ id: p.id, name: p.name, slug: p.slug, images: p.images })),
      categories,
      testimonials,
      settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    };
  } finally {
    await prisma.$disconnect();
  }
}

(async () => {
  console.log("Listing Cloudinary assets…");
  const assets = await listAll();
  const summary = {};
  for (const a of assets) {
    summary[a.resource_type] ??= { count: 0, bytes: 0 };
    summary[a.resource_type].count++;
    summary[a.resource_type].bytes += a.bytes;
  }
  const total = assets.reduce((s, a) => s + a.bytes, 0);
  for (const [type, s] of Object.entries(summary)) console.log(`  ${type}: ${s.count} files, ${mb(s.bytes)}`);
  console.log(`  TOTAL: ${assets.length} files, ${mb(total)}`);
  if (listOnly) return;

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(assets, null, 2));

  console.log("Reading which product / category uses each image…");
  fs.writeFileSync(path.join(outDir, "usage-map.json"), JSON.stringify(await buildUsageMap(), null, 2));

  const toDownload = imagesOnly ? assets.filter((a) => a.resource_type !== "video") : assets;
  console.log(`Downloading ${toDownload.length} files to ${outDir}`);
  let done = 0;
  const counts = { downloaded: 0, skipped: 0, failed: 0 };
  const failures = [];
  const queue = [...toDownload];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) {
        const a = queue.shift();
        try {
          counts[await download(a)]++;
        } catch (err) {
          counts.failed++;
          failures.push({ public_id: a.public_id, error: String(err.message || err) });
        }
        if (++done % 25 === 0 || done === toDownload.length) console.log(`  ${done}/${toDownload.length}`);
      }
    })
  );
  fs.writeFileSync(path.join(outDir, "failures.json"), JSON.stringify(failures, null, 2));
  console.log(`Done. downloaded=${counts.downloaded} skipped=${counts.skipped} failed=${counts.failed}`);
  if (counts.failed) console.log("Some files failed - see failures.json, then run the same command again to retry them.");
})().catch((err) => {
  console.error("Backup failed:", err.message || err);
  process.exit(1);
});
