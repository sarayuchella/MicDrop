# 🎙️ micdrop

**Read something sharp. Say something sharper.**

micdrop is a daily speaking gym. Give it a topic and it finds a free Substack essay you can read in about 5 minutes. You read it, then speak your take for 60 seconds. An AI coach listens and responds like a good communication teacher. It points out your fillers and hedges, checks whether you actually understood the author, rewrites your weakest sentences, and gives you **one** thing to fix. Then you go again and see whether you improved.

---

## Why I built it

I wanted to get better at two things at once:

1. **Articulation.** I wanted to explain an idea clearly and confidently, without "um", "like" and "so basically".
2. **Staying in touch with the world.** I wanted to read thoughtful writing on topics outside my usual feed.

Apps that score your speaking only grade *how* you talk. Reading apps never ask you to *say* anything. In real life, though, you need to read something, understand it, and explain it well under time pressure. That's what interviews, meetings and dinner-table debates ask of you. micdrop trains that whole loop.

## How it works

```
 Topic ─► Substack search ─► AI picks the most arguable, ~5-min free essay
                                        │
                  Read (no timer, nudges at 5/10/15 min) + word bank
                                        │
                         Speak 60s (pick a mode: summarise / argue
                         against / explain to a 12-year-old / connect)
                                        │
           ┌────────────────────────────┴───────────────────────────┐
   In the browser: 16 kHz WAV + pause detection    Gemini: verbatim transcript
   (speaking span, long silences)                  that KEEPS um/uh/like
           └────────────────────────────┬───────────────────────────┘
                                        │
                Coach (Gemini, checks your take against the article text)
                                        │
   Scores · fillers/min · pace · what you understood or missed · 3 rewrites
   · habits · word upgrades · structure · model answer · ONE focus
                                        │
                         Retry ─► before/after comparison
```

## What makes it different

- **Fillers aren't erased.** Most speech-to-text quietly deletes "um" and "uh", so typical apps never see your worst habit. micdrop asks for a verbatim transcript (fillers, false starts, repeated words, pauses) and judges by context whether a word like "like" is a filler. "I like it" is not one; "it was, like, huge" is.
- **Feedback is checked against the article.** The coach has the full article text, so it can tell you that you missed the author's central argument, or that you got something wrong, rather than only judging how fluent you sounded.
- **A teacher, not a linter.** The feedback is ranked and limited on purpose: 3 rewrites, each naming a principle (*Lead with the claim*, *Commit to your take*, *Cut the throat-clearing*), the 1–3 habits that hurt most, and **one** focus for the next take. It never comments on accent.
- **A retry loop.** You re-record the same take straight away with that focus. The coach compares it with your previous attempt ("fillers 8.0 → 3.1/min, you led with the claim this time"), because practising again right after feedback is how speaking actually improves.
- **The model answer uses your own idea.** It shows how a skilled speaker would say *your* take in 60 seconds, and you can play it aloud.
- **Speaking modes** build range: summarise and react, argue against the author, explain it to a 12-year-old, or connect it to your own world.
- **Nudges, not a stopwatch.** There's no ticking timer while you read. Mic, the mascot, pops up Duolingo-style at 5, 10 and 15 minutes ("5 minutes done! Got a take forming?"), with an optional browser notification if you've switched tabs. Add `?demo` to the URL to see the nudges after 5, 10 and 15 seconds.
- **Progress tracking:** fillers per minute, pace and scores across sessions. It's stored only in your browser, with no account.

## Run it locally

You need Node 18+ and a **free** Gemini API key (no credit card): https://aistudio.google.com/apikey

```bash
git clone https://github.com/sarayuchella/MicDrop.git
cd MicDrop
npm install
cp .env.example .env.local     # then paste your key into GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000 in Chrome or Edge and allow the microphone.

## Tech

- **Next.js 15 (App Router) + TypeScript.** No UI framework; hand-written CSS in a pink, Stimuler-style theme.
- **Substack's public JSON endpoints**, called server-side, to search posts by topic. Results are filtered to free posts of ~650–1,700 words and the article text is cleaned with `sanitize-html`.
- **Gemini (free tier)** through its REST API with JSON-schema output, split across two tiers:
  - a *fast* model (Flash-Lite, minimal thinking) for verbatim transcription (about 3 seconds for a 60-second take), choosing the article, and the word bank;
  - a *smart* model (Gemini 3 Flash) for the coaching, which also counts fillers by context. um/uh are counted exactly in code.

  Busy (503) or retired (404) models are skipped automatically and the next one is tried.
- **Web Audio API** in the browser. It records the take, resamples it to 16 kHz mono WAV, and runs energy-based voice detection to measure the speaking span and silent pauses.
- **Web Speech API** reads the model answer aloud.

All prompts live in [`lib/prompts.ts`](lib/prompts.ts), and the coach's rules are worth a read.

## Project structure

```
app/
  page.tsx                 the whole flow: topic → read → speak → feedback
  components/FeedbackView  the coach's report + before/after deltas
  components/ProgressView  charts + session history
  api/find                 Substack search → AI pick → full article
  api/prep                 word bank + a question to think about
  api/analyze              verbatim transcript → metrics → coaching
lib/
  prompts.ts               every AI instruction + output schema
  substack.ts              search, filter, fetch, sanitise
  audio.ts                 record, WAV encode, pause detection
  gemini.ts                tiny REST client with retry + model fallback
```

## Notes

- Articles belong to their authors. micdrop links to the original on Substack; please read and subscribe there.
- Substack's endpoints are public but unofficial, so they could change.
- Your audio is sent to Gemini for transcription and isn't stored by micdrop.
