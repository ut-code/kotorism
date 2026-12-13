import { useFetcher } from "react-router";

import { BookmarkIcon } from "@/components/learn/BookmarkIcon";
import type { FormState } from "@/lib/shared/form-state";

export default function NotebookFavoriteButton({
  notebookId,
  isFavorite,
  favoriteType,
}: {
  notebookId: string;
  isFavorite: boolean;
  favoriteType: "own" | "community";
}) {
  const fetcher = useFetcher<FormState>();
  const pending = fetcher.state !== "idle";
  const title = isFavorite
    ? "お気に入りから外す"
    : favoriteType === "own"
      ? "お気に入りに追加（一覧の一番上に並びます）"
      : "お気に入りに追加";

  function toggleFavorite() {
    if (favoriteType === "own") {
      void fetcher.submit(
        { intent: "toggleFavorite", notebookId },
        { method: "post", action: "/my-notebooks" },
      );
      return;
    }

    void fetcher.submit(
      {
        intent: "setCommunityNotebookFavorite",
        notebookId,
        isFavorite: String(!isFavorite),
      },
      { method: "post", action: "/community-notebooks" },
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <button
        type="button"
        onClick={toggleFavorite}
        aria-label={title}
        aria-pressed={isFavorite}
        title={title}
        disabled={pending}
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors disabled:opacity-60 ${
          isFavorite
            ? "bg-amber-100 text-amber-500 hover:bg-amber-200 dark:bg-amber-900/30 dark:hover:bg-amber-900/50"
            : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-500 dark:hover:bg-zinc-700"
        }`}
      >
        <BookmarkIcon filled={isFavorite} className="h-4 w-4" />
      </button>
      {fetcher.data?.error && (
        <span role="alert" className="max-w-24 text-center text-xs text-red-600 dark:text-red-400">
          {fetcher.data.error}
        </span>
      )}
    </div>
  );
}
