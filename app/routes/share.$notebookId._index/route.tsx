import { Form } from "react-router";

import Link from "@/components/Link";
import { notFound } from "@/lib/server/http.server";

import { prisma } from "@/lib/server/prisma.server";
import { copySharedNotebook } from "@/lib/server/my-notebooks/actions.server";
import { getNotebookRole, requireNotebookShareAccess } from "@/lib/server/notebook-access.server";
import { getCurrentUser } from "@/lib/server/session.server";
import { normalizeCardData } from "@/lib/shared/card-data";
import { normalizeColumns } from "@/lib/shared/notebook-columns";
import type { Route } from "./+types/route";

// Excelの結合セルのように、ある列で連続する組（行）の値が同じであればまとめてrowSpanで
// 1つのセルにする。先頭行以外は0を返し、呼び出し側でそのセルの描画をスキップする。
// 空文字同士は結合しない（未入力のセルが1つの大きな空欄に見えて紛らわしいのを避けるため）
function computeRowSpans(values: string[]): number[] {
  const spans = values.map(() => 1);
  for (let i = values.length - 1; i > 0; i -= 1) {
    if (values[i] !== "" && values[i] === values[i - 1]) {
      spans[i - 1] += spans[i];
      spans[i] = 0;
    }
  }
  return spans;
}

export async function loader({ params }: Route.LoaderArgs) {
  const { notebookId } = params;

  // リンク公開またはログインユーザー向けの全体共有が有効な単語帳だけ表示する
  const notebook = await prisma.notebook.findUnique({
    where: { id: notebookId },
    include: { cards: { orderBy: { position: "asc" } } },
  });

  if (!notebook) {
    notFound();
  }
  await requireNotebookShareAccess(notebook);
  const user = await getCurrentUser();
  const canEdit =
    user !== null &&
    notebook.isCommunityShared &&
    (await getNotebookRole(notebookId, user.id)) !== null;

  const columns = normalizeColumns(notebook.columns);
  const bodyColumns = columns.slice(1);
  const cards = notebook.cards.map((card) => ({ id: card.id, data: normalizeCardData(card.data) }));

  return {
    notebook: { id: notebook.id, title: notebook.title },
    canEdit,
    canCopy: user !== null,
    meta: {
      title: notebook.title,
      cardCount: cards.length,
      // ログインが必要な全体共有は画像URLを公開せず、リンク公開のみOGP画像を表示する
      ogImageUrl: notebook.isPublic
        ? new URL(
            `/share/${notebook.id}/opengraph-image`,
            process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
          ).toString()
        : null,
    },
    columns,
    bodyColumns,
    cards,
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const formData = await request.formData();
  if (formData.get("intent") !== "copySharedNotebook") {
    throw new Response("Bad Request", { status: 400 });
  }
  return copySharedNotebook(params.notebookId);
}

// 共有リンクをDiscordなどに貼ったときに、単語帳の名前・語数が表示されるようにする。
// 画像は同じ階層の opengraph-image.tsx が生成する。非公開・存在しないIDでは何も設定しない
export const meta: Route.MetaFunction = ({ loaderData }) => {
  if (!loaderData) return [];
  const { title, cardCount, ogImageUrl } = loaderData.meta;
  const description = `${cardCount}語の単語帳 | ことりずむ`;
  return [
    { title: `${title} | ことりずむ` },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "ことりずむ" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    ...(ogImageUrl
      ? [
          { property: "og:image", content: ogImageUrl },
          { name: "twitter:image", content: ogImageUrl },
        ]
      : []),
  ];
};

export default function SharedNotebookPage({ loaderData }: Route.ComponentProps) {
  const { notebook, canEdit, canCopy, columns, bodyColumns, cards } = loaderData;

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-4xl">
        <p className="text-sm text-zinc-500 dark:text-zinc-500">
          {canEdit ? "全体共有された単語帳" : "共有された単語帳（閲覧専用）"}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-black dark:text-zinc-50">
              {notebook.title}
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-500">{cards.length}語</p>
          </div>
          <div className="flex w-full flex-col gap-3 text-center sm:w-auto sm:flex-row sm:items-center">
            {canCopy ? (
              <Form method="post">
                <input type="hidden" name="intent" value="copySharedNotebook" />
                <button
                  type="submit"
                  className="rounded-full bg-button-notebook px-5 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-button-notebook-hover"
                >
                  自分の単語帳にコピー
                </button>
              </Form>
            ) : (
              <Link
                href={`/login?redirect=${encodeURIComponent(`/share/${notebook.id}`)}`}
                className="rounded-full bg-button-notebook px-5 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-button-notebook-hover"
              >
                ログインしてコピー
              </Link>
            )}
            {canEdit && (
              <Link
                href={`/my-notebooks/${notebook.id}`}
                className="rounded-full border border-coral-300 px-5 py-2 text-sm font-medium whitespace-nowrap text-coral-700 transition-colors hover:bg-coral-50 dark:border-coral-900/50 dark:text-coral-300 dark:hover:bg-coral-950/20"
              >
                編集する
              </Link>
            )}
            {cards.length > 0 && (
              <>
                <Link
                  href={`/share/${notebook.id}/quiz`}
                  className="rounded-full border border-black/[.08] px-5 py-2 text-sm font-medium whitespace-nowrap transition-colors hover:border-black/[.15] dark:border-white/[.145] dark:hover:border-white/[.25]"
                >
                  クイズに挑戦
                </Link>
                <Link
                  href={`/share/${notebook.id}/study`}
                  className="rounded-full bg-black px-5 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-50 dark:text-black dark:hover:bg-zinc-200"
                >
                  暗記学習を始める
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="mt-8 overflow-x-auto rounded-2xl border border-black/[.08] dark:border-white/[.145]">
          <table className="w-full min-w-max border-collapse text-left">
            <thead className="bg-zinc-50 dark:bg-zinc-900">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column}
                    className="px-4 py-3 text-sm font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cards.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-6 text-center text-sm text-zinc-500 dark:text-zinc-500"
                  >
                    まだ単語がありません。
                  </td>
                </tr>
              ) : (
                cards.flatMap((card) => {
                  // Excelの結合セルのように、見出し語セルは組（rows）の件数ぶんrowSpanでまたがらせ、
                  // 本文の各列は連続して同じ値が続く区間だけをrowSpanでまとめる
                  const rowCount = card.data.rows.length;
                  const bodySpansByColumn = bodyColumns.map((column) =>
                    computeRowSpans(card.data.rows.map((row) => row[column] ?? "")),
                  );

                  return card.data.rows.map((row, rowIndex) => (
                    <tr
                      key={`${card.id}:${rowIndex}`}
                      className="border-t border-black/[.06] dark:border-white/[.1]"
                    >
                      {rowIndex === 0 && (
                        <td
                          rowSpan={rowCount}
                          className="px-4 py-3 align-top text-sm font-medium text-zinc-900 dark:text-zinc-100"
                        >
                          {card.data.head}
                        </td>
                      )}
                      {bodyColumns.map((column, columnIndex) => {
                        const span = bodySpansByColumn[columnIndex][rowIndex];
                        if (span === 0) return null;
                        return (
                          <td
                            key={column}
                            rowSpan={span}
                            className="px-4 py-3 align-top text-sm text-zinc-700 dark:text-zinc-300"
                          >
                            {row[column] ?? ""}
                          </td>
                        );
                      })}
                    </tr>
                  ));
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
