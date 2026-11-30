import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { adminDb } from "./lib/db";

/**
 * A copy of the family's data on this machine, in `backup/` (git ignores it): the free plan
 * of Supabase keeps no backups, and until 30 November 2026 the recipes and plans existed
 * once (found by the review of 29 November 2026).
 *
 *   npm run backup              the database, as backup/essensplan-<date>.dump
 *   npm run backup -- --photos  the photos as well, only those not copied yet
 *
 * The database is read with `pg_dump` through the session pooler (`BACKUP_DB_URL` in
 * `.env.local`): the household's tables, its accounts and the index of its photos. The
 * photos are read through the storage API with the secret key.
 */

const DIR = "backup";
const BUCKET = "recipe-photos";
// What is the family's: the app's tables and functions, the accounts, the photos' index.
// The other schemas are Supabase's own and come with any new project.
const SCHEMAS = ["public", "private", "auth", "storage"];

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function database(): void {
  const url = process.env.BACKUP_DB_URL;
  if (!url) {
    console.error(
      "BACKUP_DB_URL is missing in .env.local: the session pooler's connection string of the family's project (Supabase, Connect, Session pooler).",
    );
    process.exit(1);
  }
  mkdirSync(DIR, { recursive: true });
  // The day as the household's clock says it.
  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const file = path.join(DIR, `essensplan-${day}.dump`);
  const dumped = spawnSync(
    "pg_dump",
    [
      url,
      "--format=custom",
      "--no-owner",
      ...SCHEMAS.map((name) => `--schema=${name}`),
      "--file",
      file,
    ],
    { stdio: "inherit" },
  );
  if (dumped.error) {
    console.error(`pg_dump did not start (${dumped.error.message}). brew install postgresql@17`);
    process.exit(1);
  }
  if (dumped.status !== 0) process.exit(dumped.status ?? 1);
  console.log(`Database: ${file}, ${megabytes(statSync(file).size)}`);
}

async function photos(): Promise<void> {
  const bucket = adminDb().storage.from(BUCKET);
  let copied = 0;
  let kept = 0;
  let bytes = 0;
  const folder = async (prefix: string): Promise<void> => {
    // The API lists a thousand entries at a time.
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(prefix, {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error(`list ${prefix}: ${error.message}`);
      for (const entry of data) {
        const name = prefix ? `${prefix}/${entry.name}` : entry.name;
        // An entry without an id is a folder.
        if (entry.id === null) {
          await folder(name);
          continue;
        }
        const local = path.join(DIR, BUCKET, name);
        const size = Number(entry.metadata?.size ?? -1);
        if (existsSync(local) && statSync(local).size === size) {
          kept++;
          continue;
        }
        const file = await bucket.download(name);
        if (file.error) throw new Error(`download ${name}: ${file.error.message}`);
        mkdirSync(path.dirname(local), { recursive: true });
        writeFileSync(local, Buffer.from(await file.data.arrayBuffer()));
        copied++;
        bytes += file.data.size;
      }
      if (data.length < 1000) return;
    }
  };
  await folder("");
  console.log(`Photos: ${copied} copied (${megabytes(bytes)}), ${kept} were there already.`);
}

async function main(): Promise<void> {
  database();
  if (process.argv.includes("--photos")) await photos();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
