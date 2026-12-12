import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";
import Link from "@/components/Link";

import EyeIcon from "@/components/EyeIcon";
import StarCountEditor from "@/components/StarCountEditor";
import { useStarColors } from "@/hooks/useStarColors";
import { useStudyTimer } from "@/hooks/useStudyTimer";
import { starColorFor } from "@/lib/shared/star-colors";
import type { CardData } from "@/lib/shared/card-data";
import { deckProgressKey, restoreStudyProgress, studyUnitKey } from "@/lib/shared/deck-progress";
import { useSessionProgress } from "@/hooks/useSessionProgress";
import MultiElementCard from "@/components/my-notebooks/MultiElement"; //三次元用の多角柱・両面フリップUIを導入

type Card = {
  id: string;
  data: CardData;
  starred: boolean;
  starCount: number;
  viewCount: number;
};

type StudyUnit = {
  card: Card;
  key: string;
  values: Record<string, string>;
};

function expandToUnits(card: Card, bodyColumns: string[]): StudyUnit[] {
  return card.data.rows.map((row, rowIndex) => {
    const values: Record<string, string> = {};
    for (const column of bodyColumns) {
      if (row[column] !== undefined) values[column] = row[column];
    }
    return { card, key: studyUnitKey(card.id, rowIndex), values };
  });
}

function shuffleOrder(length: number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export default function StudyDeck({
  notebookId,
  columns,
  cards,
  mode,
}: {
  notebookId: string;
  columns: string[];
  cards: Card[];
  mode: "study" | "review";
}) {
  const units = useMemo(() => {
    const bodyColumns = columns.slice(1);
    return cards.flatMap((card) => expandToUnits(card, bodyColumns));
  }, [cards, columns]);

  const [order, setOrder] = useState(() => units.map((_, i) => i));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [frontColumn, setFrontColumn] = useState<string>(columns[0] ?? "");

  const [slideDir, setSlideDir] = useState<"next" | "prev" | null>(null);
  const [shuffleCount, setShuffleCount] = useState(0);

  // 画面の幅・高さから最適なカード寸法をリアルタイムに計算する（上下ボタン配置に合わせた流体サイジング）
  const [cardSize, setCardSize] = useState({ width: 320, height: 220 });
  useEffect(() => {
    function updateCardSize() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // PCでも左右の丸ボタンがなくなったため、横幅は画面幅いっぱいにゆったり使える
      const availableW = vw - 32;

      // 上下に確保する余白（上部進捗バー＋「↑ 前の単語」ボタン＋回転コントロール＋「次の単語 ↓」ボタン分として約310pxを確保）
      const availableH = vh - 310;

      // アスペクト比 約1.6:1 を保ちつつ、幅・高さの両方に収まるサイズを算出（最小280px〜最大640px）
      const width = Math.round(Math.max(280, Math.min(640, availableW, availableH * 1.6)));
      const height = Math.round(width / 1.6);

      setCardSize({ width, height });
    }

    updateCardSize();
    window.addEventListener("resize", updateCardSize);
    return () => window.removeEventListener("resize", updateCardSize);
  }, []);

  // 画面表示中は背景の縦スクロールとスマホのバウンス（オーバースクロール）を無効化する
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevOverscroll = body.style.overscrollBehavior;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  // 途中経過の復元・保存
  const { restored } = useSessionProgress(
    deckProgressKey(mode, notebookId),
    { order: order.map((i) => units[i].key), index, frontColumn },
    (saved) => {
      const progress = restoreStudyProgress(
        saved,
        units.map((unit) => unit.key),
      );
      if (!progress) return;
      setOrder(progress.order);
      setIndex(progress.index);
      if (progress.frontColumn && columns.includes(progress.frontColumn)) {
        setFrontColumn(progress.frontColumn);
      }
    },
  );

  useStudyTimer({ kind: "deck", deckId: notebookId, mode });

  const current = units[order[index]];
  const currentCard = current.card;

  function valuesFor(column: string, isHead: boolean): string[] {
    if (isHead) return currentCard.data.head ? [currentCard.data.head] : [];
    const value = current.values[column];
    return value !== undefined ? [value] : [];
  }

  const rawActiveColumns = columns.filter((col, idx) => valuesFor(col, idx === 0).length > 0);

  const activeColumns = rawActiveColumns.includes(frontColumn)
    ? [frontColumn, ...rawActiveColumns.filter((col) => col !== frontColumn)]
    : rawActiveColumns;

  const bodyColumns = activeColumns.slice(1);
  const is3DMode = activeColumns.length >= 2;

  const faces = activeColumns.map((colName) => {
    const isHead = colName === columns[0];
    const values = valuesFor(colName, isHead);
    return <CardFace key={colName} colName={colName} value={values[0] ?? "—"} isHead={isHead} />;
  });

  const actionUrl = `/my-notebooks/${notebookId}`;
  const starFetcher = useFetcher();
  const viewFetcher = useFetcher();
  const [starOverrides, setStarOverrides] = useState<
    Record<string, { baseStarred: boolean; starred: boolean; starCount: number }>
  >({});
  const override = starOverrides[currentCard.id];
  const displayedStar =
    override && override.baseStarred === currentCard.starred
      ? override
      : { starred: currentCard.starred, starCount: currentCard.starCount };

  function handleToggleStar() {
    const next = displayedStar.starred
      ? { starred: false, starCount: displayedStar.starCount }
      : { starred: true, starCount: displayedStar.starCount + 1 };
    setStarOverrides((prev) => ({
      ...prev,
      [currentCard.id]: { baseStarred: currentCard.starred, ...next },
    }));
  }

  const { colors: starColors } = useStarColors();
  const starColor = starColorFor(displayedStar.starCount, starColors);

  const countedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!restored) return;
    if (countedIdRef.current === currentCard.id) return;
    countedIdRef.current = currentCard.id;
    viewFetcher.submit(
      { intent: "incrementViewCount", cardId: currentCard.id, mode },
      { method: "post", action: actionUrl },
    );
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard.id, restored]);

  const goNext = useCallback(() => {
    setFlipped(false);
    setIndex((i) => {
      if (i >= order.length - 1) return i;
      setSlideDir("next");
      return i + 1;
    });
  }, [order.length]);

  const goPrev = useCallback(() => {
    setFlipped(false);
    setIndex((i) => {
      if (i <= 0) return i;
      setSlideDir("prev");
      return i - 1;
    });
  }, []);

  function shuffle() {
    setSlideDir("next");
    setShuffleCount((c) => c + 1);
    setOrder(shuffleOrder(units.length));
    setIndex(0);
    setFlipped(false);
  }

  // PC向けキーボードショートカット:
  // - Enter / ↓: 次の単語へ
  // - Backspace / ↑: ひとつ前の単語へ
  // - ← / →: 2面以上のカードはMultiElementCard側で面が回転する（1面のみのカードはここで反転）
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "Enter" || e.key === "ArrowDown") {
        e.preventDefault();
        goNext();
      } else if (e.key === "Backspace" || e.key === "ArrowUp") {
        e.preventDefault();
        goPrev();
      } else if (!is3DMode && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, is3DMode]);

  // 上下スワイプ判定（横スワイプはMultiElementCardの回転に譲るため、縦移動が横移動より大きいときだけ反応）
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      swipeStartRef.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!swipeStartRef.current) return;
      const dx = e.clientX - swipeStartRef.current.x;
      const dy = e.clientY - swipeStartRef.current.y;
      swipeStartRef.current = null;

      if (Math.abs(dy) > 45 && Math.abs(dy) > Math.abs(dx)) {
        if (dy < 0) {
          goNext(); // 上スワイプ → 次の単語
        } else {
          goPrev(); // 下スワイプ → 前の単語
        }
      }
    },
    onPointerCancel: () => {
      swipeStartRef.current = null;
    },
  };

  return (
    <div className="fixed inset-0 z-50 flex h-dvh flex-col items-center justify-center overflow-y-auto bg-zinc-50 px-4 py-4 overscroll-none dark:bg-zinc-950">
      {/* 右上の閉じるボタン */}
      <Link
        href={`/my-notebooks/${notebookId}`}
        aria-label="学習モードを閉じる"
        className="fixed top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full text-lg text-zinc-500 transition-colors hover:bg-black/5 hover:text-black sm:top-6 sm:right-6 sm:h-11 sm:w-11 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
      >
        ✕
      </Link>

      {/* 全体ラッパー */}
      <div className="flex w-full max-w-4xl flex-col items-center gap-2.5 sm:gap-3.5">
        {/* 進捗と最初の面選択UI */}
        <div
          style={{ maxWidth: `${cardSize.width}px` }}
          className="flex w-full items-center justify-between text-sm text-zinc-500 sm:text-base"
        >
          <p className="font-medium">
            {index + 1} / {order.length}
          </p>

          <select
            value={frontColumn}
            onChange={(e) => {
              setFrontColumn(e.target.value);
              setFlipped(false);
              e.currentTarget.blur();
            }}
            className="rounded-lg border border-black/[.08] bg-white px-2.5 py-1.5 text-xs sm:text-sm dark:border-white/[.145] dark:bg-zinc-900"
          >
            {columns.map((col) => (
              <option key={col} value={col}>
                おもて: {col}
              </option>
            ))}
          </select>
        </div>

        {/* 上配置の「前の単語」ボタン（下スワイプ・↑キー・上から降りてくるアニメーションと対応） */}
        <button
          type="button"
          onClick={goPrev}
          disabled={index === 0}
          aria-label="前の単語"
          className="relative z-20 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-black/[.08] bg-white px-4 py-1.5 text-xs font-medium shadow-xs transition-all hover:-translate-y-0.5 hover:border-black/[.2] disabled:pointer-events-none disabled:opacity-30 sm:px-5 sm:py-2 sm:text-sm dark:border-white/[.145] dark:bg-zinc-900 dark:hover:border-white/[.3]"
        >
          <span aria-hidden="true">↑</span>
          <span>前の単語</span>
        </button>

        {/* 中央エリア：カード本体（上下スライドアニメーション＆上下スワイプ領域） */}
        <div
          key={`${order[index]}-${shuffleCount}`}
          style={{ width: `${cardSize.width}px` }}
          className={`relative z-0 mx-auto touch-none ${
            slideDir === "next"
              ? "animate-card-next"
              : slideDir === "prev"
                ? "animate-card-prev"
                : ""
          }`}
          {...swipeHandlers}
        >
          {is3DMode ? (
            <div className="flex flex-col items-center gap-2">
              <MultiElementCard
                key={`${order[index]}-${frontColumn}-${cardSize.width}-${cardSize.height}`}
                faces={faces}
                columnNames={activeColumns}
                width={cardSize.width}
                height={cardSize.height}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              style={{ height: `${cardSize.height}px` }}
              className="my-4 flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-black/[.08] bg-white p-6 text-center shadow-sm transition-colors hover:border-black/[.15] sm:gap-4 sm:rounded-3xl sm:p-10 dark:border-coral-800 dark:bg-coral-900/60 dark:hover:border-coral-500"
            >
              {!flipped ? (
                <>
                  <span className="text-[clamp(0.75rem,1.5vw,0.875rem)] font-medium tracking-wide text-zinc-500 uppercase dark:text-coral-200">
                    {frontColumn}
                  </span>
                  <span className="text-[clamp(1.5rem,4vw,2.5rem)] font-semibold text-black dark:text-zinc-50">
                    {currentCard.data.head || "—"}
                  </span>
                </>
              ) : bodyColumns.length > 0 ? (
                <div className="flex flex-col gap-3 sm:gap-5">
                  {bodyColumns.map((column) => {
                    const value = current.values[column];
                    if (value === undefined) return null;
                    return (
                      <div key={column}>
                        <p className="text-[clamp(0.75rem,1.5vw,0.875rem)] font-medium tracking-wide text-zinc-500 uppercase dark:text-coral-200">
                          {column}
                        </p>
                        <p className="text-[clamp(1.125rem,2.5vw,1.5rem)] text-black dark:text-zinc-50">
                          {value}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-zinc-500 sm:text-base dark:text-coral-200">
                  他に項目がありません
                </p>
              )}
              <span className="mt-1 text-xs text-zinc-500 sm:text-sm dark:text-coral-300">
                <span className="sm:hidden">タップで{flipped ? "表に戻す" : "裏返す"}</span>
                <span className="hidden sm:inline">
                  クリック または ← → キーで{flipped ? "表に戻す" : "裏返す"}
                </span>
              </span>
            </button>
          )}

          {/* 右上の★・回数・閲覧数バッジ */}
          <div
            className={`absolute right-3 flex items-center gap-1 sm:right-5 sm:gap-1.5 ${
              activeColumns.length >= 3
                ? "top-10"
                : activeColumns.length === 2
                  ? "top-6"
                  : "top-6 sm:top-7"
            }`}
          >
            <starFetcher.Form method="post" action={actionUrl} onSubmit={handleToggleStar}>
              <input type="hidden" name="intent" value="toggleStar" />
              <input type="hidden" name="cardId" value={currentCard.id} />
              <button
                type="submit"
                aria-label={displayedStar.starred ? "★を外す" : "★をつける"}
                style={starColor ? { color: starColor } : undefined}
                className={
                  starColor
                    ? "text-2xl transition-opacity hover:opacity-75"
                    : "text-2xl text-zinc-300 transition-colors hover:text-zinc-400 dark:text-zinc-700 dark:hover:text-zinc-500"
                }
              >
                {displayedStar.starred ? "★" : "☆"}
              </button>
            </starFetcher.Form>
            <StarCountEditor
              cardId={currentCard.id}
              notebookId={notebookId}
              starCount={displayedStar.starCount}
              color={starColor}
            />
            <span
              aria-label="暗記モードで表示した回数"
              className="inline-flex items-center gap-0.5 text-sm text-zinc-500 dark:text-zinc-600"
            >
              <EyeIcon className="h-6 w-6" />
              {currentCard.viewCount}
            </span>
          </div>
        </div>

        {/* 下部コントロールエリア：「次の単語 ↓」メインボタン ＋「シャッフル」 */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={goNext}
              disabled={index === order.length - 1}
              aria-label="次の単語"
              className="relative z-20 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-button-notebook px-5 py-2 text-xs font-medium text-white shadow-sm transition-all hover:translate-y-0.5 hover:bg-button-notebook-hover hover:shadow-lg hover:shadow-coral-200 disabled:pointer-events-none disabled:opacity-30 sm:px-6 sm:py-2.5 sm:text-sm dark:hover:shadow-none"
            >
              <span>次の単語</span>
              <span aria-hidden="true">↓</span>
            </button>

            <button
              type="button"
              onClick={shuffle}
              className="whitespace-nowrap rounded-full border border-coral-300 px-4 py-2 text-xs text-coral-700 transition-colors hover:border-coral-500 hover:text-coral-800 sm:px-5 sm:py-2.5 sm:text-sm dark:border-coral-900/50 dark:text-coral-300 dark:hover:border-coral-600 dark:hover:text-coral-200"
            >
              シャッフル
            </button>
          </div>

          {/* 操作ヒント */}
          <p className="text-center text-[11px] text-zinc-400 sm:text-xs dark:text-zinc-500">
            <span className="sm:hidden">上下スワイプで単語移動 ・ 左右スワイプ・タップで回転</span>
            <span className="hidden sm:inline">
              {is3DMode ? "← → キーで面を回転" : "← → キーで反転"} ・ ↑ ↓ / Enter で単語を切り替え
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function CardFace({ colName, value, isHead }: { colName: string; value: string; isHead: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center sm:gap-3">
      <span className="text-[clamp(0.75rem,1.5vw,0.875rem)] font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-500">
        {colName}
      </span>
      <span
        className={
          isHead
            ? "text-[clamp(1.5rem,4vw,2.5rem)] font-semibold text-black dark:text-zinc-50"
            : "text-[clamp(1.125rem,2.5vw,1.5rem)] text-zinc-800 dark:text-zinc-200"
        }
      >
        {value}
      </span>
    </div>
  );
}
