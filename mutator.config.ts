import { defineConfig } from "@mizchi/mutator";

const staticData = [
  "app/lib/shared/chinese-ime/dict/*.ts",
  "app/lib/shared/translation/problems.ts",
  "app/lib/shared/practice-languages.ts",
  "app/lib/shared/conjugation/*/auxiliaries.ts",
  "app/lib/server/db/schema.ts",
];

export default defineConfig({
  runner: "bun",
  include: ["app/lib/**/*.ts"],
  exclude: [
    "app/**/*.test.ts",
    "app/lib/server/test/**",
    "app/lib/shared/mdx-source.ts",
    "app/lib/shared/learn/content.ts",
    ...staticData,
  ],
  bunConfig: "bunfig.toml",
});
