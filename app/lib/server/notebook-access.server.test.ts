import { beforeAll, describe, expect, it } from "bun:test";

import {
  getNotebookRole,
  requireNotebookRole,
  requireNotebookShareAccess,
} from "./notebook-access.server";
import { addEditor, applyMigrations, createNotebook, createUser } from "./test/db";

let owner: { id: string };
let editor: { id: string };
let stranger: { id: string };
let notebook: { id: string };

beforeAll(async () => {
  await applyMigrations();
  [owner, editor, stranger] = await Promise.all([createUser(), createUser(), createUser()]);
  notebook = await createNotebook(owner.id);
  await addEditor(notebook.id, editor.id);
});

describe("getNotebookRole", () => {
  it("作成者は owner、招待で参加した人は editor", async () => {
    expect(await getNotebookRole(notebook.id, owner.id)).toBe("owner");
    expect(await getNotebookRole(notebook.id, editor.id)).toBe("editor");
  });

  it("無関係なユーザーや存在しない単語帳は null", async () => {
    expect(await getNotebookRole(notebook.id, stranger.id)).toBeNull();
    expect(await getNotebookRole("no-such-notebook", owner.id)).toBeNull();
  });

  it("リンク公開だけでは編集権限を与えない", async () => {
    const publicNotebook = await createNotebook(owner.id, { isPublic: true });
    expect(await getNotebookRole(publicNotebook.id, stranger.id)).toBeNull();
  });

  it("全体共有中に編集を許可すると、ログインユーザーに編集権限を与える", async () => {
    const communityNotebook = await createNotebook(owner.id, {
      isCommunityShared: true,
      allowCommunityEdits: true,
    });
    expect(await getNotebookRole(communityNotebook.id, stranger.id)).toBe("communityEditor");
    await expect(requireNotebookRole(communityNotebook.id, stranger.id, "member")).resolves.toBe(
      "communityEditor",
    );
    await expect(requireNotebookRole(communityNotebook.id, stranger.id, "owner")).rejects.toThrow();
  });

  it("全体共有が停止中、または閲覧のみなら編集権限を与えない", async () => {
    const unshared = await createNotebook(owner.id, { allowCommunityEdits: true });
    const readOnly = await createNotebook(owner.id, { isCommunityShared: true });
    expect(await getNotebookRole(unshared.id, stranger.id)).toBeNull();
    expect(await getNotebookRole(readOnly.id, stranger.id)).toBeNull();
  });
});

describe("requireNotebookRole", () => {
  it("member を要求すると、owner と editor は通り、それ以外は拒否される", async () => {
    await expect(requireNotebookRole(notebook.id, owner.id, "member")).resolves.toBe("owner");
    await expect(requireNotebookRole(notebook.id, editor.id, "member")).resolves.toBe("editor");
    await expect(requireNotebookRole(notebook.id, stranger.id, "member")).rejects.toThrow();
  });

  it("owner を要求すると、作成者だけが通る", async () => {
    await expect(requireNotebookRole(notebook.id, owner.id, "owner")).resolves.toBe("owner");
    await expect(requireNotebookRole(notebook.id, editor.id, "owner")).rejects.toThrow();
    await expect(requireNotebookRole(notebook.id, stranger.id, "owner")).rejects.toThrow();
  });

  it("存在しない単語帳は拒否される", async () => {
    await expect(requireNotebookRole("no-such-notebook", owner.id, "member")).rejects.toThrow();
  });
});

describe("共同編集者と全体共有", () => {
  it("全体共有で編集できる単語帳でも、共同編集者は共同編集者として扱う", async () => {
    const owner = await createUser();
    const editor = await createUser();
    const notebook = await createNotebook(owner.id, {
      isCommunityShared: true,
      allowCommunityEdits: true,
    });
    await addEditor(notebook.id, editor.id);
    expect(await getNotebookRole(notebook.id, editor.id)).toBe("editor");
  });
});

describe("requireNotebookShareAccess", () => {
  it("リンク公開ならログインを求めず、全体共有だけならログインを求め、どちらでもなければ見つからない", async () => {
    await expect(
      requireNotebookShareAccess({ isPublic: true, isCommunityShared: false }),
    ).resolves.toBeUndefined();
    await expect(
      requireNotebookShareAccess({ isPublic: true, isCommunityShared: true }),
    ).resolves.toBeUndefined();
    // リクエストの外で呼ぶので、ログインの確認をしようとするとエラーになる
    await expect(
      requireNotebookShareAccess({ isPublic: false, isCommunityShared: true }),
    ).rejects.toThrow("リクエストの外から呼ばれました");
    const notFound = await requireNotebookShareAccess({
      isPublic: false,
      isCommunityShared: false,
    }).catch((error: unknown) => error);
    expect(notFound).toBeInstanceOf(Response);
    expect((notFound as Response).status).toBe(404);
  });
});
