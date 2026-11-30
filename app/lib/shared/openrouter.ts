// 作文・翻訳セクションのAI添削で共通に使うOpenRouterの設定

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// OpenRouterの無料枠モデル（優先順）。無料モデルは予告なく提供終了したり、混雑で429になったりするため、
// OpenRouterの `models` フォールバック機能で、先頭のモデルが使えないときは次のモデルに自動で切り替える。
// 最後の "openrouter/free" は、その時点で使える無料モデルをOpenRouterが自動で選ぶルーター。
// 無料モデルの一覧: https://openrouter.ai/models?max_price=0
export const DEFAULT_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
  "openrouter/free",
] as const;

// OpenRouterの `models` に指定できるモデル数の上限
const MAX_FALLBACK_MODELS = 3;

// OPENROUTER_MODEL環境変数が指定されていればそれを最優先にし、残りをデフォルトのモデルで埋める
export function resolveModels(override: string | undefined): string[] {
  const preferred = override?.trim();
  const models = preferred
    ? [preferred, ...DEFAULT_MODELS]
    : [...DEFAULT_MODELS];
  return [...new Set(models)].slice(0, MAX_FALLBACK_MODELS);
}
