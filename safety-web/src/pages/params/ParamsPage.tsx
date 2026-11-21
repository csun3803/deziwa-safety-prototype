import { useEffect, useState } from "react";
import { useSafetyData } from "@/hooks/useSafetyData";
import type { PageProps } from "@/pages/registry";
import type { SysParam } from "@/types/safety";

const PARAM_GROUP_ORDER = ["告警", "定位", "视频AI", "识别复核", "值班"];

/** t8/params 运行参数 —— 对应 app.js renderSysParamsPage，改为受控表单 + commit */
export function ParamsPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const params = (data?.sysParams ?? []) as SysParam[];
  const groups = PARAM_GROUP_ORDER.filter((name) => params.some((row) => row.group === name));
  const groupsKey = groups.join("|");
  const [group, setGroup] = useState<string>(groups[0] ?? "告警");
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    const focus = search.id ?? search.focus;
    if (focus) {
      const byId = params.find((row) => row.id === focus);
      if (byId && groups.includes(byId.group)) {
        setGroup(byId.group);
        return;
      }
    }
    if (groups.length && !groups.includes(group)) setGroup(groups[0]);
    // groupsKey / group 变化时校正当前分组，避免数据到达前落在空分组上
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupsKey, search.id, search.focus]);

  const rows = params.filter((row) => row.group === group);

  function save() {
    commit((next) => {
      (next.sysParams ?? []).forEach((row) => {
        if (row.group === group && draft[row.id] !== undefined) row.value = draft[row.id] || row.value;
      });
    });
    setDraft({});
  }

  return (
    <main className="main" id="main">
      <div className="alert-layout">
        <aside className="alert-list-panel config-list-panel">
          <div className="sys-panel-head"><span className="sys-panel-title">参数分组</span></div>
          <div className="sys-panel-body">
            {!ready ? <p className="meta">数据加载中…</p> : groups.length ? (
              groups.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`alert-card${name === group ? " is-on" : ""}`}
                  data-group={name}
                  onClick={() => { setGroup(name); setDraft({}); }}
                >
                  <div className="row"><strong>{name}</strong></div>
                  <p className="meta">{params.filter((row) => row.group === name).length} 项参数</p>
                </button>
              ))
            ) : <p className="meta">没有参数分组。</p>}
          </div>
        </aside>
        <section className="alert-detail">
          <div className="detail-head">
            <div className="detail-head-main">
              <div className="work-order-title-row"><h2>{group}</h2></div>
            </div>
            <div className="detail-head-side">
              <div className="work-order-actions" role="toolbar">
                <button type="button" className="btn btn-primary" data-save-params onClick={save}>保存</button>
              </div>
            </div>
          </div>
          {rows.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>参数</th><th>编码</th><th>取值</th><th>单位</th><th>说明</th></tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td className="mono">{row.code}</td>
                      <td>
                        <input
                          className="field"
                          name={`param-${row.id}`}
                          value={draft[row.id] ?? row.value}
                          onChange={(event) => setDraft((prev) => ({ ...prev, [row.id]: event.target.value }))}
                        />
                      </td>
                      <td>{row.unit || "—"}</td>
                      <td className="meta">{row.note || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="meta">该分组下没有参数。</p>}
        </section>
      </div>
    </main>
  );
}
