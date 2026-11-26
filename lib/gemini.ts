// Minimal Gemini REST client (no SDK) with JSON-schema output, one retry and a model fallback.

const API = "https://generativelanguage.googleapis.com/v1beta/models";

export type Part =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export class AIError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

// Two tiers. "smart" does the coaching (quality matters); "fast" does transcription, picking and prep.
// Each list is tried in order; busy or unavailable models are skipped.
const TIERS = {
  smart: ["gemini-3-flash-preview", "gemini-flash-latest", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-3.1-flash-lite"],
  fast: ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-2.5-flash-lite", "gemini-3-flash-preview"],
};

function models(tier: keyof typeof TIERS): string[] {
  const pinned = tier === "smart" ? process.env.GEMINI_MODEL : process.env.GEMINI_FAST_MODEL;
  const list = [pinned, ...TIERS[tier]].map((m) => (m || "").trim()).filter(Boolean);
  return Array.from(new Set(list));
}

export function hasKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function generateJSON<T>(opts: {
  system: string;
  parts: Part[];
  schema: object;
  temperature?: number;
  tier?: keyof typeof TIERS;
  /** Gemini 3 thinking level; ignored for older models. */
  thinking?: "minimal" | "low" | "medium" | "high";
}): Promise<T> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new AIError(
      "No GEMINI_API_KEY set. Get a free key at https://aistudio.google.com/apikey and put it in .env.local",
      500
    );
  }

  const bodyFor = (model: string) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: opts.parts }],
      generationConfig: {
        temperature: opts.temperature ?? 0.4,
        responseMimeType: "application/json",
        responseSchema: opts.schema,
        ...(opts.thinking && model.startsWith("gemini-3") ? { thinkingConfig: { thinkingLevel: opts.thinking } } : {}),
      },
    });

  let lastError = "Unknown error";
  let lastStatus = 500;

  // Two rounds over the model list: busy (429/503) or missing (404) models are skipped immediately,
  // and the second round starts after a short pause.
  const dead = new Set<string>();
  for (let round = 0; round < 2; round++) {
    if (round === 1) await sleep(2500);
    for (const model of models(opts.tier || "smart")) {
      if (dead.has(model)) continue;
      let res: Response;
      const t0 = Date.now();
      try {
        res = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: bodyFor(model),
        });
      } catch (e) {
        lastError = `Network error calling Gemini: ${(e as Error).message}`;
        continue;
      }
      console.log(`[gemini] ${model} -> ${res.status} in ${Date.now() - t0}ms`);

      if (res.ok) {
        const data = await res.json();
        const text: string =
          data?.candidates?.[0]?.content?.parts
            ?.filter((p: { thought?: boolean }) => !p.thought)
            .map((p: { text?: string }) => p.text || "")
            .join("") || "";
        if (!text) {
          lastError = `Empty response from ${model} (${data?.candidates?.[0]?.finishReason || "no candidates"})`;
          continue;
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          lastError = `Could not parse JSON from ${model}`;
          continue;
        }
      }

      lastStatus = res.status;
      const errText = await res.text().catch(() => "");
      lastError = `Gemini ${model} returned ${res.status}: ${errText.slice(0, 300)}`;

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        // Bad key or bad request: other models won't help.
        throw new AIError(
          res.status === 400 && /API key/i.test(errText)
            ? "Your GEMINI_API_KEY looks invalid."
            : lastError,
          res.status
        );
      }
      if (res.status === 404) dead.add(model); // model not available on this key
      // 429 / 5xx: move straight on to the next model
    }
  }

  throw new AIError(
    lastStatus === 429
      ? "Gemini's free-tier rate limit was hit. Wait a minute and try again."
      : lastError,
    lastStatus === 429 ? 429 : 502
  );
}
