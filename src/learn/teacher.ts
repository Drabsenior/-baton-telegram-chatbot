import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { BusinessesService } from '../business/businesses.service';
import { Matcher } from '../matcher/matcher';
import type { Clock } from '../tokens';
import { CLOCK, LESSONS, MATCHER } from '../tokens';
import { Lesson, applyLessons } from './lessons';
import type { LessonStore } from './lessons';

/**
 * Answers the owner chose to teach the assistant. Nothing is retrained: a saved answer is given
 * back word for word when a client asks the same thing, and forgetting it takes it straight back out.
 */
@Injectable()
export class Teacher implements OnModuleInit {
  private readonly logger = new Logger('Learning');
  private readonly lessons = new Map<string, Lesson[]>();

  constructor(
    @Inject(BusinessesService) private readonly businesses: BusinessesService,
    @Inject(LESSONS) private readonly store: LessonStore,
    @Inject(MATCHER) private readonly matcher: Matcher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    for (const b of this.businesses.all()) {
      const saved = this.store.load(b.id);
      if (!saved.length) continue;
      this.lessons.set(b.id, saved);
      this.apply(b.id);
      this.logger.log(`${b.name}: ${saved.length} saved answer${saved.length === 1 ? '' : 's'} loaded.`);
    }
  }

  /** Newest first. */
  saved(businessId: string): Lesson[] {
    return [...(this.lessons.get(businessId) ?? [])].reverse();
  }

  find(id: string): { businessId: string; lesson: Lesson } | undefined {
    for (const [businessId, list] of this.lessons) {
      const lesson = list.find((l) => l.id === id);
      if (lesson) return { businessId, lesson };
    }
    return undefined;
  }

  /** Saves (or updates) a lesson. A newer answer to the same question replaces the older one. */
  save(businessId: string, lesson: Omit<Lesson, 'savedAt'>): Lesson {
    const saved: Lesson = { ...lesson, savedAt: this.clock.now().toISOString() };
    const list = (this.lessons.get(businessId) ?? []).filter(
      (l) => l.id !== saved.id && !(saved.questionId && l.questionId === saved.questionId),
    );
    list.push(saved);
    this.store.save(businessId, list);
    this.lessons.set(businessId, list);
    this.apply(businessId);
    return saved;
  }

  forget(id: string): Lesson | undefined {
    const found = this.find(id);
    if (!found) return undefined;
    const list = this.lessons.get(found.businessId)!.filter((l) => l.id !== id);
    this.store.save(found.businessId, list);
    this.lessons.set(found.businessId, list);
    this.apply(found.businessId);
    return found.lesson;
  }

  private apply(businessId: string): void {
    const b = this.businesses.update(businessId, (fresh) => applyLessons(fresh, this.lessons.get(businessId) ?? []));
    // Get the new answers ready now, so the next client doesn't wait for them.
    this.matcher.knowledge(b).catch((e: Error) => this.logger.warn(`Couldn't prepare ${b.id}: ${e.message}`));
  }
}
