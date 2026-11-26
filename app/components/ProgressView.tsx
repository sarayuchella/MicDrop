"use client";

import type { Session } from "@/lib/types";
import { overall } from "./FeedbackView";

export default function ProgressView({ sessions, onOpen }: { sessions: Session[]; onOpen: (s: Session) => void }) {
  const takes = sessions
    .slice()
    .reverse()
    .flatMap((s) => s.attempts.map((a) => ({ a, s })));

  if (!takes.length) {
    return (
      <main>
        <section className="emptyState">
          <h2>No takes yet</h2>
          <p className="muted">Finish your first read-and-speak round and your progress shows up here.</p>
        </section>
      </main>
    );
  }

  const fpm = takes.map((t) => t.a.metrics.fillersPerMin);
  const score = takes.map((t) => overall(t.a));
  const wpm = takes.map((t) => t.a.metrics.wpm);
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  const recent = takes.slice(-5);

  return (
    <main>
      <section className="progress">
        <h2>Your progress</h2>
        <div className="metrics">
          <div className="metric">
            <span>Articles read</span>
            <b>{sessions.length}</b>
            <small>{takes.length} takes recorded</small>
          </div>
          <div className="metric">
            <span>Fillers / min</span>
            <b>{fpm[fpm.length - 1]}</b>
            <small>latest · first take {fpm[0]}</small>
          </div>
          <div className="metric">
            <span>Overall score</span>
            <b>{score[score.length - 1]}</b>
            <small>latest · first take {score[0]}</small>
          </div>
          <div className="metric">
            <span>Pace</span>
            <b>{avg(recent.map((t) => t.a.metrics.wpm))}</b>
            <small>words/min · aim 130–160</small>
          </div>
        </div>

        <div className="twoCol">
          <Chart title="Fillers per minute (lower is better)" values={fpm} />
          <Chart title="Overall score /10" values={score} max={10} />
        </div>
        <Chart title="Pace (words per minute)" values={wpm} band={[130, 160]} />

        <h3 className="listHead">Sessions</h3>
        <div className="sessions">
          {sessions.map((s) => (
            <div className="sessionRow" key={s.id}>
              <div>
                <p className="muted small">
                  {new Date(s.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {s.topic} ·{" "}
                  {s.mode}
                </p>
                <a href={s.article.url} target="_blank" rel="noreferrer">
                  {s.article.title}
                </a>
                <p className="muted small">{s.article.publication}</p>
              </div>
              <div className="takeTrail">
                {s.attempts.map((a, i) => (
                  <span key={i} title={a.feedback.focusNext}>
                    {i > 0 && " → "}
                    <b>{overall(a)}</b> <small>({a.metrics.fillersPerMin}/min)</small>
                  </span>
                ))}
                <button className="btn small ghost" style={{ marginLeft: 12 }} onClick={() => onOpen(s)}>
                  Review
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function Chart({ title, values, max, band }: { title: string; values: number[]; max?: number; band?: [number, number] }) {
  const W = 520;
  const H = 150;
  const pad = 26;
  const hi = Math.max(max ?? 0, ...values, band?.[1] ?? 0) * (max ? 1 : 1.15) || 1;
  const lo = 0;
  const x = (i: number) => pad + (values.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (values.length - 1));
  const y = (v: number) => H - pad - ((v - lo) / (hi - lo)) * (H - 2 * pad);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div className="card chart">
      <h4>{title}</h4>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {band && (
          <rect x={pad} width={W - 2 * pad} y={y(band[1])} height={y(band[0]) - y(band[1])} className="band" />
        )}
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="axis" />
        <text x={4} y={y(hi) + 4} className="tick">
          {Math.round(hi)}
        </text>
        <text x={4} y={H - pad + 4} className="tick">
          0
        </text>
        <path d={d} className="line" />
        {values.map((v, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r={4} className="pt" />
            {(i === values.length - 1 || values.length <= 8) && (
              <text x={x(i)} y={y(v) - 9} className="val" textAnchor="middle">
                {v}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
