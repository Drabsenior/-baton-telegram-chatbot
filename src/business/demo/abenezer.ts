import { Business } from '../types';

const LINKEDIN = 'https://www.linkedin.com/in/abenezer-maregu-560016236';

/**
 * A public copy of the résumé (PDF), once it's hosted: ABENEZER_RESUME_URL in .env.
 * Until then the assistant points to LinkedIn.
 */
const resumePdf = process.env.ABENEZER_RESUME_URL?.trim();

/**
 * Abenezer's own portfolio assistant. Everything here comes from his résumé.
 * Questions without an answer yet (rates, process, timelines, support) go to him.
 */
export const abenezer: Business = {
  id: 'abenezer',
  name: 'Abenezer Maregu',
  type: 'freelancer',
  timeZone: 'Africa/Addis_Ababa',
  team: 'Abenezer',
  offeringsLabel: 'skills',
  offerings: [
    { name: 'Flutter', note: 'TaxiPay driver app, Gym Capo' },
    { name: 'Dart' },
    { name: 'NestJS', aliases: ['nest', 'nest js'], note: 'TaxiPay payments API, Seeb AI agents' },
    { name: 'Node.js', aliases: ['node', 'nodejs'] },
    { name: 'TypeScript' },
    { name: 'JavaScript' },
    { name: 'Laravel', note: 'Gym Capo backend' },
    { name: 'PHP' },
    { name: 'React' },
    { name: 'React Native', aliases: ['expo'] },
    { name: 'Next.js', aliases: ['nextjs', 'next'] },
    { name: 'PostgreSQL', aliases: ['postgres'] },
    { name: 'MySQL' },
    { name: 'MongoDB', aliases: ['mongo'] },
    { name: 'Redis' },
    { name: 'Docker' },
    { name: 'AWS', aliases: ['amazon web services'] },
    { name: 'Firebase' },
    { name: 'Socket.IO', aliases: ['socketio', 'websockets', 'websocket'] },
    { name: 'BullMQ', aliases: ['job queues'] },
    { name: 'Twilio', note: 'AI phone and SMS agents at Seeb AI' },
    { name: 'LiveKit', note: 'voice agents' },
    { name: 'Ultravox', note: 'voice agents' },
    { name: 'OpenAI', aliases: ['chatgpt', 'gpt'] },
    { name: 'Claude', aliases: ['anthropic'] },
    { name: 'Gemini' },
  ],
  contact: {
    email: 'abenezermaru91@gmail.com',
    linkedin: LINKEDIN,
    github: 'https://github.com/Drabsenior',
  },
  answers: {
    what_i_build:
      'Abenezer builds mobile apps (Flutter), backends and APIs (NestJS, Laravel), and AI features: LLM agents that handle phone calls, texts and email, with tests that check their answers.',
    tech_stack:
      'Flutter and Dart; TypeScript with NestJS and Node.js; PHP with Laravel; React and Next.js; PostgreSQL, MySQL, MongoDB and Redis; Docker and AWS. For AI: OpenAI, Claude and Gemini, with Twilio, Ultravox and LiveKit for voice.',
    portfolio:
      'Highlights: TaxiPay (a Flutter app and Telebirr payments backend for taxi fares), Seeb AI (AI receptionists that answer calls, texts and emails for US businesses) and Gym Capo (an open-source Flutter and Laravel fitness app). Code: https://github.com/Drabsenior',
    open_to_work: 'Yes. Abenezer is open to remote roles, full-time or contract.',
    remote:
      'He is based in Addis Ababa, Ethiopia (UTC+3) and works remotely. His day overlaps fully with European working hours and with US East Coast mornings.',
    resume: {
      text: resumePdf
        ? `Here's Abenezer's résumé (PDF): ${resumePdf}\nHis full history is on LinkedIn: ${LINKEDIN}`
        : `His full history is on LinkedIn: ${LINKEDIN}`,
      // Someone asking for the résumé is probably hiring: tell Abenezer, so he can say hi.
      handoff: true,
    },
    experience:
      '7 years shipping mobile, web and backend software to production. B.Sc. in Computer Science (Unity University) and AWS Certified Cloud Practitioner.',
    // Left for Abenezer to answer: rates, timeline, process, maintenance, languages, reviews.
  },
  quickReplies: ['what_i_build', 'portfolio', 'open_to_work', 'contact'],
  templates: {
    greeting: "Hi! 👋 I'm Abenezer's assistant. Ask me about his work, skills or availability, or tap a question below.",
    offeringYes: 'Yes, Abenezer works with {item}{details}.',
    offeringNo: "{item} isn't something Abenezer works with right now.",
  },
};
