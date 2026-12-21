import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";

// Reviewed baseline for databases that previously recorded names only.
const baseline: Record<string, string> = {
  "001.sql": "9fdbccba13a49c61fa9a24c2ef6f38f640710dfcb86833ce5931569c50c1283e",
  "002.sql": "85b82585efe9b89aaf14037b016c91eda986813a08c450a3903fe74c277bc534",
  "003.sql": "fdc66e754c41962c3a9c97fe9ed0f91de50e775e268aab7f275368998c20cd10",
  "004.sql": "1577b26c54e7bf64b5851949de2f932c237e2ae652d68474266097afb033ec0b",
  "005.sql": "4266d26c9df81d17dba8dab1fb62bb18174d7cfee0f6116b50bd152c963bfc58",
};
export type Applied = { name: string; checksum: string | null };
export const digestSql = (source: string) =>
  createHash("sha256").update(source.replace(/\r\n/g, "\n")).digest("hex");

export async function migrationFiles() {
  const names = (await readdir("migrations")).filter((name) => name.endsWith(".sql")).sort();
  if (!Object.keys(baseline).every((name, i) => names[i] === name))
    throw Error("Missing or reordered baseline migration");
  return Promise.all(
    names.map(async (name) => {
      const source = await readFile("migrations/" + name, "utf8");
      const checksum = digestSql(source);
      if (baseline[name] && baseline[name] !== checksum)
        throw Error("Baseline checksum mismatch: " + name);
      return { name, source, checksum };
    }),
  );
}

export function verifyHistory(files: Applied[], applied: Applied[], legacy = false) {
  for (const [i, row] of applied.entries()) {
    const expected = files[i];
    if (
      !expected ||
      row.name !== expected.name ||
      (legacy ? baseline[row.name] : row.checksum) !== expected.checksum
    )
      throw Error("Migration history mismatch: " + row.name);
  }
}
