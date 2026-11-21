import type { ReactNode } from "react";

/** app.js archiveDetailFact 的 React 版 */
export function Fact({ label, wide, children }: { label: string; wide?: boolean; children?: ReactNode }) {
  return (
    <div className={`alert-fact${wide ? " alert-fact--wide" : ""}`}>
      <span className="alert-fact-k">{label}</span>
      <span className="alert-fact-v">{children ?? <span className="meta">—</span>}</span>
    </div>
  );
}

export function AlertFacts({ children }: { children: ReactNode }) {
  return <div className="alert-facts">{children}</div>;
}
