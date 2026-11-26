export type Score = { score: number; note: string };

export type Feedback = {
  fillers?: { word: string; count: number }[];
  verdict: string;
  scores: { comprehension: Score; structure: Score; clarity: Score; delivery: Score };
  comprehension: { captured: string[]; missed: string[]; wrong: string[] };
  rewrites: { original: string; better: string; principle: string; why: string }[];
  habits: { name: string; example: string; why: string; fix: string }[];
  vocabulary: { said: string; better: string }[];
  wordBankNote: string;
  structure: { yours: string; better: string; tip: string };
  pace: string;
  modelAnswer: string;
  focusNext: string;
  progress: { improved: string[]; notYet: string[] };
};

export type Metrics = {
  durationSec: number;
  speakingSec: number;
  words: number;
  wpm: number;
  fillers: { word: string; count: number }[];
  fillerCount: number;
  fillersPerMin: number;
  longPauses: number;
  longestPause: number;
};

export type Attempt = {
  transcript: string;
  metrics: Metrics;
  feedback: Feedback;
  at: string;
};

export type ArticleLite = {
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
  why?: string;
};

export type Session = {
  id: string;
  date: string;
  topic: string;
  mode: string;
  article: { id: number; title: string; url: string; publication: string; author: string };
  attempts: Attempt[];
};
