export interface ProcessTimelineRow {
  time?: string;
  title: string;
  detail?: string;
  state?: "done" | "now";
}

/** 告警阶段 / 作业流转共用的竖向时间线样式（alert-status-timeline） */
export function ProcessTimeline({ rows, empty = "暂无记录。" }: { rows: ProcessTimelineRow[]; empty?: string }) {
  if (!rows.length) return <p className="meta">{empty}</p>;
  return (
    <ol className="alert-status-timeline">
      {rows.map((row, idx) => (
        <li key={`${row.title}-${idx}`} className={row.state ? `is-${row.state}` : undefined}>
          <b>{row.time || "—"}</b>
          <strong>{row.title}</strong>
          {row.detail ? <span>{row.detail}</span> : null}
        </li>
      ))}
    </ol>
  );
}