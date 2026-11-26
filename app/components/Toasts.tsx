"use client";

import Mascot from "./Mascot";

export type ToastAction = { label: string; onClick: () => void; primary?: boolean };
export type Toast = { id: number; title: string; body: string; mood?: "happy" | "talk" | "think"; actions?: ToastAction[] };

export default function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div className="toast" key={t.id} role="status">
          <Mascot size={52} mood={t.mood || "talk"} />
          <div className="toastBody">
            <b>{t.title}</b>
            <p>{t.body}</p>
            {t.actions && (
              <div className="toastActions">
                {t.actions.map((a) => (
                  <button
                    key={a.label}
                    className={a.primary ? "btn small" : "btn small ghost"}
                    onClick={() => {
                      dismiss(t.id);
                      a.onClick();
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="toastX" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
