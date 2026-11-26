import { NextResponse } from "next/server";
import { findCandidates, getArticle, type Candidate } from "@/lib/substack";
import { generateJSON, hasKey } from "@/lib/gemini";
import { PICKER_SCHEMA, PICKER_SYSTEM } from "@/lib/prompts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { topic, exclude } = (await req.json().catch(() => ({}))) as {
    topic?: string;
    exclude?: number[];
  };
  const t = (topic || "").trim().slice(0, 120);
  if (!t) return NextResponse.json({ error: "Tell me a topic first." }, { status: 400 });

  const candidates = await findCandidates(t, Array.isArray(exclude) ? exclude : []).catch(() => []);
  if (!candidates.length) {
    return NextResponse.json(
      { error: `Couldn't find a free ~5-minute Substack read on "${t}". Try a broader or different phrasing.` },
      { status: 404 }
    );
  }

  // Let the AI pick the most interesting, arguable piece; fall back to the ranked order.
  let order: Candidate[] = candidates;
  let why = "";
  if (hasKey() && candidates.length > 1) {
    try {
      const list = candidates
        .map(
          (c) =>
            `id=${c.id} | "${c.title}"${c.subtitle ? ` — ${c.subtitle}` : ""} | ${c.publication} | ${c.wordcount} words | ${c.reactions} likes\n   opens: ${c.preview}`
        )
        .join("\n");
      const pick = await generateJSON<{ id: number; why: string }>({
        system: PICKER_SYSTEM,
        parts: [{ text: `Reader's topic today: "${t}"\n\nCandidates:\n${list}` }],
        schema: PICKER_SCHEMA,
        temperature: 0.7,
        tier: "fast",
        thinking: "low",
      });
      const chosen = candidates.find((c) => c.id === pick.id);
      if (chosen) {
        order = [chosen, ...candidates.filter((c) => c.id !== chosen.id)];
        why = pick.why;
      }
    } catch {
      /* ranking fallback */
    }
  }

  for (const c of order.slice(0, 5)) {
    const article = await getArticle(c.id).catch(() => null);
    if (article) {
      return NextResponse.json({ article: { ...article, why: c.id === order[0].id ? why : "" } });
    }
  }
  return NextResponse.json({ error: "Found posts but couldn't load their text. Try another topic." }, { status: 502 });
}
