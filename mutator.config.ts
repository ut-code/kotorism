import { defineConfig } from "@mizchi/mutator";

export default defineConfig({
  runner: "bun",
  include: ["app/lib/**/*.ts"],
  exclude: ["app/**/*.test.ts", "app/lib/shared/mdx-source.ts"],
  bunConfig: "bunfig.toml",
});
