import Link from "@/components/Link";
import PageTitle, { PAGE_MAIN_CLASS } from "@/components/PageTitle";
import NotebookFavoriteButton from "@/components/my-notebooks/NotebookFavoriteButton";
import { and, eq, ne } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import {
  communityNotebookFavorites,
  notebooks as notebooksTable,
  users,
} from "@/lib/server/db/schema";
import { cardCount } from "@/lib/server/notebook-queries.server";
import { requireUser } from "@/lib/server/session.server";
import {
  NOTEBOOK_LANGUAGE_LABELS,
  normalizeNotebookLanguage,
} from "@/lib/shared/notebook-language";
import type { Route } from "./+types/route";

const listColumns = {
  id: notebooksTable.id,
  title: notebooksTable.title,
  language: notebooksTable.language,
  isCommunityShared: notebooksTable.isCommunityShared,
  allowCommunityEdits: notebooksTable.allowCommunityEdits,
  cardCount,
};

export async function loader() {
  const user = await requireUser();
  const [ownFavorites, communityFavorites] = await Promise.all([
    db
      .select(listColumns)
      .from(notebooksTable)
      .where(and(eq(notebooksTable.userId, user.id), eq(notebooksTable.favorite, true))),
    db
      .select({ ...listColumns, ownerName: users.name })
      .from(communityNotebookFavorites)
      .innerJoin(notebooksTable, eq(notebooksTable.id, communityNotebookFavorites.notebookId))
      .innerJoin(users, eq(users.id, notebooksTable.userId))
      .where(
        and(
          eq(communityNotebookFavorites.userId, user.id),
          eq(notebooksTable.isCommunityShared, true),
          ne(notebooksTable.userId, user.id),
        ),
      ),
  ]);

  const notebooks = [
    ...ownFavorites.map((notebook) => ({
      id: notebook.id,
      title: notebook.title,
      language: notebook.language,
      isCommunityShared: notebook.isCommunityShared,
      allowCommunityEdits: notebook.allowCommunityEdits,
      cardCount: notebook.cardCount,
      href: `/my-notebooks/${notebook.id}`,
      favoriteType: "own" as const,
      ownerName: null,
    })),
    ...communityFavorites.map((notebook) => ({
      id: notebook.id,
      title: notebook.title,
      language: notebook.language,
      isCommunityShared: notebook.isCommunityShared,
      allowCommunityEdits: notebook.allowCommunityEdits,
      cardCount: notebook.cardCount,
      href: `/share/${notebook.id}`,
      favoriteType: "community" as const,
      ownerName: notebook.ownerName,
    })),
  ].sort((a, b) => a.title.localeCompare(b.title, "ja") || a.id.localeCompare(b.id));

  return { notebooks };
}

export default function NotebookFavorites({ loaderData }: Route.ComponentProps) {
  const { notebooks } = loaderData;

  return (
    <main className={PAGE_MAIN_CLASS}>
      <div className="w-full max-w-2xl">
        <Link
          href="/my-notebooks"
          className="text-sm text-zinc-500 transition-colors hover:underline dark:text-zinc-500"
        >
          ← My単語帳
        </Link>
        <div className="mt-4">
          <PageTitle>お気に入り一覧</PageTitle>
        </div>

        {notebooks.length === 0 ? (
          <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
            お気に入りはまだありません。
            <Link
              href="/community-notebooks"
              className="ml-1 text-coral-700 underline-offset-4 hover:underline dark:text-coral-300"
            >
              全体共有の単語帳を探す
            </Link>
          </p>
        ) : (
          <>
            <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">{notebooks.length}冊</p>
            <ul className="mt-3 flex flex-col gap-3">
              {notebooks.map((notebook) => {
                const language = normalizeNotebookLanguage(notebook.language);
                return (
                  <li key={notebook.id} className="flex items-center gap-3">
                    <Link
                      href={notebook.href}
                      className="block min-w-0 flex-1 rounded-2xl border border-coral-200 bg-white p-5 transition-all hover:-translate-y-1 hover:border-coral-300 hover:shadow-xl hover:shadow-coral-100 dark:border-coral-900/40 dark:bg-zinc-950 dark:hover:border-coral-700/60 dark:hover:shadow-none"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-zinc-900 dark:text-zinc-50">
                          {notebook.title}
                        </span>
                        {notebook.isCommunityShared && (
                          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {notebook.allowCommunityEdits ? "ログインユーザー編集可" : "閲覧のみ"}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {language ? NOTEBOOK_LANGUAGE_LABELS[language] : "言語未設定"} ・{" "}
                        {notebook.cardCount}語
                        {notebook.ownerName && ` ・ ${notebook.ownerName}さんから共有`}
                      </p>
                    </Link>
                    <NotebookFavoriteButton
                      notebookId={notebook.id}
                      isFavorite
                      favoriteType={notebook.favoriteType}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
