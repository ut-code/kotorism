import React, { useEffect, useRef, useState } from "react";

interface MultiElementCardProps {
  faces: React.ReactNode[];
  columnNames?: string[];
  width?: number;
  height?: number;
  showHint?: boolean;
}

const MultiElementCard: React.FC<MultiElementCardProps> = ({
  faces,
  columnNames = [],
  width = 340,
  height = 220,
  showHint = true,
}) => {
  const [rotationStep, setRotationStep] = useState(0);
  // ドラッグ中のリアルタイム傾き角度（deg）
  const [dragAngleOffset, setDragAngleOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const numFaces = faces.length;
  const angleStep = 360 / numFaces;

  // 正多角形の重心から面までの距離（2面のときは表裏の重なり防止で 1px）
  const tz = numFaces === 2 ? 1 : Math.round(width / (2 * Math.tan(Math.PI / numFaces)));

  // N角柱の N に応じて見下ろし視点（perspectiveOriginY）を自動調整
  const perspectiveDist = 1000;
  const getPerspectiveOriginY = () => {
    if (numFaces <= 2) return "50%";
    const depthSpan = numFaces === 3 ? tz * 1.5 : tz * 2;
    const desiredPeek = height * 0.3;
    const originOffset = (desiredPeek * (perspectiveDist + depthSpan)) / depthSpan;
    const clampedOffset = Math.min(height * 0.8, originOffset);
    return `${Math.round(height * 0.5 - clampedOffset)}px`;
  };
  const perspectiveOriginY = getPerspectiveOriginY();

  // PC向けキーボード操作: 左右矢印キーで面を回転させる
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setRotationStep((prev) => prev - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setRotationStep((prev) => prev + 1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ポインター開始：横スワイプ回転の追跡を開始
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    didSwipeRef.current = false;
    setIsDragging(true);
  };

  // ポインター移動：横移動量に応じてリアルタイムに角柱を傾ける
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || !isDragging) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;

    // StudyDeck側の上下スワイプ（単語送り）と競合しないよう、横移動が優勢なときだけ追従させる
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      didSwipeRef.current = true;
      const ratio = Math.max(-1, Math.min(1, dx / (width * 0.55)));
      setDragAngleOffset(ratio * angleStep);
    }
  };

  // ポインター終了：一定以上横スワイプしていたら次の面へ確定
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;

    setIsDragging(false);
    setDragAngleOffset(0);
    pointerStartRef.current = null;

    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      if (dx < 0) {
        // 左へスワイプ → 次の面へ（柱を左に回す）
        setRotationStep((prev) => prev + 1);
      } else {
        // 右へスワイプ → 前の面へ（柱を右に回す）
        setRotationStep((prev) => prev - 1);
      }
    }
  };

  // タップ・クリック時の処理（横スワイプ直後は二重発火しないようスキップ）
  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const halfWidth = rect.width / 2;

    if (clickX < halfWidth) {
      setRotationStep((prev) => prev - 1);
    } else {
      setRotationStep((prev) => prev + 1);
    }
  };

  const targetAngle = rotationStep * -angleStep + dragAngleOffset;
  const currentIndex = ((rotationStep % numFaces) + numFaces) % numFaces;

  const prevIndex = (currentIndex - 1 + numFaces) % numFaces;
  const prevLabel = columnNames[prevIndex] || "前へ";

  const nextIndex = (currentIndex + 1) % numFaces;
  const nextLabel = columnNames[nextIndex] || "次へ";

  return (
    <div className="flex flex-col items-center gap-2">
      {/* 3D 視界領域 (perspective) */}
      <div
        style={{
          width: `${width}px`,
          height: `${height}px`,
          perspective: `${perspectiveDist}px`,
          perspectiveOrigin: `50% ${perspectiveOriginY}`,
          cursor: isDragging ? "grabbing" : "pointer",
          userSelect: "none",
        }}
        className={`group relative ${numFaces >= 3 ? "mt-8 mb-4" : "my-4"}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setIsDragging(false);
          setDragAngleOffset(0);
          pointerStartRef.current = null;
        }}
        onClick={handleClick}
      >
        {/* 多角柱・両面フリップ本体 */}
        <div
          style={{
            width: "100%",
            height: "100%",
            position: "relative",
            transformStyle: "preserve-3d",
            transition: isDragging ? "none" : "transform 0.55s cubic-bezier(0.25, 1, 0.5, 1)",
            transform: `translateZ(-${tz}px) rotateY(${targetAngle}deg)`,
          }}
        >
          {faces.map((content, index) => {
            const angle = index * angleStep;
            const isCurrentFace = index === currentIndex;

            return (
              <div
                key={index}
                style={{
                  transform: `rotateY(${angle}deg) translateZ(${tz}px)`,
                }}
                // 2面は表裏の重なり防止で hidden、3面以上は奥や隣の面の輪郭を残すため visible
                className={`absolute flex h-full w-full items-center justify-center rounded-2xl border border-black/18 border-t-black/30 bg-white p-6 shadow-xl shadow-black/10 inset-shadow-sm dark:border-coral-800 dark:border-t-coral-600 dark:bg-coral-950 dark:shadow-none ${
                  numFaces === 2 ? "[backface-visibility:hidden]" : "[backface-visibility:visible]"
                }`}
              >
                {/* 3面以上（特に5角柱以上の鈍角）で正面以外の文字が重なって見えないようフェードアウト */}
                <div
                  className={`transition-opacity duration-300 ${
                    numFaces >= 3 && !isCurrentFace && !isDragging ? "opacity-0" : "opacity-100"
                  }`}
                >
                  {content}
                </div>
              </div>
            );
          })}
        </div>

        {/* 左側ホバー時の回転ガイド */}
        <div className="pointer-events-none absolute inset-y-0 left-0 flex w-1/2 items-end justify-start pb-2 pl-2 opacity-0 transition-opacity group-hover:opacity-100">
          <span className="flex h-6 max-w-full items-center gap-1 rounded-full bg-black/10 px-2 text-xs font-bold whitespace-nowrap text-black backdrop-blur-sm dark:bg-white/10 dark:text-white">
            <span className="shrink-0">←</span>
            <span className="truncate">{prevLabel}</span>
          </span>
        </div>

        {/* 右側ホバー時の回転ガイド */}
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-1/2 items-end justify-end pr-2 pb-2 opacity-0 transition-opacity group-hover:opacity-100">
          <span className="flex h-6 max-w-full items-center gap-1 rounded-full bg-black/10 px-2 text-xs font-bold whitespace-nowrap text-black backdrop-blur-sm dark:bg-white/10 dark:text-white">
            <span className="truncate">{nextLabel}</span>
            <span className="shrink-0">→</span>
          </span>
        </div>
      </div>

      {/* 面の回転ボタン */}
      {showHint && (
        <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <button
            type="button"
            onClick={() => setRotationStep((prev) => prev - 1)}
            aria-label={`前の面（${prevLabel}）へ回す`}
            className="flex max-w-[9rem] items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 whitespace-nowrap transition-colors hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          >
            <span aria-hidden="true">←</span>
            <span className="truncate">{prevLabel}</span>
          </button>
          <span className="whitespace-nowrap">面を回す</span>
          <button
            type="button"
            onClick={() => setRotationStep((prev) => prev + 1)}
            aria-label={`次の面（${nextLabel}）へ回す`}
            className="flex max-w-[9rem] items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 whitespace-nowrap transition-colors hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          >
            <span className="truncate">{nextLabel}</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}

      {/* スクリーンリーダー用の現在面通知 */}
      <p role="status" className="sr-only">
        表示中の面: {columnNames[currentIndex] || `${currentIndex + 1}面目`}
      </p>
    </div>
  );
};

export default MultiElementCard;
