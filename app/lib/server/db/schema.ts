import { createId } from "@paralleldrive/cuid2";
import { relations } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { bool, createdAt, date, id, json, updatedAt } from "./columns";

const userRef = () =>
  text()
    .notNull()
    .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" });

const notebookRef = () =>
  text()
    .notNull()
    .references(() => notebooks.id, { onDelete: "cascade", onUpdate: "cascade" });

// My単語帳 1冊分（Excelから取り込んだ、または手動作成した単語帳）
export const notebooks = sqliteTable(
  "notebooks",
  {
    id: id(),
    title: text().notNull(),
    // Excelの1行目（ヘッダー）に対応する列名を、出現順のまま保存する
    columns: json<unknown>().notNull(),
    // trueの間、/share/[id] からログイン無しで閲覧できる
    isPublic: bool().notNull().default(false),
    // ログインユーザー向けの全体共有一覧に掲載する
    isCommunityShared: bool().notNull().default(false),
    // 全体共有を有効にした時刻。共有一覧の新着順に使う
    communitySharedAt: date(),
    // 全体共有中に、ログインユーザーが元の単語帳を編集できる
    allowCommunityEdits: bool().notNull().default(false),
    // 作成者がお気に入りにしているか。My単語帳の一覧で、お気に入りを一番上にまとめて並べる
    favorite: bool().notNull().default(false),
    // My単語帳の一覧での並び順（小さいほど上）。長押しで並べ替えると振り直す。
    // 同じ値どうし（並べ替える前の単語帳）は作成日の新しい順に並べる
    listPosition: integer().notNull().default(0),
    // 作成者が「学習済み」にしたか。My単語帳の一覧で、学習済みは一番下にまとめてグレーで並べる
    studied: bool().notNull().default(false),
    // 単語の入力補助に使う言語（"french" / "german" / "spanish" / "chinese"）。null は指定なし（補助を出さない）
    language: text(),
    userId: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("notebooks_userId_idx").on(t.userId),
    index("notebooks_isCommunityShared_communitySharedAt_idx").on(
      t.isCommunityShared,
      t.communitySharedAt,
    ),
  ],
);

// 単語帳の共同編集者（招待リンク経由で参加したユーザー）。カード・列の追加/編集/削除が可能。
// 閲覧のみの共有はNotebookの公開リンクまたは全体共有が担うため、
// ここでの共同編集者は常に編集可能（権限の区別を持たない）
export const notebookShares = sqliteTable(
  "notebook_shares",
  {
    id: id(),
    notebookId: notebookRef(),
    userId: userRef(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notebook_shares_notebookId_userId_key").on(t.notebookId, t.userId),
    index("notebook_shares_userId_idx").on(t.userId),
  ],
);

// 全体共有された単語帳に対する、ユーザーごとのお気に入り。
// 作成者自身の favorite は notebooks.favorite と同期し、人気順の集計にも含める
export const communityNotebookFavorites = sqliteTable(
  "community_notebook_favorites",
  {
    id: id(),
    notebookId: notebookRef(),
    userId: userRef(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("community_notebook_favorites_notebookId_userId_key").on(t.notebookId, t.userId),
    index("community_notebook_favorites_userId_createdAt_idx").on(t.userId, t.createdAt),
  ],
);

// 単語帳作成者が発行する、編集可能な共同編集者への招待リンク。トークンを知っていてログイン済みなら
// 誰でも開いてnotebook_sharesとして参加できる。作成者はいつでも個別に失効（削除）できる
export const notebookInvites = sqliteTable(
  "notebook_invites",
  {
    id: id(),
    token: text()
      .notNull()
      .$defaultFn(() => createId()),
    notebookId: notebookRef(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notebook_invites_token_key").on(t.token),
    index("notebook_invites_notebookId_idx").on(t.notebookId),
  ],
);

// 単語帳内の1単語（1行）分のデータ
export const cards = sqliteTable(
  "cards",
  {
    id: id(),
    notebookId: notebookRef(),
    // { [列名]: セルの値 } の形で、その行の全列を保持する
    data: json<unknown>().notNull(),
    // notebooks.columns で先頭に来る列を「表」、次を「裏」として暗記学習モードに使う
    position: integer().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("cards_notebookId_position_idx").on(t.notebookId, t.position)],
);

// 単語1件に対する、ユーザーごとの学習進捗。単語帳は共同編集者間で共有されるが、
// ★・表示回数はユーザーごとに独立させたいためcardsではなくここで持つ
export const cardProgress = sqliteTable(
  "card_progress",
  {
    id: id(),
    cardId: text()
      .notNull()
      .references(() => cards.id, { onDelete: "cascade", onUpdate: "cascade" }),
    userId: userRef(),
    // 現在★がついているか（復習抽出の対象になるかどうか）
    starred: bool().notNull().default(false),
    // ★を付けた累計回数。付け外しを繰り返すほど増え、覚えにくさの目安になる
    starCount: integer().notNull().default(0),
    // 暗記学習モード（/study, /review）でこの単語がカードとして表示された累計回数
    viewCount: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("card_progress_cardId_userId_key").on(t.cardId, t.userId),
    index("card_progress_userId_starred_idx").on(t.userId, t.starred),
  ],
);

export const users = sqliteTable(
  "users",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull(),
    emailVerified: bool().notNull().default(false),
    image: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_key").on(t.email)],
);

// 学習教材（/learn/[language]/[sectionSlug]）における、ユーザーごと・セクションごとの学習進捗。
// 「動詞の活用が苦手」「冠詞の一覧と縮約形が苦手」のように、セクション単位で苦手管理・復習日の提案を行う
export const sectionProgress = sqliteTable(
  "section_progress",
  {
    id: id(),
    userId: userRef(),
    // 言語スラッグ（例: "french"）
    language: text().notNull(),
    // セクションのスラッグ（例: "01"）。app/learn/[language]/[sectionSlug] に対応する
    sectionSlug: text().notNull(),
    // クイズ形式のセクション（例: 動詞活用ドリル）でのみ増える。読み物セクションでは常に0のまま
    attemptCount: integer().notNull().default(0),
    correctCount: integer().notNull().default(0),
    // 演習を完了したか
    practiceCompleted: bool().notNull().default(false),
    // Leitner式の箱番号（0〜6）。「正解」または「復習済みにする」操作のたび+1、誤答で0に戻る
    box: integer().notNull().default(0),
    // クイズでの誤答による自動タグ。読み物セクションでは（誤答が存在しないため）常にfalseのまま
    autoTagged: bool().notNull().default(false),
    // ユーザーが手動で付けたタグ。読み物セクションはこちらのみで苦手管理する
    manuallyTagged: bool().notNull().default(false),
    // 復習が必要かどうか（autoTagged・manuallyTaggedのいずれかがtrueならtrue）。一覧表示・絞り込みに使う
    needsReview: bool().notNull().default(false),
    nextReviewAt: createdAt(),
    lastReviewedAt: date(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("section_progress_userId_language_sectionSlug_key").on(
      t.userId,
      t.language,
      t.sectionSlug,
    ),
    index("section_progress_userId_language_needsReview_idx").on(
      t.userId,
      t.language,
      t.needsReview,
    ),
  ],
);

// 作文セクション（/learn/essay/[language]）での1回分の提出・AI添削結果
export const essaySubmissions = sqliteTable(
  "essay_submissions",
  {
    id: id(),
    userId: userRef(),
    // 言語スラッグ（例: "french"）
    language: text().notNull(),
    // お題の種類。"preset"ならapp/lib/shared/essay/topics.tsの事前用意お題、"custom"ならユーザー自身が指定したお題
    topicSource: text().notNull(),
    // プリセットお題を選んだ場合の、app/lib/shared/essay/topics.ts内での識別子。カスタムお題ではnull
    topicId: text(),
    // 実際に使われたお題文（プリセットの複製、またはユーザーが入力したお題）。
    // プリセット内容が将来変わっても過去の提出時点の文言を保てるよう複製して保持する
    topicPrompt: text().notNull(),
    targetWordCount: integer().notNull(),
    content: text().notNull(),
    // AIによる採点・添削結果。
    // { vocabulary: {max,score,comment}, grammar: {...}, structure: {...}, content: {...}, overallComment }
    feedback: json<unknown>().notNull(),
    // 採点に使ったOpenRouterのモデルID（監査・不具合調査用）
    model: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("essay_submissions_userId_language_createdAt_idx").on(t.userId, t.language, t.createdAt),
  ],
);

// 翻訳セクション（/learn/[language]/02）での1回分の提出・AI添削結果
export const translationSubmissions = sqliteTable(
  "translation_submissions",
  {
    id: id(),
    userId: userRef(),
    // 言語スラッグ（例: "french"）
    language: text().notNull(),
    // 題材の種類。"preset"ならapp/lib/shared/translation/problems.tsの事前用意問題、"custom"ならユーザー自身が用意した原文
    problemSource: text().notNull().default("preset"),
    // 訳す方向。"fromJapanese"（和文→外国語）または"toJapanese"（外国語→和文）
    direction: text().notNull(),
    // プリセット問題を選んだ場合の、app/lib/shared/translation/problems.ts内での識別子。カスタム題材ではnull
    problemId: text(),
    // 出題時点の原文。プリセット内容が将来変わっても過去の提出時点の文言を保てるよう複製して保持する。
    // カスタム題材ではユーザーが入力した原文
    sourceText: text().notNull(),
    // プリセット問題の模範解答（同上の理由で複製して保持する）。カスタム題材には模範解答が無いためnull
    referenceTranslation: text(),
    content: text().notNull(),
    // AIによる採点・添削結果。項目分けせず、総合点1つで採点する（作文セクションと異なる点）
    // { max, score, comment }
    feedback: json<unknown>().notNull(),
    // 採点に使ったOpenRouterのモデルID（監査・不具合調査用）
    model: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("translation_submissions_userId_language_createdAt_idx").on(
      t.userId,
      t.language,
      t.createdAt,
    ),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text().primaryKey(),
    expiresAt: date().notNull(),
    token: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text(),
    userAgent: text(),
    userId: userRef(),
  },
  (t) => [uniqueIndex("sessions_token_key").on(t.token), index("sessions_userId_idx").on(t.userId)],
);

export const accounts = sqliteTable(
  "accounts",
  {
    id: text().primaryKey(),
    // ログイン方法の種類（email/password なら "credential"、Google なら "google"）
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: userRef(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: date(),
    refreshTokenExpiresAt: date(),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("accounts_providerId_accountId_key").on(t.providerId, t.accountId),
    index("accounts_userId_idx").on(t.userId),
  ],
);

export const verifications = sqliteTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: date().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// ユーザーが単語帳を最後に開いた日時。トップページの「最近見た単語帳」に使う。
// 進捗（card_progress）は学習操作をしたときだけ更新されるため、閲覧だけの履歴は別に持つ
export const notebookViews = sqliteTable(
  "notebook_views",
  {
    id: id(),
    userId: userRef(),
    notebookId: notebookRef(),
    lastViewedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notebook_views_userId_notebookId_key").on(t.userId, t.notebookId),
    index("notebook_views_userId_lastViewedAt_idx").on(t.userId, t.lastViewedAt),
  ],
);

// ユーザーが学習ページ（/learn/[language]/[sectionSlug]）を最後に開いた日時。
// 読み物セクションのように進捗を操作しないページも履歴に残すため、section_progress とは別に持つ
export const sectionViews = sqliteTable(
  "section_views",
  {
    id: id(),
    userId: userRef(),
    // 言語スラッグ（例: "french"）
    language: text().notNull(),
    // セクションのスラッグ（例: "01"）
    sectionSlug: text().notNull(),
    lastViewedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("section_views_userId_language_sectionSlug_key").on(
      t.userId,
      t.language,
      t.sectionSlug,
    ),
    index("section_views_userId_lastViewedAt_idx").on(t.userId, t.lastViewedAt),
  ],
);

// 学習操作1回分のログ（カードの表示・クイズの回答・作文の提出など）。学習カレンダー（/history）で
// 日をクリックしたときの内訳表示に使う。単語帳やカードを削除しても過去の学習実績は残したいため、
// itemId・deckId には外部キーを張らない
export const studyEvents = sqliteTable(
  "study_events",
  {
    id: id(),
    userId: userRef(),
    occurredAt: createdAt(),
    // 操作の種類。lib/study-events.ts の STUDY_EVENT_TYPES のいずれか
    eventType: text().notNull(),
    // 操作の対象。カード系は cards.id、学習教材は sectionSlug、作文・翻訳は提出の id
    itemId: text().notNull(),
    // 単語帳での操作なら notebooks.id。学習教材・作文・翻訳では null
    deckId: text(),
    // 学習教材・作文・翻訳での操作なら言語スラッグ（例: "french"）。単語帳は言語を持たないため null
    language: text(),
  },
  (t) => [index("study_events_userId_occurredAt_idx").on(t.userId, t.occurredAt)],
);

// study_events の件数と study_time_logs の学習時間を「日本時間の日付 × 種類 × 単語帳 × 言語」ごとにまとめた集計。
// 学習カレンダーの過去12ヶ月分の表示を、ログ全件を読まずに出すために study_events / study_time_logs と同時に更新する
export const studyDailyStats = sqliteTable(
  "study_daily_stats",
  {
    id: id(),
    userId: userRef(),
    // 日本時間での日付（"YYYY-MM-DD"）
    day: text().notNull(),
    eventType: text().notNull(),
    // 一意キーに含めるため、該当しない場合は null ではなく空文字にする（SQLite の UNIQUE は NULL 同士を別物とみなす）
    deckId: text().notNull().default(""),
    language: text().notNull().default(""),
    count: integer().notNull().default(0),
    // 学習時間（秒）。study_time_logs と同時に加算する
    seconds: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex("study_daily_stats_userId_day_eventType_deckId_language_key").on(
      t.userId,
      t.day,
      t.eventType,
      t.deckId,
      t.language,
    ),
    index("study_daily_stats_userId_day_idx").on(t.userId, t.day),
  ],
);

// 学習ページ（暗記学習・クイズ・学習教材）を開いていた時間。ページを開くたびにブラウザ側で clientId を作り、
// 画面が表示されていて操作がある間の秒数を一定間隔で送って加算する。日付をまたいだら別の行にする
export const studyTimeLogs = sqliteTable(
  "study_time_logs",
  {
    id: id(),
    userId: userRef(),
    // ページを開くたびにブラウザ側で作る識別子
    clientId: text().notNull(),
    // 日本時間での日付（"YYYY-MM-DD"）
    day: text().notNull(),
    // study_events.eventType と同じ値（暗記学習なら "card_study"、学習教材のページなら "section_study"）
    eventType: text().notNull(),
    // 単語帳なら notebooks.id、学習教材なら sectionSlug
    itemId: text().notNull(),
    deckId: text(),
    language: text(),
    seconds: integer().notNull().default(0),
    startedAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("study_time_logs_userId_clientId_day_key").on(t.userId, t.clientId, t.day),
    index("study_time_logs_userId_day_idx").on(t.userId, t.day),
  ],
);

// 何日続けて学習しているか。学習を記録するたびに更新する（日の区切りは日本時間）
export const studyStreaks = sqliteTable(
  "study_streaks",
  {
    id: id(),
    userId: userRef(),
    // 最後に学習した日（"YYYY-MM-DD"）までの連続日数。最後の学習が一昨日以前なら、表示上は途切れた（0日）扱い
    currentStreak: integer().notNull().default(0),
    longestStreak: integer().notNull().default(0),
    lastStudyDay: text().notNull(),
    // お祝いメッセージを表示済みの節目（10・20・30…）。連続が途切れたら0に戻す
    celebratedStreak: integer().notNull().default(0),
  },
  (t) => [uniqueIndex("study_streaks_userId_key").on(t.userId)],
);

// 削除した単語帳の名前の控え。学習記録（study_events など）は単語帳を削除しても残すが、
// 単語帳の名前は notebooks と一緒に消えてしまうため、学習カレンダーで元の名前を出せるよう削除時に残しておく
export const deletedNotebooks = sqliteTable("deleted_notebooks", {
  // 削除した単語帳の notebooks.id（学習記録の deckId と同じ値）
  id: text().primaryKey(),
  title: text().notNull(),
  deletedAt: createdAt(),
});

export const notebooksRelations = relations(notebooks, ({ one, many }) => ({
  user: one(users, { fields: [notebooks.userId], references: [users.id] }),
  cards: many(cards),
  shares: many(notebookShares),
  communityFavorites: many(communityNotebookFavorites),
  invites: many(notebookInvites),
  views: many(notebookViews),
}));

export const notebookSharesRelations = relations(notebookShares, ({ one }) => ({
  notebook: one(notebooks, { fields: [notebookShares.notebookId], references: [notebooks.id] }),
  user: one(users, { fields: [notebookShares.userId], references: [users.id] }),
}));

export const communityNotebookFavoritesRelations = relations(
  communityNotebookFavorites,
  ({ one }) => ({
    notebook: one(notebooks, {
      fields: [communityNotebookFavorites.notebookId],
      references: [notebooks.id],
    }),
    user: one(users, { fields: [communityNotebookFavorites.userId], references: [users.id] }),
  }),
);

export const notebookInvitesRelations = relations(notebookInvites, ({ one }) => ({
  notebook: one(notebooks, { fields: [notebookInvites.notebookId], references: [notebooks.id] }),
}));

export const cardsRelations = relations(cards, ({ one, many }) => ({
  notebook: one(notebooks, { fields: [cards.notebookId], references: [notebooks.id] }),
  progress: many(cardProgress),
}));

export const cardProgressRelations = relations(cardProgress, ({ one }) => ({
  card: one(cards, { fields: [cardProgress.cardId], references: [cards.id] }),
  user: one(users, { fields: [cardProgress.userId], references: [users.id] }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  notebooks: many(notebooks),
  notebookShares: many(notebookShares),
  communityNotebookFavorites: many(communityNotebookFavorites),
  cardProgress: many(cardProgress),
  sectionProgress: many(sectionProgress),
  notebookViews: many(notebookViews),
  sectionViews: many(sectionViews),
  essaySubmissions: many(essaySubmissions),
  translationSubmissions: many(translationSubmissions),
  studyEvents: many(studyEvents),
  studyDailyStats: many(studyDailyStats),
  studyTimeLogs: many(studyTimeLogs),
  studyStreak: one(studyStreaks),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const notebookViewsRelations = relations(notebookViews, ({ one }) => ({
  user: one(users, { fields: [notebookViews.userId], references: [users.id] }),
  notebook: one(notebooks, { fields: [notebookViews.notebookId], references: [notebooks.id] }),
}));

export const studyStreaksRelations = relations(studyStreaks, ({ one }) => ({
  user: one(users, { fields: [studyStreaks.userId], references: [users.id] }),
}));

export const sectionProgressRelations = relations(sectionProgress, ({ one }) => ({
  user: one(users, { fields: [sectionProgress.userId], references: [users.id] }),
}));

export const sectionViewsRelations = relations(sectionViews, ({ one }) => ({
  user: one(users, { fields: [sectionViews.userId], references: [users.id] }),
}));

export const essaySubmissionsRelations = relations(essaySubmissions, ({ one }) => ({
  user: one(users, { fields: [essaySubmissions.userId], references: [users.id] }),
}));

export const translationSubmissionsRelations = relations(translationSubmissions, ({ one }) => ({
  user: one(users, { fields: [translationSubmissions.userId], references: [users.id] }),
}));

export const studyEventsRelations = relations(studyEvents, ({ one }) => ({
  user: one(users, { fields: [studyEvents.userId], references: [users.id] }),
}));

export const studyDailyStatsRelations = relations(studyDailyStats, ({ one }) => ({
  user: one(users, { fields: [studyDailyStats.userId], references: [users.id] }),
}));

export const studyTimeLogsRelations = relations(studyTimeLogs, ({ one }) => ({
  user: one(users, { fields: [studyTimeLogs.userId], references: [users.id] }),
}));
