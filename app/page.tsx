"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MODES, type Mode } from "@/lib/prompts";
import { processRecording, startRecorder, type Recorder } from "@/lib/audio";
import { loadSessions, saveSession } from "@/lib/history";
import type { ArticleLite, Attempt } from "@/lib/types";
import FeedbackView, { overall } from "./components/FeedbackView";
import ProgressView from "./components/ProgressView";
import Mascot from "./components/Mascot";
import Toasts, { type Toast } from "./components/Toasts";

type Stage = "pick" | "finding" | "read" | "speak" | "countdown" | "recording" | "analyzing" | "feedback";
type Prep = { wordBank: { phrase: string; meaning: string }[]; thinkAbout: string };

const TAKE_SECONDS = 60;
const MIN_TAKE = 10;

// Duolingo-style nudges while reading (no visible timer).
const REMINDERS = [
  { min: 5, title: "5 minutes done! 🎉", body: "Nice focus. Got a take forming? I'm all ears.", mood: "talk" as const },
  { min: 10, title: "10 minutes in 📚", body: "Deep reader! Your take doesn't have to be perfect. Want to try now?", mood: "happy" as const },
  { min: 15, title: "Psst… still there? 👀", body: "A rough take today beats a perfect one never. Hit record when you're ready.", mood: "think" as const },
];

const SUGGESTIONS = [
  "AI and jobs",
  "behavioural economics",
  "the chip wars",
  "Indian startups",
  "stoicism",
  "future of cities",
  "longevity science",
  "attention & social media",
  "space economy",
  "climate tech",
];

const ANALYZE_STEPS = [
  "Listening back to your take…",
  "Counting the ums (honestly)…",
  "Checking it against the article…",
  "Rewriting your best sentences…",
  "Writing your coach's notes…",
];

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;

export default function Home() {
  const [view, setView] = useState<"practice" | "progress">("practice");
  const [stage, setStage] = useState<Stage>("pick");
  const [topic, setTopic] = useState("");
  const [article, setArticle] = useState<ArticleLite | null>(null);
  const [seen, setSeen] = useState<number[]>([]);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [mode, setMode] = useState<Mode>("summary");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [audioUrls, setAudioUrls] = useState<string[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [reviewing, setReviewing] = useState(false); // viewing a past report (no article text to retry with)
  const [notifyState, setNotifyState] = useState<"unsupported" | "default" | "granted" | "denied">("unsupported");

  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const recRef = useRef<Recorder | null>(null);
  const startRef = useRef(0);
  const readStartRef = useRef(0);
  const firedRef = useRef<Set<number>>(new Set());
  const stoppingRef = useRef(false);
  const toastId = useRef(0);

  // ---------- toasts ----------
  const pushToast = useCallback((t: Omit<Toast, "id">, ttl = 0, replace = false) => {
    const id = ++toastId.current;
    setToasts((list) => (replace ? [{ ...t, id }] : [...list.slice(-2), { ...t, id }]));
    if (ttl) setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), ttl);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifyState(Notification.permission as "default" | "granted" | "denied");
    }
  }, []);

  const goSpeak = useCallback(() => {
    setToasts([]);
    setStage("speak");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // ---------- find an article ----------
  const find = useCallback(async (t: string, exclude: number[] = []) => {
    const q = t.trim();
    if (!q) return;
    setTopic(q);
    setError("");
    setStage("finding");
    setPrep(null);
    setToasts([]);
    try {
      const res = await fetch("/api/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: q, exclude }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't find an article.");
      const a: ArticleLite = data.article;
      setReviewing(false);
      setArticle(a);
      setSeen((s) => [...s, a.id]);
      setAttempts([]);
      setAudioUrls([]);
      setSessionId(`${Date.now()}`);
      readStartRef.current = Date.now();
      firedRef.current = new Set();
      setStage("read");
      window.scrollTo({ top: 0 });
      fetch("/api/prep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: a.title, text: a.text }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => setPrep(p && Array.isArray(p.wordBank) ? p : { wordBank: [], thinkAbout: "" }))
        .catch(() => setPrep({ wordBank: [], thinkAbout: "" }));
    } catch (e) {
      setError((e as Error).message);
      setStage("pick");
    }
  }, []);

  // ---------- reading reminders ----------
  useEffect(() => {
    if (stage !== "read") return;
    // ?demo in the URL turns minutes into 5-second steps, handy for showing the reminders off.
    const unit = new URLSearchParams(window.location.search).has("demo") ? 1000 : 60000;
    const timers = REMINDERS.map((r) => {
      if (firedRef.current.has(r.min)) return 0;
      const wait = Math.max(0, r.min * unit - (Date.now() - readStartRef.current));
      return window.setTimeout(() => {
        firedRef.current.add(r.min);
        pushToast({
          title: r.title,
          body: r.body,
          mood: r.mood,
          actions: [
            { label: "Let's talk", primary: true, onClick: goSpeak },
            { label: "Keep reading", onClick: () => {} },
          ],
        }, 0, true);
        if (document.hidden && "Notification" in window && Notification.permission === "granted") {
          const n = new Notification(`micdrop · ${r.title}`, { body: r.body });
          n.onclick = () => {
            window.focus();
            goSpeak();
          };
        }
      }, wait);
    });
    return () => timers.forEach((t) => t && clearTimeout(t));
  }, [stage, pushToast, goSpeak]);

  const askNotify = async () => {
    if (!("Notification" in window)) return;
    const p = await Notification.requestPermission();
    setNotifyState(p as "default" | "granted" | "denied");
    if (p === "granted") pushToast({ title: "Got it! 🔔", body: "I'll nudge you even if you switch tabs.", mood: "happy" }, 3500);
  };

  // ---------- record a take ----------
  const beginTake = () => {
    setError("");
    setToasts([]);
    setCount(3);
    setStage("countdown");
  };

  useEffect(() => {
    if (stage !== "countdown") return;
    if (count === 0) {
      (async () => {
        try {
          recRef.current = await startRecorder();
          stoppingRef.current = false;
          startRef.current = Date.now();
          setElapsed(0);
          setStage("recording");
        } catch {
          setError("Microphone access was blocked. Allow the mic for this site in your browser, then try again.");
          setStage("speak");
        }
      })();
      return;
    }
    const id = setTimeout(() => setCount((c) => c - 1), 800);
    return () => clearTimeout(id);
  }, [stage, count]);

  const finishTake = useCallback(async () => {
    const rec = recRef.current;
    if (!rec || stoppingRef.current || !article) return;
    stoppingRef.current = true;
    setStage("analyzing");
    setStepIdx(0);
    try {
      const blob = await rec.stop();
      recRef.current = null;
      const url = URL.createObjectURL(blob);
      const p = await processRecording(blob);
      const prev = attempts[attempts.length - 1];
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audio: p.wavBase64,
          article: { title: article.title, author: article.author, publication: article.publication, text: article.text },
          mode,
          wordBank: prep?.wordBank.map((w) => w.phrase) || [],
          audioStats: {
            durationSec: p.durationSec,
            speakingSec: p.speakingSec,
            longPauses: p.longPauses,
            longestPause: p.longestPause,
          },
          previous: prev
            ? {
                transcript: prev.transcript,
                metrics: prev.metrics,
                focusNext: prev.feedback.focusNext,
                scores: prev.feedback.scores,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed.");
      const attempt: Attempt = { ...data, at: new Date().toISOString() };
      const next = [...attempts, attempt];
      setAttempts(next);
      setAudioUrls((u) => [...u, url]);
      saveSession({
        id: sessionId,
        date: new Date().toISOString(),
        topic,
        mode: MODES[mode].label,
        article: {
          id: article.id,
          title: article.title,
          url: article.url,
          publication: article.publication,
          author: article.author,
        },
        attempts: next,
      });
      setStage("feedback");
      window.scrollTo({ top: 0 });
      celebrate(attempt, prev);
    } catch (e) {
      setError((e as Error).message);
      setStage("speak");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article, attempts, mode, prep, sessionId, topic]);

  const celebrate = (a: Attempt, prev?: Attempt) => {
    if (!prev) {
      pushToast(
        { title: "Take 1 is in the bag! 🎤", body: "Read your notes, then go again and try to beat it.", mood: "happy" },
        6000
      );
      return;
    }
    const f0 = prev.metrics.fillersPerMin;
    const f1 = a.metrics.fillersPerMin;
    const s0 = overall(prev);
    const s1 = overall(a);
    if (f1 < f0 - 0.4) {
      pushToast({ title: "Fewer fillers! 🎯", body: `You went from ${f0} to ${f1} fillers a minute. That's the stuff.`, mood: "happy" }, 7000);
    } else if (s1 > s0) {
      pushToast({ title: "Level up! 📈", body: `Your overall score went from ${s0} to ${s1}.`, mood: "happy" }, 7000);
    } else {
      pushToast({ title: "Not every take climbs 🙂", body: "Check your one focus, breathe, and try once more.", mood: "think" }, 7000);
    }
  };

  useEffect(() => {
    if (stage !== "recording") return;
    const id = setInterval(() => {
      const s = (Date.now() - startRef.current) / 1000;
      setElapsed(s);
      setLevel(recRef.current?.level() ?? 0);
      if (s >= TAKE_SECONDS) finishTake();
    }, 100);
    return () => clearInterval(id);
  }, [stage, finishTake]);

  useEffect(() => {
    if (stage !== "analyzing") return;
    const id = setInterval(() => setStepIdx((i) => Math.min(i + 1, ANALYZE_STEPS.length - 1)), 3500);
    return () => clearInterval(id);
  }, [stage]);

  useEffect(() => () => recRef.current?.cancel(), []);

  const cancelTake = () => {
    recRef.current?.cancel();
    recRef.current = null;
    setStage("speak");
  };

  const reset = () => {
    recRef.current?.cancel();
    setReviewing(false);
    setArticle(null);
    setAttempts([]);
    setAudioUrls([]);
    setPrep(null);
    setError("");
    setToasts([]);
    setStage("pick");
    setView("practice");
  };

  const last = attempts[attempts.length - 1];
  const prevAttempt = attempts.length > 1 ? attempts[attempts.length - 2] : undefined;

  // ---------- render ----------
  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={reset} aria-label="micdrop home">
          <Mascot size={34} /> micdrop
        </button>
        <nav className="tabs">
          <button className={view === "practice" ? "on" : ""} onClick={() => setView("practice")}>
            Practice
          </button>
          <button className={view === "progress" ? "on" : ""} onClick={() => setView("progress")}>
            Progress
          </button>
        </nav>
      </header>

      {view === "progress" ? (
        <ProgressView
          sessions={loadSessions()}
          onOpen={(s) => {
            setArticle({
              id: s.article.id,
              title: s.article.title,
              subtitle: "",
              author: s.article.author,
              publication: s.article.publication,
              url: s.article.url,
              cover: null,
              wordcount: 0,
              readMinutes: 0,
              html: "",
              text: "",
            });
            setAttempts(s.attempts);
            setAudioUrls([]);
            setReviewing(true);
            setStage("feedback");
            setView("practice");
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
        <main>
          {error && stage !== "pick" && <div className="alert">{error}</div>}

          {(stage === "pick" || stage === "finding") && (
            <section className="hero">
              <div className="heroPanel">
                <div className="heroPink">
                  <div className="bubble">{stage === "finding" ? "Hunting for a great read…" : "What should we read today?"}</div>
                  <Mascot size={150} mood={stage === "finding" ? "think" : "happy"} />
                </div>
                <div className="heroText">
                  <p className="eyebrow">Read 5 min · Speak 1 min · Get coached</p>
                  <h1>
                    Read something sharp. <em>Say something sharper.</em>
                  </h1>
                  <form
                    className="topicForm"
                    onSubmit={(e) => {
                      e.preventDefault();
                      find(topic);
                    }}
                  >
                    <input
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Type a topic you're curious about"
                      disabled={stage === "finding"}
                      autoFocus
                    />
                    <button className="btn" disabled={!topic.trim() || stage === "finding"}>
                      {stage === "finding" ? "Finding…" : "Find me a read"}
                    </button>
                  </form>
                  {error && <div className="alert">{error}</div>}
                  <div className="chips">
                    {SUGGESTIONS.map((s) => (
                      <button key={s} className="chip" disabled={stage === "finding"} onClick={() => find(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <ol className="how">
                <li>
                  <span className="howIcon">🔎</span>
                  <b>Pick a topic</b>
                  <p>I find a free, ~5-minute Substack essay worth your time.</p>
                </li>
                <li>
                  <span className="howIcon">📖</span>
                  <b>Read it</b>
                  <p>No ticking clock. I&apos;ll nudge you at 5 and 10 minutes.</p>
                </li>
                <li>
                  <span className="howIcon">🎙️</span>
                  <b>Speak for 60 seconds</b>
                  <p>Summary first, then your take.</p>
                </li>
                <li>
                  <span className="howIcon">✨</span>
                  <b>Get coached, go again</b>
                  <p>Fillers, structure, sharper rewrites, and one thing to fix.</p>
                </li>
              </ol>
            </section>
          )}

          {stage === "read" && article && (
            <section className="reader">
              <div className="readbar">
                <span className="readChip">📖 {article.readMinutes} min read</span>
                {notifyState === "default" && (
                  <button className="btn small ghost" onClick={askNotify}>
                    🔔 Nudge me in other tabs
                  </button>
                )}
                <button className="btn small ghost" onClick={() => find(topic, seen)}>
                  Different article
                </button>
                <button className="btn small push" onClick={goSpeak}>
                  Done reading →
                </button>
              </div>
              {article.why && (
                <div className="why">
                  <Mascot size={40} mood="talk" />
                  <p>
                    <b>Why this one?</b> {article.why}
                  </p>
                </div>
              )}
              <ArticleBody article={article} />
              <div className="readend">
                <button className="btn big" onClick={goSpeak}>
                  I&apos;m done, record my take 🎙️
                </button>
              </div>
            </section>
          )}

          {(stage === "speak" || stage === "countdown" || stage === "recording") && article && (
            <section className="speak">
              {last && (
                <div className="focusBanner">
                  <Mascot size={44} mood="talk" />
                  <div>
                    <span>Your one focus for this take</span>
                    <p>{last.feedback.focusNext}</p>
                  </div>
                </div>
              )}
              <p className="eyebrow">
                Take {attempts.length + 1} · “{article.title}”
              </p>

              {stage === "speak" && (
                <>
                  <h2>How do you want to talk about it?</h2>
                  <div className="modes">
                    {(Object.keys(MODES) as Mode[]).map((k) => (
                      <button
                        key={k}
                        className={`mode ${mode === k ? "on" : ""}`}
                        onClick={() => setMode(k)}
                        disabled={attempts.length > 0 && mode !== k}
                        title={attempts.length > 0 ? "Retries keep the same mode so you can compare" : ""}
                      >
                        <b>{MODES[k].label}</b>
                        <span>{MODES[k].ask}</span>
                      </button>
                    ))}
                  </div>
                  <div className="prepGrid">
                    <div className="card">
                      <h4>A shape that works</h4>
                      <p className="shape">{MODES[mode].shape}</p>
                    </div>
                    <div className="card">
                      <h4>Word bank: try to use one</h4>
                      {prep && !prep.wordBank.length ? (
                        <p className="muted">No word bank this time. Just speak naturally.</p>
                      ) : prep ? (
                        <ul className="bank">
                          {prep.wordBank.map((w) => (
                            <li key={w.phrase}>
                              <b>{w.phrase}</b>: {w.meaning}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="muted">Picking words from the article…</p>
                      )}
                      {prep?.thinkAbout && <p className="think">💭 {prep.thinkAbout}</p>}
                    </div>
                  </div>
                  <div className="recRow">
                    <button className="recBtn" onClick={beginTake} aria-label="Start recording">
                      🎙️ Start my 60 seconds
                    </button>
                    <button className="btn ghost" onClick={() => setStage("read")}>
                      Read it again
                    </button>
                  </div>
                </>
              )}

              {stage === "countdown" && (
                <div className="stagebox">
                  <div className="countdown">{count || "Go!"}</div>
                  <p className="prompt">{MODES[mode].ask}</p>
                </div>
              )}

              {stage === "recording" && (
                <div className="stagebox">
                  <Ring progress={elapsed / TAKE_SECONDS} label={fmt(TAKE_SECONDS - elapsed)} level={level} />
                  <p className="prompt">{MODES[mode].ask}</p>
                  <div className="recRow">
                    <button className="btn" onClick={finishTake} disabled={elapsed < MIN_TAKE}>
                      {elapsed < MIN_TAKE ? `Keep going… (${Math.ceil(MIN_TAKE - elapsed)}s)` : "I'm done"}
                    </button>
                    <button className="btn ghost" onClick={cancelTake}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {stage === "analyzing" && (
            <section className="stagebox analyzing">
              <div className="bob">
                <Mascot size={110} mood="think" />
              </div>
              <p>{ANALYZE_STEPS[stepIdx]}</p>
              <p className="muted small">Free AI can take up to a minute. Good coaching is worth it.</p>
              <div className="dots">
                <i />
                <i />
                <i />
              </div>
            </section>
          )}

          {stage === "feedback" && article && last && (
            <FeedbackView
              article={article}
              attempt={last}
              previous={prevAttempt}
              takeNumber={attempts.length}
              audioUrl={audioUrls[audioUrls.length - 1]}
              onRetry={
                reviewing
                  ? undefined
                  : () => {
                      setToasts([]);
                      setStage("speak");
                      window.scrollTo({ top: 0 });
                    }
              }
              onNew={reset}
            />
          )}
        </main>
      )}
      <Toasts toasts={toasts} dismiss={dismissToast} />
      <footer className="foot">
        Articles from{" "}
        <a href="https://substack.com" target="_blank" rel="noreferrer">
          Substack
        </a>
        . Always read and subscribe on the original. Coaching by Gemini.
      </footer>
    </div>
  );
}

function ArticleBody({ article }: { article: ArticleLite }) {
  return (
    <article className="article">
      <p className="byline">
        {article.publication}
        {article.author ? ` · ${article.author}` : ""} ·{" "}
        <a href={article.url} target="_blank" rel="noreferrer">
          Open on Substack ↗
        </a>
      </p>
      <h1>{article.title}</h1>
      {article.subtitle && <p className="sub">{article.subtitle}</p>}
      <div className="body" dangerouslySetInnerHTML={{ __html: article.html }} />
    </article>
  );
}

function Ring({ progress, label, level }: { progress: number; label: string; level: number }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ ["--lvl" as string]: String(0.94 + level * 0.2) }}>
      <svg viewBox="0 0 160 160" width="190" height="190">
        <circle cx="80" cy="80" r={r} className="track" />
        <circle
          cx="80"
          cy="80"
          r={r}
          className="bar"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, progress))}
        />
      </svg>
      <div className="ringLabel">
        <Mascot size={54} mood="talk" />
        <span>{label}</span>
      </div>
    </div>
  );
}
