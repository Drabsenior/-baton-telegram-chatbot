# Baton (Telegram chatbot)

A chatbot for your website that answers on autopilot and passes the chat to you in Telegram when a person is needed. You take over, then hand it back, like a relay baton.

Most questions a business gets are the same thirty, worded a hundred ways. Baton answers those from the
owner's own information, without paying a chat model to do it. A chat model is only for what's left, and a
person takes over whenever it matters.

> **Status: stage 2 of 4.** The matcher, question bank, chat API, chat widget and Telegram takeover are
> built and tested. Reading the owner's website and the AI step are next (see [Roadmap](#roadmap)).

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

## Telegram takeover

Website chats arrive in the owner's Telegram chat with the bot, and read like a conversation between two
people: 🟢 the client and 🔵 the assistant. Every message is a small card (who it's from, then their words
in a quote box), with a blank line between its parts.

```
🟢 Client 3 · new chat

┃ do you know flutter?

🔵 Assistant

┃ Yes, Abenezer works with Flutter (TaxiPay driver app, Gym Capo).

🟢 Client 3

┃ how much would an app cost?

🔵 Assistant

┃ I'm not sure I can answer that, so I've asked Abenezer to reply here.

🔔 Needs you · Client 3

┃ The assistant didn't understand the question.

Just type here to answer them.
                                     Depends on the scope. What's the app? 👌
🎯 Abenezer is chatting with Client 3
─────────────────────────────────────────────────────────────────────────────
[ 🎯 Take over ]  [ 🔵 Hand back ]               ← always there, above the typing field
```

A tapped button shows as *👆 Tapped a button* under the client's card, and the buttons the client was
offered show under the assistant's. Long messages fold, with a tap to expand.

- **To reply, just type**, or tap **🎯 Take over** in the bar above the typing field to pause the
  assistant first.
  The client sees *"Abenezer joined the chat 👋"*, then your messages, and the assistant stays quiet for
  them. A 👌 on your message means it was delivered.
- **Several clients at once:** swipe-reply to a client's message to answer them. A plain message goes
  to the one client active in the last few minutes, or the one you're already chatting with; if that's
  unclear, the bot asks *"Who is this for?"* with a button per client. The bar's buttons work the same
  way: swipe a client's message first to pick them, or the bot asks which one.
- **🔵 Hand back**, or `/ai`, lets the assistant answer again. It first answers any questions the client
  asked that you didn't get to (shown as *↩️ Answering: "…"*); their thanks and goodbyes were for you, so it
  leaves those be.
- **Goodbyes are said once.** "Thanks" gets *"Anything else?"*; the next thanks or goodbye gets a goodbye; after
  that the assistant lets more thanks, goodbyes and waves be, until the client asks something new.
- **Notifications:** a new client, *"needs you"* and *"heads up"* (they got your answer, but it's one you
  wanted to hear about, like a résumé request) ping; the rest of a chat the assistant handles
  arrives quietly. While you're chatting with someone, their messages ping too.
- Messages are throttled to Telegram's limits, so a busy day can't get the bot blocked.

### Teaching the assistant your answers

When a chat you answered is over (you tap **🔵 Hand back**, or it has been quiet for 10 minutes), the bot
asks about each answer you gave:

```
📚 Teach the assistant? · Client 3

🟢 They asked
┃ where are yo ulocated at

🎯 You answered
┃ Addis Ababa, Ethiopia. I work remotely, on European and US East Coast hours.

[✅ Save] [✖ Skip]
[✏️ Question] [✏️ Answer]
```

- **Nothing is saved unless you tap Save.** ✏️ lets you tidy the question or answer first (or swipe-reply to
  the card with a new answer). Follow-up messages you sent join the answer; "thanks" and "ok" are left out.
- **No retraining.** A saved answer is given back word for word when a client asks the same thing. If the
  assistant already recognised the question (rates, say) but always sent it to you, it now answers it itself.
- **Undo any time:** ↩️ Undo on the card, or `/learned` to see everything it has learned, each with 🗑 Forget.
- Saved answers live in `data/lessons/<business>.json` (gitignored: they include what clients asked) and
  survive restarts. Set `BATON_DATA_DIR` to keep them elsewhere.

### Setting it up

1. In Telegram, message **@BotFather**, send `/newbot`, and put the token in `.env` as `TELEGRAM_BOT_TOKEN`
   (copy `.env.example` first).
2. Open your new bot, press **Start**, and send `/id`. It replies with your chat id.
3. Add `BATON_TELEGRAM_LINKS=your-business-id=<that id>` to `.env` and restart. The terminal says
   `… → your chat with the bot: ready.`

A group works too, so a team can share the inbox: add the bot as an admin (so it sees replies) and send
`/id` there. Baton uses long polling, so this works on a laptop with no public URL.

## The chat widget

```html
<script src="https://your-baton-host/widget.js" data-business="your-business-id" defer></script>
```

One script tag, no build step. It lives in a shadow root (your site's CSS can't break it, and it can't break
yours), renders messages as text only, takes the full screen on phones, and gets replies live over
Server-Sent Events, falling back to polling if a proxy blocks the stream. Optional: `data-title`, `data-color`.
`npm run dev` serves a demo page with it at http://localhost:3000.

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
npm test                         # 122 tests, with a word-overlap stand-in for the model and a fake Telegram
npm run dev                      # demo page on http://localhost:3000, API under /api
```

The first run downloads the embedding model into `.models/`.

### API

| | |
|---|---|
| `POST /api/businesses/:id/conversations` | start a chat: greeting and suggestion buttons |
| `POST /api/businesses/:id/conversations/:cid/messages` `{ text }` | send a message: the reply, or `waiting` while a person handles the chat (`?debug=1` adds scores) |
| `POST /api/businesses/:id/conversations/:cid/choices` `{ questionId }` | tap a button |
| `GET /api/businesses/:id/conversations/:cid/stream` | everything the visitor sees, live (SSE, resumes from `Last-Event-ID`) |
| `GET /api/businesses/:id/conversations/:cid/events?after=n` | the same, for clients that poll |
| `GET /api/businesses/:id/unanswered` | what the bot couldn't answer, for the owner |

Replies look like `{ type: 'answer' | 'clarify' | 'handoff', text, questionId?, options?, handoff? }`.

## Roadmap

1. ✅ **Matcher**, question bank, chat API, evals.
2. ✅ **Telegram takeover** (chats arrive as a conversation; type to take over) and the **chat widget**.
   Still to do in this stage: storage (chats are in memory, so a restart ends them), an "I'm offline, leave
   your email" fallback when nobody answers, and webhook mode for production.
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
src/chat/        chats, modes (AI / person), visitor events, live stream
src/learn/       answers you teach the assistant from Telegram, saved per business
src/telegram/    Bot API client, throttle, relay (website chats <-> your Telegram chat), teaching cards, long polling
src/web/         serves the widget and the demo page
public/          widget.js and the demo page
evals/           eval cases and reports
scripts/         ask (terminal chat) and eval
```

Built with NestJS 12, TypeScript and Vitest.
