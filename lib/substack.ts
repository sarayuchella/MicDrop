// Substack's public (unofficial) JSON endpoints. Server-side only (no CORS in the browser).
import sanitizeHtml from "sanitize-html";

const UA = { "User-Agent": "Mozilla/5.0 (micdrop reading coach)" };

export type Candidate = {
  id: number;
  title: string;
  subtitle: string;
  publication: string;
  author: string;
  wordcount: number;
  reactions: number;
  url: string;
  preview: string;
};

export type Article = {
  id: number;
  title: string;
  subtitle: string;
  author: string;
  publication: string;
  url: string;
  cover: string | null;
  wordcount: number;
  readMinutes: number;
  html: string;
  text: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

async function searchPage(query: string, page: number): Promise<Any[]> {
  const url = `https://substack.com/api/v1/top/search?query=${encodeURIComponent(query)}&page=${page}`;
  const res = await fetch(url, { headers: UA, cache: "no-store" });
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  return Array.isArray(data?.items) ? data.items : [];
}

function toCandidate(item: Any): Candidate | null {
  const p = item?.post;
  if (item?.type !== "post" || !p?.id || !p?.title) return null;
  if (p.audience !== "everyone") return null; // free posts only
  if (p.type && p.type !== "newsletter") return null; // skip podcasts, threads, video
  if (p.language && !String(p.language).startsWith("en")) return null;
  return {
    id: p.id,
    title: p.title,
    subtitle: p.subtitle || "",
    publication: item?.publication?.name || "",
    author: p.publishedBylines?.[0]?.name || item?.publication?.author_name || "",
    wordcount: Number(p.wordcount) || 0,
    reactions: Number(p.reaction_count) || 0,
    url: p.canonical_url,
    preview: String(p.truncated_body_text || p.description || "").slice(0, 280),
  };
}

/** Free posts on the topic that take roughly 3–7 minutes to read, best first. */
export async function findCandidates(topic: string, exclude: number[] = []): Promise<Candidate[]> {
  const pages = await Promise.all([searchPage(topic, 0), searchPage(topic, 1), searchPage(topic, 2)]);
  const seen = new Set<number>(exclude);
  const all: Candidate[] = [];
  for (const item of pages.flat()) {
    const c = toCandidate(item);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    all.push(c);
  }

  const target = 1150; // ~5 minutes at ~230 words/minute
  const score = (c: Candidate) => -Math.abs(c.wordcount - target) / 400 + Math.log10(1 + c.reactions);

  const pick = (min: number, max: number) =>
    all.filter((c) => c.wordcount >= min && c.wordcount <= max).sort((a, b) => score(b) - score(a));

  let list = pick(650, 1700);
  if (list.length < 3) list = pick(450, 2600);
  return list.slice(0, 12);
}

const DROP_CLASSES = [
  "subscription-widget",
  "subscribe-widget",
  "button-wrapper",
  "share-dialog",
  "footnote-anchor",
  "image-link-expand",
  "embedded-post",
  "poll-embed",
  "digest-post-embed",
  "tweet",
  "youtube",
  "instagram",
];

function clean(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote",
      "em", "strong", "b", "i", "a", "br", "hr", "figure", "figcaption", "img", "sup",
    ],
    allowedAttributes: { a: ["href"], img: ["src", "alt"] },
    allowedSchemes: ["https"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
      h1: "h3",
      h2: "h3",
    },
    exclusiveFilter: (frame) => {
      const cls = String(frame.attribs?.class || "");
      if (DROP_CLASSES.some((d) => cls.includes(d))) return true;
      if (frame.tag === "img" && !/^https:\/\/substack(cdn)?/.test(frame.attribs?.src || "")) return true;
      if ((frame.tag === "p" || frame.tag === "a") && !frame.text.trim() && frame.tag !== "a") return true;
      return false;
    },
  });
}

function toText(html: string): string {
  return html
    .replace(/<\/(p|h\d|li|blockquote|figcaption)>/g, "\n\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#\d+;/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function getArticle(id: number): Promise<Article | null> {
  const res = await fetch(`https://substack.com/api/v1/posts/by-id/${id}`, { headers: UA, cache: "no-store" });
  if (!res.ok) return null;
  const data: Any = await res.json().catch(() => null);
  const p = data?.post;
  if (!p?.body_html || p.audience !== "everyone") return null;

  const html = clean(p.body_html);
  const text = toText(html);
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words < 250) return null;

  return {
    id: p.id,
    title: p.title,
    subtitle: p.subtitle || "",
    author: p.publishedBylines?.[0]?.name || data?.publication?.author_name || "",
    publication: data?.publication?.name || "",
    url: p.canonical_url,
    cover: typeof p.cover_image === "string" && p.cover_image.startsWith("https://") ? p.cover_image : null,
    wordcount: words,
    readMinutes: Math.max(1, Math.round(words / 230)),
    html,
    text,
  };
}
