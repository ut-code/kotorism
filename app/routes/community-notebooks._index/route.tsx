import { Form } from "react-router";

import Link from "@/components/Link";
import PageTitle, { PAGE_MAIN_CLASS } from "@/components/PageTitle";
import NotebookFavoriteButton from "@/components/my-notebooks/NotebookFavoriteButton";
import { and, desc, eq, exists, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";

import { batch, db, outer } from "@/lib/server/db/index.server";
import { communityNotebookFavorites, notebooks as notebooksTable } from "@/lib/server/db/schema";
import { setCommunityFavorite } from "@/lib/server/my-notebooks/actions.server";
import { cardCount } from "@/lib/server/notebook-queries.server";
import { requireUser } from "@/lib/server/session.server";
import {
  NOTEBOOK_LANGUAGES,
  NOTEBOOK_LANGUAGE_LABELS,
  normalizeNotebookLanguage,
} from "@/lib/shared/notebook-language";
import {
  COMMUNITY_NOTEBOOK_SEARCH_MAX_LENGTH,
  parseCommunityNotebookFavorite,
  parseCommunityNotebookFilters,
} from "@/lib/shared/notebook-schema";
import type { Route } from "./+types/route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser();
  const searchParams = new URL(request.url).searchParams;
  const filtersResult = parseCommunityNotebookFilters({
    search: searchParams.get("search") ?? undefined,
    language: searchParams.get("language") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
  });
  if (!filtersResult.success) {
    throw new Response(filtersResult.error, { status: 400 });
  }

  const filters = filtersResult.data;
  const where = and(
    eq(notebooksTable.isCommunityShared, true),
    filters.search
      ? sql`${notebooksTable.title} LIKE ${`%${filters.search.replace(/[\\%_]/g, "\\$&")}%`} ESCAPE '\\'`
      : undefined,
    filters.language === "other"
      ? or(
          isNull(notebooksTable.language),
          notInArray(notebooksTable.language, [...NOTEBOOK_LANGUAGES]),
        )
      : filters.language
        ? eq(notebooksTable.language, filters.language)
        : undefined,
  );
  const favoriteCount =
    sql<number>`(select count(*) from ${communityNotebookFavorites} where ${communityNotebookFavorites.notebookId} = ${outer(notebooksTable.id)})`.mapWith(
      Number,
    );
  const newestFirst: SQL[] = [
    desc(notebooksTable.communitySharedAt),
    desc(notebooksTable.createdAt),
    desc(notebooksTable.id),
  ];

  const [results, totalSharedCount] = await Promise.all([
    db
      .select({
        id: notebooksTable.id,
        title: notebooksTable.title,
        language: notebooksTable.language,
        userId: notebooksTable.userId,
        favorite: notebooksTable.favorite,
        allowCommunityEdits: notebooksTable.allowCommunityEdits,
        isCommunityFavorite: exists(
          db
            .select({ id: communityNotebookFavorites.id })
            .from(communityNotebookFavorites)
            .where(
              and(
                eq(communityNotebookFavorites.notebookId, outer(notebooksTable.id)),
                eq(communityNotebookFavorites.userId, user.id),
              ),
            ),
        ).mapWith(Boolean),
        cardCount,
        favoriteCount,
      })
      .from(notebooksTable)
      .where(where)
      .orderBy(
        ...(filters.sortBy === "popular" ? [desc(favoriteCount), ...newestFirst] : newestFirst),
      ),
    db.$count(notebooksTable, eq(notebooksTable.isCommunityShared, true)),
  ]);

  const notebooks = results.map(({ isCommunityFavorite, userId, favorite, ...notebook }) => ({
    ...notebook,
    isFavorite: userId === user.id ? favorite : isCommunityFavorite,
    favoriteType: userId === user.id ? ("own" as const) : ("community" as const),
  }));

  return { notebooks, filters, totalSharedCount };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser();
  const formData = await request.formData();
  if (formData.get("intent") !== "setCommunityNotebookFavorite") {
    throw new Response("Bad Request", { status: 400 });
  }

  const favoriteResult = parseCommunityNotebookFavorite({
    notebookId: formData.get("notebookId"),
    isFavorite: formData.get("isFavorite"),
  });
  if (!favoriteResult.success) return { error: favoriteResult.error };

  const { notebookId, isFavorite } = favoriteResult.data;
  const notebook = await db.query.notebooks.findFirst({
    where: and(eq(notebooksTable.id, notebookId), eq(notebooksTable.isCommunityShared, true)),
    columns: { id: true, userId: true },
  });
  if (!notebook) {
    throw new Response("Not Found", { status: 404 });
  }

  if (notebook.userId === user.id) {
    await batch([
      db
        .update(notebooksTable)
        .set({ favorite: isFavorite })
        .where(eq(notebooksTable.id, notebookId)),
      setCommunityFavorite(notebookId, user.id, isFavorite),
    ]);
  } else {
    await setCommunityFavorite(notebookId, user.id, isFavorite);
  }

  return {};
}

export default function CommunityNotebookList({ loaderData }: Route.ComponentProps) {
  const { notebooks, filters, totalSharedCount } = loaderData;
  const hasActiveFilters = Boolean(
    filters.search || filters.language || filters.sortBy !== "newest",
  );

  return (
    <main className={PAGE_MAIN_CLASS}>
      <div className="w-full max-w-2xl">
        <Link
          href="/my-notebooks"
          className="text-sm text-zinc-500 transition-colors hover:underline dark:text-zinc-500"
        >
          ← My単語帳
        </Link>
        <Link
          href="/my-notebooks/favorites"
          className="ml-4 text-sm text-coral-700 underline-offset-4 hover:underline dark:text-coral-300"
        >
          お気に入り一覧
        </Link>
        <div className="mt-4">
          <PageTitle>全体共有された単語帳</PageTitle>
        </div>
        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
          ログイン中のユーザーが共有した単語帳です。
        </p>

        <Form method="get" className="mt-6 flex flex-col gap-3 rounded-2xl border p-4">
          <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            単語帳名で検索
            <input
              type="search"
              name="search"
              maxLength={COMMUNITY_NOTEBOOK_SEARCH_MAX_LENGTH}
              defaultValue={filters.search}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            言語
            <select
              name="language"
              defaultValue={filters.language}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">すべての言語</option>
              {NOTEBOOK_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {NOTEBOOK_LANGUAGE_LABELS[language]}
                </option>
              ))}
              <option value="other">言語未設定・その他</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            並び順
            <select
              name="sortBy"
              defaultValue={filters.sortBy}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="newest">新着順</option>
              <option value="popular">人気順（お気に入り登録数）</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="rounded-full bg-button-notebook px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-button-notebook-hover"
            >
              絞り込む
            </button>
            {hasActiveFilters && (
              <Link
                href="/community-notebooks"
                className="text-sm text-coral-700 underline-offset-4 hover:underline dark:text-coral-300"
              >
                条件をクリア
              </Link>
            )}
          </div>
        </Form>

        {notebooks.length === 0 ? (
          <p className="mt-8 text-sm text-zinc-600 dark:text-zinc-400">
            {totalSharedCount === 0 && !hasActiveFilters
              ? "まだ全体共有された単語帳はありません。"
              : "条件に一致する単語帳はありません。検索条件を変えてください。"}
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
                      href={`/share/${notebook.id}`}
                      className="block min-w-0 flex-1 rounded-2xl border border-coral-200 bg-white p-5 transition-all hover:-translate-y-1 hover:border-coral-300 hover:shadow-xl hover:shadow-coral-100 dark:border-coral-900/40 dark:bg-zinc-950 dark:hover:border-coral-700/60 dark:hover:shadow-none"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-zinc-900 dark:text-zinc-50">
                          {notebook.title}
                        </span>
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {notebook.allowCommunityEdits ? "ログインユーザー編集可" : "閲覧のみ"}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {language ? NOTEBOOK_LANGUAGE_LABELS[language] : "言語未設定"} ・{" "}
                        {notebook.cardCount}語 ・ お気に入り {notebook.favoriteCount}件
                      </p>
                    </Link>
                    <NotebookFavoriteButton
                      notebookId={notebook.id}
                      isFavorite={notebook.isFavorite}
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
