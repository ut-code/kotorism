import { createContext, useContext } from "react";

export const SectionPracticeCompletionContext = createContext<(() => Promise<void>) | null>(null);

export function useSectionPracticeCompletion() {
  return useContext(SectionPracticeCompletionContext);
}
