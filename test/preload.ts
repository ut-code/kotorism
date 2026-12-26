import { afterAll } from "bun:test";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "@mdx-js/mdx";
import { plugin } from "bun";
import remarkGfm from "remark-gfm";

// A separate SQLite file per test file. A `--parallel` worker runs several files in one process, so a
// shared in-memory DB would leak tables between files, and libsql rejects `mode=memory` for named ones.
// Each test applies migrations itself with applyMigrations().
const dbFile = join(tmpdir(), `kotorism-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_URL = `file:${dbFile}`;
afterAll(() => {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) rmSync(dbFile + suffix, { force: true });
});

plugin({
  name: "mdx",
  setup(build) {
    build.onLoad({ filter: /\.mdx$/ }, async ({ path }) => {
      const compiled = await compile(await Bun.file(path).text(), { remarkPlugins: [remarkGfm] });
      return { contents: String(compiled), loader: "js" };
    });
  },
});
