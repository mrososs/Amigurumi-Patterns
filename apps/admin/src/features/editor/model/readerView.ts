import { estimateReadingMinutes, type ArticleDocument } from '@amigurumi/article-schema';
import type { AdminPattern, Difficulty, MediaRef } from '@amigurumi/contracts';
import type { PatternForm } from './form.ts';

/** What the reader shows around the article body: header, meta line, attribution and credits. */
export interface ReaderView {
  title: string;
  summary: string;
  cover: MediaRef | null;
  categoryName: string;
  difficulty: Difficulty;
  readingMinutes: number;
  designer: { name: string; url: string | null };
  credits: readonly { label: string; url: string | null }[];
}

const blankToNull = (value: string) => (value.trim() === '' ? null : value.trim());

/** Reader header from the live form state. */
export function readerViewFromForm(input: {
  form: PatternForm;
  article: ArticleDocument | null;
  cover: MediaRef | null;
  categoryName: string;
}): ReaderView {
  const { form, article } = input;
  return {
    title: form.title.trim(),
    summary: form.summary.trim(),
    cover: input.cover,
    categoryName: input.categoryName,
    difficulty: form.difficulty,
    readingMinutes: article ? estimateReadingMinutes(article) : 1,
    designer: { name: form.designerName.trim(), url: blankToNull(form.designerUrl) },
    credits: form.credits
      .filter((credit) => credit.label.trim() !== '')
      .map((credit) => ({ label: credit.label.trim(), url: blankToNull(credit.url) })),
  };
}

/** Reader header from a stored pattern (the preview page). */
export function readerViewFromPattern(pattern: AdminPattern, categoryName: string): ReaderView {
  return {
    title: pattern.title,
    summary: pattern.summary,
    cover: pattern.cover,
    categoryName,
    difficulty: pattern.difficulty,
    readingMinutes: pattern.readingMinutes,
    designer: pattern.designer,
    credits: pattern.credits,
  };
}
