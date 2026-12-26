import BackLink from "@/components/learn/BackLink";
import { notFound } from "@/lib/server/http.server";

import { and, eq } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import { sectionProgress, sectionViews } from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import { SectionCard } from "@/components/learn/SectionCard";
import { getLanguage } from "@/lib/shared/learn/languages";
import { getSections } from "@/lib/shared/learn/content";
import { sectionCardStatus } from "@/lib/shared/learn/section-card-status";
import type { Route } from "./+types/route";

export async function loader({ params }: Route.LoaderArgs) {
  const { language: languageSlug } = params;
  const language = getLanguage(languageSlug);

  if (!language) {
    notFound();
  }

  const sections = await getSections(language.languageSlug);

  const user = await requireUser();
  const [progressRows, viewRows] = await Promise.all([
    db
      .select()
      .from(sectionProgress)
      .where(
        and(
          eq(sectionProgress.userId, user.id),
          eq(sectionProgress.language, language.languageSlug),
        ),
      ),
    // カードに「取り組んだ」を出すため、開いたことのあるセクションも読む
    db
      .select({ sectionSlug: sectionViews.sectionSlug })
      .from(sectionViews)
      .where(
        and(eq(sectionViews.userId, user.id), eq(sectionViews.language, language.languageSlug)),
      ),
  ]);
  const progressBySlug = new Map(progressRows.map((row) => [row.sectionSlug, row]));
  const viewedSlugs = new Set(viewRows.map((row) => row.sectionSlug));

  return { language, sections, progressBySlug, viewedSlugs };
}

export default function LearnLanguagePage({ loaderData }: Route.ComponentProps) {
  const { language, sections, progressBySlug, viewedSlugs } = loaderData;

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16 sm:py-24">
      <div className="w-full max-w-3xl">
        <BackLink href="/learn">言語一覧に戻る</BackLink>
      </div>

      <div className="mt-4 w-full max-w-3xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
          {language.label}の学習教材
        </h1>
        <p className="mt-3 text-base leading-7 text-zinc-600 dark:text-zinc-400">
          学びたいセクションを選んでください。
        </p>
      </div>

      <div className="mt-10 grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
        {sections.map((section, index) => {
          const progress = progressBySlug.get(section.sectionSlug);
          return (
            <SectionCard
              key={section.sectionSlug}
              href={`/learn/${language.languageSlug}/${section.sectionSlug}`}
              index={index}
              title={section.title}
              language={language.languageSlug}
              sectionSlug={section.sectionSlug}
              isLoggedIn
              manuallyTagged={progress?.manuallyTagged ?? false}
              practiceKind={section.practiceKind}
              status={sectionCardStatus({
                viewed: viewedSlugs.has(section.sectionSlug),
                hasPractice: section.hasPractice,
                practiceCompleted: progress?.practiceCompleted ?? false,
                attemptCount: progress?.attemptCount ?? 0,
                correctCount: progress?.correctCount ?? 0,
              })}
            />
          );
        })}
      </div>
    </main>
  );
}
