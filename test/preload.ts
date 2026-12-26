import { compile } from "@mdx-js/mdx";
import { plugin } from "bun";
import remarkGfm from "remark-gfm";

// In-memory SQLite for tests that touch the DB. `--parallel` runs each file in its own process,
// so files do not share data. Each test applies migrations itself with applyMigrations().
process.env.DATABASE_URL = "file::memory:?cache=shared";

plugin({
  name: "mdx",
  setup(build) {
    build.onLoad({ filter: /\.mdx$/ }, async ({ path }) => {
      const compiled = await compile(await Bun.file(path).text(), { remarkPlugins: [remarkGfm] });
      return { contents: String(compiled), loader: "js" };
    });
  },
});
