import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BusinessesService } from '../src/business/businesses.service';
import { FileLessonStore, MemoryLessonStore } from '../src/learn/lessons';
import { Teacher } from '../src/learn/teacher';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';

const clock = { now: () => new Date('2026-12-02T10:00:00Z') };

describe('Learned answers', () => {
  it('keeps saved answers in a file and loads them again after a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'baton-lessons-'));
    try {
      const store = new FileLessonStore(dir);
      expect(store.load('abenezer')).toEqual([]);
      const first = new Teacher(new BusinessesService(), store, new Matcher(new FakeEmbedder()), clock);
      first.save('abenezer', { id: 'abc', question: 'where are yo ulocated at', answer: 'Addis Ababa, working remotely.' });
      expect(JSON.parse(readFileSync(join(dir, 'abenezer.json'), 'utf8'))).toHaveLength(1);

      const businesses = new BusinessesService();
      new Teacher(businesses, new FileLessonStore(dir), new Matcher(new FakeEmbedder()), clock).onModuleInit();
      expect(businesses.get('abenezer').custom?.map((c) => c.answer)).toContain('Addis Ababa, working remotely.');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a taught answer to a question that always went to you (rates) is answered from then on', async () => {
    const businesses = new BusinessesService();
    const matcher = new Matcher(new FakeEmbedder());
    const teacher = new Teacher(businesses, new MemoryLessonStore(), matcher, clock);
    const ask = () => matcher.reply(businesses.get('abenezer'), {}, 'how much do you charge?', clock.now());

    expect(await ask()).toMatchObject({ questionId: 'rates', handoff: 'needs_person' });
    businesses.get('abenezer').telegram = { chatId: 42 };
    businesses.get('abenezer').learned = { remote: ['where r u based'] };
    teacher.save('abenezer', { id: 'r1', question: 'how much do you charge?', questionId: 'rates', answer: 'Projects start at $500. Tell me about yours!' });
    expect(await ask()).toMatchObject({ type: 'answer', text: 'Projects start at $500. Tell me about yours!', handoff: undefined });

    // The Telegram link and "Did you mean" wordings survive the rebuild; forgetting restores the old behaviour.
    const b = businesses.get('abenezer');
    expect(b.telegram).toEqual({ chatId: 42 });
    expect(b.learned).toEqual({ remote: ['where r u based'] });
    expect(b.answers.rates).toEqual({ text: 'Projects start at $500. Tell me about yours!', handoff: false });
    teacher.forget('r1');
    expect(await ask()).toMatchObject({ handoff: 'needs_person' });
  });

  it('a newer answer to the same question replaces the older one', () => {
    const teacher = new Teacher(new BusinessesService(), new MemoryLessonStore(), new Matcher(new FakeEmbedder()), clock);
    teacher.save('abenezer', { id: 'a', question: 'rates?', questionId: 'rates', answer: 'old' });
    teacher.save('abenezer', { id: 'b', question: 'how much?', questionId: 'rates', answer: 'new' });
    expect(teacher.saved('abenezer').map((l) => l.answer)).toEqual(['new']);
  });
});
