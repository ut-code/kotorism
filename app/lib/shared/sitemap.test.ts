import { describe, expect, it } from "bun:test";

import { buildRobotsTxt, buildSitemapXml, ROBOTS_DISALLOW_PATHS, SITEMAP_PATHS } from "./sitemap";

describe("buildSitemapXml", () => {
  it("パスを origin つきの絶対URLにして loc に入れる", () => {
    const xml = buildSitemapXml("https://example.com", ["/", "/login"]);
    expect(xml).toContain("<loc>https://example.com/</loc>");
    expect(xml).toContain("<loc>https://example.com/login</loc>");
  });

  it("XML の特殊文字をエスケープする", () => {
    expect(buildSitemapXml("https://example.com", ["/a?x=1&y=2"])).toContain(
      "<loc>https://example.com/a?x=1&amp;y=2</loc>",
    );
  });
});

describe("buildRobotsTxt", () => {
  it("Disallow と sitemap の絶対URLを書く", () => {
    const txt = buildRobotsTxt("https://example.com", ["/api/"]);
    expect(txt).toContain("Disallow: /api/");
    expect(txt).toContain("Sitemap: https://example.com/sitemap.xml");
  });
});

describe("sitemap.xml と robots.txt の全体", () => {
  it("URL に残る & と ' もエスケープする", () => {
    expect(buildSitemapXml("https://example.com", ["/a'b&c"])).toContain(
      "<loc>https://example.com/a&apos;b&amp;c</loc>",
    );
  });

  it("1行に1つずつ並べる", () => {
    expect(buildSitemapXml("https://example.com", ["/", "/login"])).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/login</loc></url>
</urlset>
`,
    );
    expect(buildRobotsTxt("https://example.com", ["/api/", "/learn"])).toBe(
      `User-agent: *
Disallow: /api/
Disallow: /learn

Sitemap: https://example.com/sitemap.xml
`,
    );
  });

  it("載せるパスと辿らせないパスは、どれも / から始まる", () => {
    for (const path of [...SITEMAP_PATHS, ...ROBOTS_DISALLOW_PATHS])
      expect(path).toMatch(/^\/\S*$/);
    expect(SITEMAP_PATHS).toContain("/");
    expect(ROBOTS_DISALLOW_PATHS).toContain("/api/");
  });
});

describe("エスケープの回数", () => {
  it("& と ' が何回出てきても、すべてエスケープする", () => {
    expect(buildSitemapXml("https://example.com", ["/a'b'c&d&e"])).toContain(
      "<loc>https://example.com/a&apos;b&apos;c&amp;d&amp;e</loc>",
    );
  });
});
