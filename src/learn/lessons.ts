import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { questionsFor } from '../bank';
import { Business } from '../business/types';

/** An answer the owner gave a client and chose to teach the assistant. */
export interface Lesson {
  id: string;
  /** What the client asked (the owner may have tidied it up). */
  question: string;
  /** What the assistant answers from now on: the owner's own words. */
  answer: string;
  /** The question it answers, when the assistant recognised it but had no answer of its own. */
  questionId?: string;
  savedAt: string;
}

/** Where lessons are kept between restarts. */
export interface LessonStore {
  load(businessId: string): Lesson[];
  save(businessId: string, lessons: Lesson[]): void;
}

/** One JSON file per business, in a folder on this machine (data/lessons by default, not in git). */
export class FileLessonStore implements LessonStore {
  constructor(private readonly dir: string) {}

  load(businessId: string): Lesson[] {
    try {
      const lessons: unknown = JSON.parse(readFileSync(this.file(businessId), 'utf8'));
      return Array.isArray(lessons) ? (lessons as Lesson[]) : [];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new Error(`Couldn't read the saved answers for ${businessId}: ${(e as Error).message}`);
    }
  }

  save(businessId: string, lessons: Lesson[]): void {
    mkdirSync(this.dir, { recursive: true });
    const file = this.file(businessId);
    // Write a copy, then swap it in, so a crash mid-write never leaves half a file.
    writeFileSync(`${file}.tmp`, `${JSON.stringify(lessons, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  }

  private file(businessId: string): string {
    return join(this.dir, `${businessId}.json`);
  }
}

/** For tests, and for running without saving anything. */
export class MemoryLessonStore implements LessonStore {
  private readonly saved = new Map<string, Lesson[]>();

  load(businessId: string): Lesson[] {
    return structuredClone(this.saved.get(businessId) ?? []);
  }

  save(businessId: string, lessons: Lesson[]): void {
    this.saved.set(businessId, structuredClone(lessons));
  }
}

/**
 * Folds lessons into a business. A question the assistant already recognised gets the owner's
 * answer (and stops bringing them in for it); anything else becomes a new question of its own.
 */
export function applyLessons(b: Business, lessons: Lesson[]): void {
  const bank = new Map(questionsFor(b.type).map((q) => [q.id, q]));
  for (const l of lessons) {
    const q = l.questionId ? bank.get(l.questionId) : undefined;
    // "Do you have X?" answers depend on X, and "talk to a person" always means a person.
    if (q && q.kind !== 'offering' && q.id !== 'talk_to_human') {
      b.answers[q.id] = { text: l.answer, handoff: false };
      continue;
    }
    const oneLine = l.question.replace(/\s+/g, ' ').trim();
    (b.custom ??= []).push({
      id: `lesson-${l.id}`,
      question: l.question,
      label: `💬 ${oneLine.length > 40 ? `${oneLine.slice(0, 39)}…` : oneLine}`,
      variants: [],
      answer: l.answer,
    });
  }
}
