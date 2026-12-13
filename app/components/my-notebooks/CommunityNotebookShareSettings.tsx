import { useState } from "react";
import { useFetcher } from "react-router";

import type { FormState } from "@/lib/shared/form-state";

export default function CommunityNotebookShareSettings({
  notebookId,
  isCommunityShared,
  allowCommunityEdits,
}: {
  notebookId: string;
  isCommunityShared: boolean;
  allowCommunityEdits: boolean;
}) {
  const fetcher = useFetcher<FormState>();
  const pending = fetcher.state !== "idle";
  const [shared, setShared] = useState(isCommunityShared);
  const [editable, setEditable] = useState(allowCommunityEdits);

  return (
    <fetcher.Form
      method="post"
      action={`/my-notebooks/${notebookId}`}
      className="flex flex-col items-start gap-3"
    >
      <input type="hidden" name="intent" value="updateCommunitySharing" />
      <input type="hidden" name="isCommunityShared" value={String(shared)} />
      <input type="hidden" name="allowCommunityEdits" value={String(editable && shared)} />
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        全体共有すると、ログイン中のユーザーが一覧から閲覧できます。
      </p>
      <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        <input
          type="checkbox"
          checked={shared}
          disabled={pending}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setShared(checked);
            if (!checked) setEditable(false);
          }}
        />
        全体共有する
      </label>
      <div>
        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={editable}
            disabled={!shared || pending}
            onChange={(event) => setEditable(event.currentTarget.checked)}
          />
          ログインユーザーが共有元を編集できる
        </label>
        <p className="ml-6 mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          許可すると、他のユーザーによる変更がこの単語帳に反映されます。
        </p>
      </div>
      {fetcher.data?.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {fetcher.data.error}
        </p>
      )}
      {fetcher.data && !fetcher.data.error && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          設定を保存しました。
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-button-notebook px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-button-notebook-hover disabled:opacity-50"
      >
        {pending ? "保存中…" : "全体共有の設定を保存"}
      </button>
    </fetcher.Form>
  );
}
