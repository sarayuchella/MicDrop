import { NextResponse } from "next/server";
import { AIError, generateJSON } from "@/lib/gemini";
import {
  COACH_SCHEMA,
  COACH_SYSTEM,
  MODES,
  TRANSCRIBE_SCHEMA,
  TRANSCRIBE_SYSTEM,
  type Mode,
} from "@/lib/prompts";
import type { Feedback, Metrics } from "@/lib/types";

export const runtime = "nodejs";
// Free-tier coaching can take over a minute; Vercel's Hobby plan (Fluid compute) allows up to 300s.
export const maxDuration = 120;

type Body = {
  audio: string; // base64 WAV (16 kHz mono)
  article: { title: string; author: string; publication: string; text: string };
  mode: Mode;
  wordBank?: string[];
  audioStats: { durationSec: number; speakingSec: number; longPauses: number; longestPause: number };
  previous?: { transcript: string; metrics: Metrics; focusNext: string; scores: Feedback["scores"] };
};

const countWords = (s: string) =>
  s.replace(/…/g, " ").split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;

/** um/uh-type sounds are never real words, so count them exactly instead of trusting the model. */
function countHardFillers(t: string) {
  const counts: Record<string, number> = {};
  for (const m of t.toLowerCase().matchAll(/\b(u+m+|u+h+|e+r+m*|a+h+|hm+|mm+)\b/g)) {
    const w = m[1].startsWith("um") ? "um" : m[1].startsWith("uh") ? "uh" : m[1].startsWith("er") ? "er" : m[1];
    counts[w] = (counts[w] || 0) + 1;
  }
  return counts;
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (!body?.audio || !body?.article?.text) {
    return NextResponse.json({ error: "Missing audio or article" }, { status: 400 });
  }
  const mode: Mode = body.mode in MODES ? body.mode : "summary";

  try {
    // 1) Fast verbatim transcription that keeps the ums.
    const heard = await generateJSON<{ transcript: string }>({
      system: TRANSCRIBE_SYSTEM,
      parts: [
        { inlineData: { mimeType: "audio/wav", data: body.audio } },
        { text: "Transcribe this verbatim, keeping every filler and disfluency." },
      ],
      schema: TRANSCRIBE_SCHEMA,
      temperature: 0,
      tier: "fast",
      thinking: "minimal",
    });

    const transcript = (heard.transcript || "").trim();
    const words = countWords(transcript);
    if (words < 12) {
      return NextResponse.json(
        { error: "I could barely hear anything. Check your microphone and speak a little closer, then try again." },
        { status: 422 }
      );
    }

    const s = body.audioStats;
    const minutes = Math.max(s.durationSec, 1) / 60;
    const wpm = Math.round(words / minutes);

    // 2) Coaching, grounded in the article. The coach also counts context-dependent fillers.
    const m = MODES[mode];
    const prev = body.previous
      ? `\n\nPREVIOUS ATTEMPT (same article, same mode)\nTranscript: ${body.previous.transcript}\nMetrics: ${JSON.stringify(
          body.previous.metrics
        )}\nScores: ${JSON.stringify(body.previous.scores)}\nThe focus you gave them for this retry: "${body.previous.focusNext}"\nJudge whether they applied that focus.`
      : "\n\nThis is their first attempt. Return empty arrays for progress.";

    const feedback = await generateJSON<Feedback>({
      system: COACH_SYSTEM,
      parts: [
        {
          text: `ARTICLE: "${body.article.title}" by ${body.article.author || "unknown"} (${body.article.publication})
---
${body.article.text.slice(0, 16000)}
---

SPEAKING MODE: ${m.label}
Task they were given: ${m.ask}
A good shape for this mode: ${m.shape}
Word bank they were offered: ${(body.wordBank || []).join(", ") || "none"}

MEASURED DELIVERY
- Length: ${Math.round(s.durationSec)}s (speaking span ${Math.round(s.speakingSec)}s), ${words} words, ${wpm} wpm
- Silent pauses over 1.2s: ${s.longPauses} (longest ${Math.round(s.longestPause * 10) / 10}s)

VERBATIM TRANSCRIPT
${transcript}${prev}`,
        },
      ],
      schema: COACH_SCHEMA,
      temperature: 0.5,
      tier: "smart",
      thinking: "low",
    });

    // 3) Filler metrics: model's context judgement, with um/uh counted exactly.
    const merged: Record<string, number> = {};
    for (const f of feedback.fillers || []) {
      const w = f.word.toLowerCase().trim();
      if (w && f.count > 0) merged[w] = (merged[w] || 0) + f.count;
    }
    for (const [w, n] of Object.entries(countHardFillers(transcript))) merged[w] = n;
    const fillers = Object.entries(merged)
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count);
    const fillerCount = fillers.reduce((n, f) => n + f.count, 0);

    const metrics: Metrics = {
      durationSec: Math.round(s.durationSec),
      speakingSec: Math.round(s.speakingSec),
      words,
      wpm,
      fillers,
      fillerCount,
      fillersPerMin: Math.round((fillerCount / minutes) * 10) / 10,
      longPauses: s.longPauses,
      longestPause: Math.round(s.longestPause * 10) / 10,
    };

    return NextResponse.json({ transcript, metrics, feedback });
  } catch (e) {
    const err = e as AIError;
    return NextResponse.json({ error: err.message || "Something went wrong" }, { status: err.status || 500 });
  }
}
