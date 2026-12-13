import Link from "@/components/Link";
import PageTitle, { PAGE_MAIN_CLASS } from "@/components/PageTitle";
import { prisma } from "@/lib/server/prisma.server";
import { requireUser } from "@/lib/server/session.server";
import type { Route } from "./+types/route";

export async function loader() {
  await requireUser();
  return prisma.notebook.findMany({
    where: { isCommunityShared: true },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      allowCommunityEdits: true,
      _count: { select: { cards: true } },
    },
  });
}

export default function CommunityNotebookList({ loaderData }: Route.ComponentProps) {
  const notebooks = loaderData;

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
          <PageTitle>全体共有された単語帳</PageTitle>
        </div>
        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
          ログイン中のユーザーが共有した単語帳です。
        </p>

        {notebooks.length === 0 ? (
          <p className="mt-8 text-sm text-zinc-600 dark:text-zinc-400">
            まだ全体共有された単語帳はありません。
          </p>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {notebooks.map((notebook) => (
              <li key={notebook.id}>
                <Link
                  href={`/share/${notebook.id}`}
                  className="block rounded-2xl border border-coral-200 bg-white p-5 transition-all hover:-translate-y-1 hover:border-coral-300 hover:shadow-xl hover:shadow-coral-100 dark:border-coral-900/40 dark:bg-zinc-950 dark:hover:border-coral-700/60 dark:hover:shadow-none"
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
                    {notebook._count.cards}語
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
