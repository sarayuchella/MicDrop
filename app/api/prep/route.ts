import { NextResponse } from "next/server";
import { AIError, generateJSON } from "@/lib/gemini";
import { PREP_SCHEMA, PREP_SYSTEM } from "@/lib/prompts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { title, text } = (await req.json().catch(() => ({}))) as { title?: string; text?: string };
  if (!text) return NextResponse.json({ error: "No article text" }, { status: 400 });
  try {
    const prep = await generateJSON<{ wordBank: { phrase: string; meaning: string }[]; thinkAbout: string }>({
      system: PREP_SYSTEM,
      parts: [{ text: `ARTICLE: ${title}\n\n${text.slice(0, 14000)}` }],
      schema: PREP_SCHEMA,
      temperature: 0.5,
      tier: "fast",
      thinking: "low",
    });
    return NextResponse.json(prep);
  } catch (e) {
    const err = e as AIError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
