# Baton

Website chat that runs on autopilot and hands the conversation to you, like a relay baton.

Most questions a business gets are the same thirty, worded a hundred ways. Baton answers those from the
owner's own information, without paying a chat model to do it. A chat model is only for what's left, and a
person takes over whenever it matters.

> **Status: stage 1 of 4.** The matcher, the question bank and the chat API are built and tested.
> Telegram takeover, reading the owner's website, and the AI step are next (see [Roadmap](#roadmap)).

## How a message gets answered

Each message goes down this list and stops at the first step that works:

| Step | Example | Cost |
|---|---|---|
| 1. Small talk, by rules | "hi", "thanks", "are you a bot?" | free |
| 2. The owner's own lists | "how much is a flat white?" → `Flat white: £3.30` | free |
| 3. Worked-out answers | "open now?" → hours + the business's clock + closure days | free |
| 4. Closest known question | "where can I leave my car?" → parking | a ~5 ms local model run |
| 5. "Did you mean…?" buttons | unsure between two: ask, and learn from the tap | free |
| 6. A person | off-topic, unknown items, quotes, complaints | free |

Steps 1–5 can't make things up: prices, hours and policies come word for word from what the owner
entered. When the bot isn't sure it asks, and when it can't tell it hands over. It doesn't guess.

### Matching without a chat model

- **Clean-up.** Lowercase, contractions and chat shorthand spelled out ("r u open 2moro"), typos fixed
  against words the business uses ("delivry", "adress").
- **Things on the owner's lists.** Menu items, skills, delivery areas and days are found in the message,
  including near-miss spellings ("capuccino"), but a real word is never "corrected" into an item: "reach"
  is not React.
- **Two scores per question.** *Meaning*, from a small sentence-embedding model
  ([all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), ~23 MB, runs on the CPU, no API),
  and *shared words*, weighted so rare words count more. Words the business never uses lower the
  confidence, so "what's the capital of France?" goes to a person rather than to the nearest question.
- **Decisions.** Answer when confident or far ahead of every other question; ask "Did you mean" when it's
  close; hand over below that. Each tap on a "Did you mean" button teaches the bot that wording.
- **Follow-ups.** "and Sunday?" or "what about Highbury?" carry on the last topic.

## The question bank

[`src/bank`](src/bank) holds the questions people ask businesses, in plain English:

- **Core:** about 30 questions every business gets: hours, location, prices, payment, refunds, delivery,
  accessibility, jobs, complaints and more.
- **Modules** per business type: restaurant/café, salon, clinic, hotel, education, retail, and freelancer.
  A module adds its own questions (menu, allergies, check-in times, insurance, portfolio), drops core
  questions that don't fit, and adds trade-specific wordings to core ones.

Each question has several wordings, keywords, and how it's answered: the owner's text, worked out from
their data (hours, price list, delivery areas), or always a person (quotes, complaints, medical advice).

## How well it works

`npm run eval` runs 112 questions worded differently from the bank against two demo businesses: a café,
and a portfolio assistant for a developer. Some were added after tuning, to check the fixes generalise.

| | Result |
|---|---|
| Correct | 101 (90%) |
| Asked "Did you mean" | 7 |
| Handed to a person | 4 |
| **Wrong answers** | **0** |

The full report, with scores for every miss, is in [`evals/reports/latest.md`](evals/reports/latest.md).

## Try it

```bash
npm install
npm run ask                      # chat with the demo café in the terminal
npm run ask -- abenezer          # or with the developer's portfolio assistant
npm run eval                     # the scorecard above
npm test                         # 70 tests, word-overlap stand-in for the model
npm run dev                      # API on http://localhost:3000/api
```

The first run downloads the embedding model into `.models/`.

### API

| | |
|---|---|
| `POST /api/businesses/:id/conversations` | start a chat: greeting and suggestion buttons |
| `POST /api/businesses/:id/conversations/:cid/messages` `{ text }` | send a message (`?debug=1` adds scores) |
| `POST /api/businesses/:id/conversations/:cid/choices` `{ questionId }` | tap a button |
| `GET /api/businesses/:id/unanswered` | what the bot couldn't answer, for the owner |

Replies look like `{ type: 'answer' | 'clarify' | 'handoff', text, questionId?, options?, handoff? }`.

## Roadmap

1. ✅ **Matcher**, question bank, chat API, evals.
2. **Telegram takeover.** Each chat streams live into a Telegram group, one topic per visitor, labelled
   🤖 AI, 👤 visitor and 🧑‍💻 you. Buttons: *Take over*, *Hand back*, *Copilot* (the bot drafts, you tap
   send). Replying in a topic takes over. Plus a chat widget for any website, and storage.
3. **Reading the owner's website.** Sitemap, pages, PDFs and a public Telegram channel. A drafted Q&A with
   a quote and the source page for every answer (checked in code), and only the gaps asked to the owner.
4. **The AI step** for what matching can't answer, using only the relevant parts of the owner's content,
   citing them, and handing over when it can't. Plus the weekly "questions your bot couldn't answer" list
   in Telegram.

## Layout

```
src/bank/        question bank: core + business-type modules
src/business/    business profile types, two demo businesses
src/matcher/     clean-up, entities, hours, knowledge index, scoring, answers
src/chat/        Nest controller and service (chats in memory for now)
evals/           eval cases and reports
scripts/         ask (terminal chat) and eval
```

Built with NestJS 12, TypeScript and Vitest.
