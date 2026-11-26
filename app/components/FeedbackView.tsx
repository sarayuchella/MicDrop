"use client";

import { useEffect, useState } from "react";
import type { ArticleLite, Attempt } from "@/lib/types";

type Props = {
  article: ArticleLite;
  attempt: Attempt;
  previous?: Attempt;
  takeNumber: number;
  audioUrl?: string;
  onRetry?: () => void;
  onNew: () => void;
};

const SCORE_LABELS: Record<string, string> = {
  comprehension: "Understanding",
  structure: "Structure",
  clarity: "Clarity",
  delivery: "Delivery",
};

const HARD_FILLERS = /^(um+|uh+|er+|erm+|ah+|hmm+|mm+)[,.!?]*$/i;
const SOFT_FILLERS = ["you know", "i mean", "kind of", "sort of", "basically", "literally", "actually", "like"];

export const overall = (a: Attempt) => {
  const s = a.feedback.scores;
  return Math.round(((s.comprehension.score + s.structure.score + s.clarity.score + s.delivery.score) / 4) * 10) / 10;
};

export default function FeedbackView({ article, attempt, previous, takeNumber, audioUrl, onRetry, onNew }: Props) {
  const { feedback: f, metrics: m } = attempt;
  const pm = previous?.metrics;
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const hear = () => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(f.modelAnswer);
    const voice = synth.getVoices().find((v) => /en[-_](GB|US|IN)/i.test(v.lang) && /natural|google|neural/i.test(v.name));
    if (voice) u.voice = voice;
    u.rate = 1;
    u.onend = () => setSpeaking(false);
    synth.speak(u);
    setSpeaking(true);
  };

  const paceBand = m.wpm < 115 ? "slow" : m.wpm > 175 ? "fast" : "good";

  return (
    <section className="feedback">
      <p className="eyebrow">
        Take {takeNumber} · {article.title}
      </p>
      <h2 className="verdict">{f.verdict}</h2>

      <div className="scores">
        {(Object.keys(SCORE_LABELS) as (keyof typeof f.scores)[]).map((k) => {
          const s = f.scores[k];
          const delta = previous ? s.score - previous.feedback.scores[k].score : 0;
          return (
            <div className="score" key={k}>
              <div className="scoreTop">
                <span>{SCORE_LABELS[k]}</span>
                {previous && delta !== 0 && <Delta value={delta} good={delta > 0} />}
              </div>
              <div className="scoreNum">
                {s.score}
                <small>/10</small>
              </div>
              <p>{s.note}</p>
            </div>
          );
        })}
      </div>

      <div className="metrics">
        <Metric
          label="Fillers"
          value={`${m.fillerCount}`}
          sub={`${m.fillersPerMin}/min`}
          delta={pm ? Math.round((m.fillersPerMin - pm.fillersPerMin) * 10) / 10 : undefined}
          lowerIsBetter
        />
        <Metric
          label="Pace"
          value={`${m.wpm}`}
          sub={`words/min · ${paceBand}`}
          delta={pm ? m.wpm - pm.wpm : undefined}
          neutral
        />
        <Metric
          label="Long pauses"
          value={`${m.longPauses}`}
          sub={m.longestPause ? `longest ${m.longestPause}s` : "none over 1.2s"}
          delta={pm ? m.longPauses - pm.longPauses : undefined}
          lowerIsBetter
        />
        <Metric label="Length" value={`${m.durationSec}s`} sub={`${m.words} words`} />
      </div>
      {m.fillers.length > 0 && (
        <div className="fillerChips">
          {m.fillers.map((x) => (
            <span key={x.word} className="fchip">
              “{x.word}” ×{x.count}
            </span>
          ))}
        </div>
      )}

      {previous && (f.progress.improved.length > 0 || f.progress.notYet.length > 0) && (
        <div className="card progressCard">
          <h3>Compared with your last take</h3>
          <div className="twoCol">
            <div>
              <h4 className="good">Got better</h4>
              <ul>
                {f.progress.improved.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="warn">Not yet</h4>
              <ul>
                {f.progress.notYet.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="focusCard">
        <span>Your one focus for the next take</span>
        <p>{f.focusNext}</p>
        <div className="recRow">
          {onRetry && (
            <button className="primary" onClick={onRetry}>
              Go again with this focus
            </button>
          )}
          <button className="ghost onDark" onClick={onNew}>
            New topic
          </button>
        </div>
      </div>

      <Block title="Did you get the article?" n={1}>
        <ul className="checks">
          {f.comprehension.captured.map((x, i) => (
            <li key={`c${i}`} className="ok">
              {x}
            </li>
          ))}
          {f.comprehension.missed.map((x, i) => (
            <li key={`m${i}`} className="miss">
              {x}
            </li>
          ))}
          {f.comprehension.wrong.map((x, i) => (
            <li key={`w${i}`} className="wrong">
              {x}
            </li>
          ))}
        </ul>
        <p className="legend">
          <span className="ok">captured</span> <span className="miss">missed</span>{" "}
          <span className="wrong">got wrong</span>
        </p>
      </Block>

      <Block title="Say it sharper" n={2}>
        <div className="rewrites">
          {f.rewrites.map((r, i) => (
            <div className="rewrite" key={i}>
              <span className="tag">{r.principle}</span>
              <p className="orig">“{r.original}”</p>
              <p className="better">“{r.better}”</p>
              <p className="whyLine">{r.why}</p>
            </div>
          ))}
        </div>
      </Block>

      {f.habits.length > 0 && (
        <Block title="Habits to break" n={3}>
          <div className="habits">
            {f.habits.map((h, i) => (
              <div className="habit" key={i}>
                <h4>{h.name}</h4>
                <p className="quote">“{h.example}”</p>
                <p>
                  <b>Why it hurts:</b> {h.why}
                </p>
                <p>
                  <b>Try this:</b> {h.fix}
                </p>
              </div>
            ))}
          </div>
        </Block>
      )}

      <Block title="Word upgrades" n={4}>
        <div className="vocab">
          {f.vocabulary.map((v, i) => (
            <div key={i} className="vrow">
              <s>{v.said}</s> <span>→</span> <b>{v.better}</b>
            </div>
          ))}
        </div>
        {f.wordBankNote && <p className="muted small">{f.wordBankNote}</p>}
      </Block>

      <Block title="Structure & pace" n={5}>
        <div className="twoCol">
          <div className="card flat">
            <h4>The shape you used</h4>
            <p>{f.structure.yours}</p>
          </div>
          <div className="card flat accent">
            <h4>A stronger shape</h4>
            <p>{f.structure.better}</p>
          </div>
        </div>
        <p>{f.structure.tip}</p>
        <p className="muted">{f.pace}</p>
      </Block>

      <Block title="How a great speaker might say it" n={6}>
        <blockquote className="model">{f.modelAnswer}</blockquote>
        <button className="ghost" onClick={hear}>
          {speaking ? "■ Stop" : "▶ Hear it out loud"}
        </button>
      </Block>

      <Block title="Your take, word for word" n={7}>
        {audioUrl && <audio controls src={audioUrl} className="player" />}
        <p className="transcript">
          <Transcript text={attempt.transcript} />
        </p>
        <p className="legend">
          <span className="hard">um / uh</span> <span className="soft">filler-ish words</span>{" "}
          <span className="pause">…</span> pause
        </p>
      </Block>

      <div className="recRow center">
        {onRetry && (
          <button className="primary big" onClick={onRetry}>
            Go again: take {takeNumber + 1}
          </button>
        )}
        <button className="ghost" onClick={onNew}>
          New topic
        </button>
      </div>
    </section>
  );
}

function Block({ title, n, children }: { title: string; n: number; children: React.ReactNode }) {
  return (
    <div className="block">
      <h3>
        <span className="num">{n}</span>
        {title}
      </h3>
      {children}
    </div>
  );
}

function Delta({ value, good }: { value: number; good: boolean }) {
  return (
    <span className={`delta ${good ? "good" : "bad"}`}>
      {value > 0 ? "▲" : "▼"} {Math.abs(value)}
    </span>
  );
}

function Metric({
  label,
  value,
  sub,
  delta,
  lowerIsBetter,
  neutral,
}: {
  label: string;
  value: string;
  sub: string;
  delta?: number;
  lowerIsBetter?: boolean;
  neutral?: boolean;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <b>
        {value}
        {delta !== undefined && delta !== 0 && !neutral && (
          <Delta value={delta} good={lowerIsBetter ? delta < 0 : delta > 0} />
        )}
        {delta !== undefined && delta !== 0 && neutral && (
          <span className="delta neutral">
            {delta > 0 ? "+" : ""}
            {delta}
          </span>
        )}
      </b>
      <small>{sub}</small>
    </div>
  );
}

function Transcript({ text }: { text: string }) {
  // Highlight hard fillers, soft filler phrases, and pauses.
  const out: React.ReactNode[] = [];
  const tokens = text.split(/(\s+)/);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t.trim()) {
      out.push(t);
      continue;
    }
    if (HARD_FILLERS.test(t)) {
      out.push(
        <mark key={i} className="hard">
          {t}
        </mark>
      );
      continue;
    }
    if (t.includes("…")) {
      out.push(
        <span key={i} className="pause">
          {t}
        </span>
      );
      continue;
    }
    const clean = t.toLowerCase().replace(/[^a-z']/g, "");
    const nextWord = (tokens[i + 2] || "").toLowerCase().replace(/[^a-z']/g, "");
    const two = `${clean} ${nextWord}`;
    if (SOFT_FILLERS.includes(two)) {
      out.push(
        <mark key={i} className="soft">
          {t}
          {tokens[i + 1]}
          {tokens[i + 2]}
        </mark>
      );
      i += 2;
      continue;
    }
    if (SOFT_FILLERS.includes(clean)) {
      out.push(
        <mark key={i} className="soft">
          {t}
        </mark>
      );
      continue;
    }
    out.push(t);
  }
  return <>{out}</>;
}
