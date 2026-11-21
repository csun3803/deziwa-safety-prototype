interface Props {
  name: string;
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
}

/** app.js checkBoxes(name, options, selected) 的 React 版 */
export function CheckGroup({ name, options, value, onChange }: Props) {
  const selected = new Set(value);
  return (
    <div className="check-row">
      {options.map((option) => (
        <label key={option}>
          <input
            type="checkbox"
            name={name}
            value={option}
            checked={selected.has(option)}
            onChange={(event) => {
              const next = new Set(selected);
              if (event.target.checked) next.add(option);
              else next.delete(option);
              onChange(options.filter((item) => next.has(item)));
            }}
          />
          {option}
        </label>
      ))}
    </div>
  );
}

/** app.js configTagsHtml 的 React 版 */
export function ConfigTags({ names }: { names?: string[] }) {
  const rows = (names ?? []).filter(Boolean);
  if (!rows.length) return <span className="meta">未选择</span>;
  return (
    <div className="config-tags">
      {rows.map((name) => <span className="config-tag" key={name}>{name}</span>)}
    </div>
  );
}
