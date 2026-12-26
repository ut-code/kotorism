import PageTitle, { PAGE_MAIN_CLASS } from "@/components/PageTitle";
import Link from "@/components/Link";

import { desc, eq } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import { notebookShares, notebooks as notebooksTable, users } from "@/lib/server/db/schema";
import { cardCount } from "@/lib/server/notebook-queries.server";
import NewNotebookButton from "@/components/my-notebooks/NewNotebookButton";
import { requireUser } from "@/lib/server/session.server";
import StarColorSettings from "@/components/StarColorSettings";
import NotebookGuideButton from "@/components/my-notebooks/NotebookGuideButton";
import type { Route } from "./+types/route";

import {
  createBlankNotebook,
  moveNotebook,
  toggleNotebookFavorite,
  toggleNotebookStudied,
} from "@/lib/server/my-notebooks/actions.server";
import { sortNotebooks } from "@/lib/shared/notebook-order";
import OwnNotebookList from "./OwnNotebookList";

// 「新しい単語帳」(NewNotebookButton)からの送信を受ける。成功すると作成した単語帳へ redirect する。
// 一覧のお気に入り・学習済みの切り替えと、長押しでの並べ替え（OwnNotebookList）もここで受ける
export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  switch (formData.get("intent")) {
    case "createBlankNotebook":
      return createBlankNotebook(formData);
    case "toggleFavorite":
      return toggleNotebookFavorite(String(formData.get("notebookId") ?? ""));
    case "toggleStudied":
      return toggleNotebookStudied(String(formData.get("notebookId") ?? ""));
    case "moveNotebook":
      return moveNotebook(formData);
    default:
      throw new Response("Bad Request", { status: 400 });
  }
}

export async function loader() {
  const user = await requireUser();

  // ログイン中のユーザー自身の単語帳を、お気に入り → 並び順 → 作成日の新しい順に並べる（sortNotebooks）。
  // 各単語帳の単語数だけを取得し、cards本体は取得しない（一覧表示には不要なため軽量化）
  const notebooks = sortNotebooks(
    await db
      .select({
        id: notebooksTable.id,
        title: notebooksTable.title,
        favorite: notebooksTable.favorite,
        studied: notebooksTable.studied,
        listPosition: notebooksTable.listPosition,
        createdAt: notebooksTable.createdAt,
        cardCount,
      })
      .from(notebooksTable)
      .where(eq(notebooksTable.userId, user.id)),
  );

  // 他人の単語帳から共同編集者として招待され、参加済みのもの
  const sharedNotebooks = await db
    .select({
      id: notebookShares.id,
      notebookId: notebooksTable.id,
      title: notebooksTable.title,
      cardCount,
      ownerName: users.name,
    })
    .from(notebookShares)
    .innerJoin(notebooksTable, eq(notebooksTable.id, notebookShares.notebookId))
    .innerJoin(users, eq(users.id, notebooksTable.userId))
    .where(eq(notebookShares.userId, user.id))
    .orderBy(desc(notebookShares.createdAt));

  return { notebooks, sharedNotebooks };
}

export default function MyNotebooksPage({ loaderData }: Route.ComponentProps) {
  const { notebooks, sharedNotebooks } = loaderData;

  return (
    <main className={PAGE_MAIN_CLASS}>
      {/* 主ボタン「＋ 新しい単語帳」を見出しのすぐ下に置き、使い方ガイド・★の色はその下に小さく並べる */}
      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        <PageTitle>My単語帳</PageTitle>
        <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-400">
          単語帳を作ったり、暗記したりできます。
        </p>
        <div className="mt-6">
          <NewNotebookButton />
        </div>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          押すとすぐ開き、Excelの取り込みもそこで行えます。
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <NotebookGuideButton />
          <StarColorSettings />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm font-medium text-coral-700 dark:text-coral-300">
          <Link href="/community-notebooks" className="underline-offset-4 hover:underline">
            全体共有された単語帳を探す
          </Link>
          <Link href="/my-notebooks/favorites" className="underline-offset-4 hover:underline">
            お気に入り一覧
          </Link>
        </div>
      </div>

      <section className="mt-12 w-full max-w-2xl">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-500">
          作成したMy単語帳
        </h2>
        {/* 単語帳が1件も無ければ空状態のメッセージ、あれば一覧をレンダリング */}
        {notebooks.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            まだ単語帳がありません。上の「＋ 新しい単語帳」から作成してみましょう。
          </p>
        ) : (
          <OwnNotebookList notebooks={notebooks} />
        )}
      </section>

      {/* 自分がオーナーの単語帳が1件も無くても、共有された単語帳は独立して表示する */}
      {sharedNotebooks.length > 0 && (
        <section className="mt-12 w-full max-w-2xl">
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-500">
            共有されている単語帳
          </h2>
          <ul className="flex flex-col gap-3">
            {sharedNotebooks.map((share) => (
              <li
                key={share.id}
                className="rounded-2xl border border-coral-200 bg-white p-5 transition-all hover:-translate-y-1 hover:border-coral-300 hover:shadow-xl hover:shadow-coral-100 dark:border-coral-900/40 dark:bg-zinc-950 dark:hover:border-coral-700/60 dark:hover:shadow-none"
              >
                <Link href={`/my-notebooks/${share.notebookId}`} className="block text-left">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-black dark:text-zinc-50">{share.title}</p>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      共同編集者
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-500">
                    {share.cardCount}語
                  </p>
                  {/* 誰から共有された単語帳かを、薄く小さい文字で出す */}
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-500">
                    {share.ownerName}さんから共有
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
