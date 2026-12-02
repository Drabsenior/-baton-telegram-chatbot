// The demo profile reads the résumé link when it loads, so set it before anything is imported.
vi.hoisted(() => {
  process.env.ABENEZER_RESUME_URL = 'https://example.com/resume.pdf';
});

import { demoBusiness } from '../src/business/demo';
import { FakeEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';

afterAll(() => {
  delete process.env.ABENEZER_RESUME_URL;
});

describe('Résumé', () => {
  it('offers the PDF when one is hosted, with LinkedIn too, and lets Abenezer know', async () => {
    const reply = await new Matcher(new FakeEmbedder()).reply(demoBusiness('abenezer')!, {}, 'can I see your CV?', new Date());
    expect(reply).toMatchObject({
      questionId: 'resume',
      via: 'owner',
      handoff: 'needs_person',
      text: "Here's Abenezer's résumé (PDF): https://example.com/resume.pdf\nHis full history is on LinkedIn: https://www.linkedin.com/in/abenezer-maregu-560016236",
    });
  });
});
