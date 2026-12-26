import { and, eq } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import { notebookShares } from "@/lib/server/db/schema";
import { notFound } from "@/lib/server/http.server";
import { requireUser } from "@/lib/server/session.server";

// "owner": 作成者。"editor": 招待で参加した共同編集者。"communityEditor": 全体共有で編集を許可されたユーザー
export type NotebookRole = "owner" | "editor" | "communityEditor";

// 単語帳に対するユーザーの権限を判定する。
// 作成者なら"owner"、NotebookShareに登録されていれば"editor"、全体共有の編集許可があれば"communityEditor"、
// どちらでもなければnull（アクセス権無し、または単語帳自体が存在しない）を返す
export async function getNotebookRole(
  notebookId: string,
  userId: string,
): Promise<NotebookRole | null> {
  const notebook = await db.query.notebooks.findFirst({
    where: (n, { eq }) => eq(n.id, notebookId),
    columns: { userId: true, isCommunityShared: true, allowCommunityEdits: true },
  });
  if (!notebook) return null;
  if (notebook.userId === userId) return "owner";

  const share = await db.query.notebookShares.findFirst({
    where: and(eq(notebookShares.notebookId, notebookId), eq(notebookShares.userId, userId)),
    columns: { id: true },
  });
  if (share) return "editor";
  return notebook.isCommunityShared && notebook.allowCommunityEdits ? "communityEditor" : null;
}

// 共有ページはリンク公開、またはログインユーザー向けの全体共有が有効な場合に開ける。
// 全体共有のみの場合は必ずログインを要求する
export async function requireNotebookShareAccess(notebook: {
  isPublic: boolean;
  isCommunityShared: boolean;
}) {
  if (!notebook.isPublic && !notebook.isCommunityShared) notFound();
  if (!notebook.isPublic) await requireUser();
}

// 単語帳を操作する権限が無ければ例外を投げる。Server Action専用（ページ側はnotFound()を使う）
// - "member": owner/editor/communityEditor のいずれか（カードの閲覧・編集・★の付け外しなど）
// - "owner":  作成者のみ（単語帳削除・公開設定・共有管理など）
export async function requireNotebookRole(
  notebookId: string,
  userId: string,
  minRole: "member" | "owner",
): Promise<NotebookRole> {
  const role = await getNotebookRole(notebookId, userId);

  const ok = role === "owner" || (minRole === "member" && role !== null);

  if (!ok || !role) {
    throw new Error("この単語帳を操作する権限がありません。");
  }
  return role;
}
