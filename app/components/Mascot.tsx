// "Mic", micdrop's little coach. Original drawing.
export default function Mascot({ size = 64, mood = "happy" }: { size?: number; mood?: "happy" | "talk" | "think" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={`mascot ${mood}`}>
      <ellipse cx="50" cy="94" rx="20" ry="4" fill="#2a1a1e" opacity="0.08" />
      <path d="M50 74v14M38 90h24" stroke="#2a1a1e" strokeWidth="5" strokeLinecap="round" />
      <path d="M24 46a26 26 0 0 0 52 0" fill="none" stroke="#2a1a1e" strokeWidth="5" strokeLinecap="round" />
      <rect x="30" y="8" width="40" height="60" rx="20" fill="#ffa6ae" stroke="#2a1a1e" strokeWidth="5" />
      <path d="M36 22h28M34 30h32" stroke="#2a1a1e" strokeWidth="3" strokeLinecap="round" opacity="0.18" />
      <circle cx="42" cy="42" r="4.5" fill="#2a1a1e" />
      <circle cx="58" cy="42" r="4.5" fill="#2a1a1e" />
      <circle cx="43.5" cy="40.5" r="1.5" fill="#fff" />
      <circle cx="59.5" cy="40.5" r="1.5" fill="#fff" />
      <circle cx="36" cy="51" r="4" fill="#f0637a" opacity="0.45" />
      <circle cx="64" cy="51" r="4" fill="#f0637a" opacity="0.45" />
      {mood === "talk" ? (
        <ellipse cx="50" cy="54" rx="5" ry="4.5" fill="#2a1a1e" />
      ) : mood === "think" ? (
        <path d="M45 55h10" stroke="#2a1a1e" strokeWidth="3.5" strokeLinecap="round" />
      ) : (
        <path d="M43 52q7 7 14 0" fill="none" stroke="#2a1a1e" strokeWidth="3.5" strokeLinecap="round" />
      )}
    </svg>
  );
}
