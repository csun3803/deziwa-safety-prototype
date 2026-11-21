import { useEffect, useState, type ReactNode } from "react";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { CheckGroup } from "@/components/common/CheckGroup";
import { Modal } from "@/components/common/Modal";
import { SysListToolbar, type FilterValues, type SysFilterField } from "@/components/common/SysListToolbar";
import { SysTableActions } from "@/components/common/SysTableActions";
import { useSafetyData } from "@/hooks/useSafetyData";
import { sysTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SysNotifyChannel, SysNotifyTemplate } from "@/types/safety";

const NOTIFY_TEMPLATE_SOURCES = ["告警中心", "识别复核", "作业管理", "安全分析", "配置中心", "系统管理"];
const NOTIFY_TEMPLATE_TARGETS = ["责任组织", "现场值班", "当班值班员", "推送对象", "安环部", "审批岗位"];
const NOTIFY_CHANNEL_KINDS = ["系统内", "运营商", "语音网关", "现场设备", "第三方"];
const NOTIFY_PROTOCOLS = ["—", "HTTP", "TCP", "Modbus-TCP"];
const DEFAULTS: FilterValues = { name: "", source: "全部", status: "全部" };

type DialogKind = "template-view" | "channel-view" | "template-edit" | "channel-edit" | null;

function emptyTemplate(): SysNotifyTemplate {
  return {
    id: `n-${Date.now()}`,
    name: "",
    source: "告警中心",
    target: "责任组织",
    channels: ["待办"],
    template: "",
    enabled: true,
  };
}

function emptyChannel(): SysNotifyChannel {
  return {
    id: `nc-${Date.now()}`,
    name: "",
    kind: "系统内",
    protocol: "HTTP",
    endpoint: "",
    status: "启用",
  };
}

/** t8/notify 消息管理 —— 对应 app.js renderSysNotifyPage */
export function NotifyPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const templates = (data?.sysNotify ?? []) as SysNotifyTemplate[];
  const channels = (data?.sysNotifyChannels ?? []) as SysNotifyChannel[];

  const [tab, setTab] = useState<"templates" | "channels">("templates");
  const [filters, setFilters] = useState<FilterValues>({ ...DEFAULTS });
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [targetId, setTargetId] = useState("");
  const [isNew, setIsNew] = useState(false);
  const [tplForm, setTplForm] = useState<SysNotifyTemplate>(emptyTemplate());
  const [chForm, setChForm] = useState<SysNotifyChannel>(emptyChannel());
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const fields: SysFilterField[] = [
    { key: "name", label: "名称", name: "nt-name" },
    { key: "source", label: "来源", name: "nt-source", type: "select", options: ["全部", ...NOTIFY_TEMPLATE_SOURCES] },
    { key: "status", label: "状态", name: "nt-status", type: "select", options: ["全部", "启用", "停用"] },
  ];
  const channelOptions = (() => {
    const fromDict = (data?.sysDicts ?? [])
      .find((row) => row.code === "NOTIFY_CHANNEL")?.items
      ?.filter((row) => row.enabled)
      .map((row) => row.label || row.value) ?? [];
    const fromCfg = channels.filter((row) => row.status === "启用").map((row) => row.name);
    return [...new Set([...fromDict, ...fromCfg, "待办", "短信", "电话"])];
  })();

  const filtered = templates.filter((row) => {
    if (filters.source && filters.source !== "全部" && row.source !== filters.source) return false;
    if (filters.status && filters.status !== "全部") {
      const on = row.enabled !== false;
      if (filters.status === "启用" && !on) return false;
      if (filters.status === "停用" && on) return false;
    }
    if (filters.name) {
      const hay = `${row.name} ${row.target || ""} ${(row.channels || []).join(" ")}`.toLowerCase();
      if (!hay.includes(filters.name)) return false;
    }
    return true;
  });

  const viewTemplate = templates.find((row) => row.id === targetId) ?? null;
  const viewChannel = channels.find((row) => row.id === targetId) ?? null;

  function closeDialog() {
    setDialog(null);
    setIsNew(false);
    setError("");
  }

  function openTemplateView(id: string) {
    setTargetId(id);
    setDialog("template-view");
  }

  function openChannelView(id: string) {
    setTargetId(id);
    setDialog("channel-view");
  }

  function openTemplateEditor(id: string | null) {
    const item = id ? templates.find((row) => row.id === id) : null;
    setTplForm(item ? { ...item, channels: [...(item.channels || [])] } : emptyTemplate());
    setIsNew(!item);
    setTargetId(item?.id ?? "");
    setError("");
    setDialog("template-edit");
  }

  function openChannelEditor(id: string | null) {
    const item = id ? channels.find((row) => row.id === id) : null;
    setChForm(item ? { ...item } : emptyChannel());
    setIsNew(!item);
    setTargetId(item?.id ?? "");
    setError("");
    setDialog("channel-edit");
  }

  function saveTemplate() {
    if (!tplForm.name.trim()) {
      setError("请填写模板名称。");
      return false;
    }
    const snapshot = { ...tplForm, name: tplForm.name.trim(), channels: tplForm.channels?.length ? tplForm.channels : ["待办"] };
    commit((next: SafetyData) => {
      next.sysNotify = next.sysNotify ?? [];
      if (isNew) next.sysNotify.push(snapshot);
      else {
        const idx = next.sysNotify.findIndex((row) => row.id === snapshot.id);
        if (idx >= 0) next.sysNotify[idx] = snapshot;
      }
    });
    closeDialog();
    return true;
  }

  function saveChannel() {
    if (!chForm.name.trim()) {
      setError("请填写名称。");
      return false;
    }
    const snapshot = { ...chForm, name: chForm.name.trim() };
    commit((next) => {
      next.sysNotifyChannels = next.sysNotifyChannels ?? [];
      if (isNew) next.sysNotifyChannels.push(snapshot);
      else {
        const idx = next.sysNotifyChannels.findIndex((row) => row.id === snapshot.id);
        if (idx >= 0) next.sysNotifyChannels[idx] = snapshot;
      }
    });
    closeDialog();
    return true;
  }

  function deleteRow(id: string) {
    if (tab === "templates") {
      const hit = templates.find((row) => row.id === id);
      if (!hit || !window.confirm(`确定删除模板「${hit.name}」？`)) return;
      commit((next) => { next.sysNotify = (next.sysNotify ?? []).filter((row) => row.id !== id); });
    } else {
      const hit = channels.find((row) => row.id === id);
      if (!hit || !window.confirm(`确定删除渠道「${hit.name}」？`)) return;
      commit((next) => { next.sysNotifyChannels = (next.sysNotifyChannels ?? []).filter((row) => row.id !== id); });
    }
    if (focus === id) setFocus("");
  }

  const templateRows: ReactNode = filtered.length ? filtered.map((row) => (
    <tr key={row.id} className={row.id === focus ? "is-on" : ""} data-id={row.id} onClick={() => setFocus(row.id)}>
      <td>{row.name}</td>
      <td>{row.source || "—"}</td>
      <td>{row.target || "—"}</td>
      <td>{(row.channels || []).join("、") || "—"}</td>
      <td><span className={`dot ${sysTone(row.enabled === false ? "停用" : "启用")}`}>{row.enabled === false ? "停用" : "启用"}</span></td>
      <SysTableActions
        onView={() => openTemplateView(row.id)}
        onEdit={() => openTemplateEditor(row.id)}
        onDelete={() => deleteRow(row.id)}
      />
    </tr>
  )) : <tr><td colSpan={6} className="meta">无匹配模板。</td></tr>;

  const channelRows: ReactNode = channels.length ? channels.map((row) => (
    <tr key={row.id} className={row.id === focus ? "is-on" : ""} data-id={row.id} onClick={() => setFocus(row.id)}>
      <td>{row.name}</td>
      <td>{row.kind || "—"}</td>
      <td className="mono">{row.protocol || "—"}</td>
      <td className="mono">{row.endpoint || "—"}</td>
      <td><span className={`dot ${sysTone(row.status)}`}>{row.status || "—"}</span></td>
      <SysTableActions
        onView={() => openChannelView(row.id)}
        onEdit={() => openChannelEditor(row.id)}
        onDelete={() => deleteRow(row.id)}
      />
    </tr>
  )) : <tr><td colSpan={6} className="meta">没有通知渠道。</td></tr>;

  return (
    <main className="main" id="main">
      <div className="sys-stack">
        <div className="detail-tabs" role="tablist">
          <button type="button" className={`detail-tab${tab === "templates" ? " is-on" : ""}`} data-notify-tab="templates" onClick={() => setTab("templates")}>消息模板</button>
          <button type="button" className={`detail-tab${tab === "channels" ? " is-on" : ""}`} data-notify-tab="channels" onClick={() => setTab("channels")}>通知渠道</button>
        </div>
        {tab === "templates" ? (
          <>
            <SysListToolbar
              fields={fields}
              defaults={DEFAULTS}
              onApply={setFilters}
              extraActions={<button type="button" className="btn btn-primary" data-add onClick={() => openTemplateEditor(null)}>新增模板</button>}
            />
            <div className="table-wrap">
              <table>
                <thead><tr><th>模板</th><th>来源</th><th>接收对象</th><th>渠道</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>{!ready ? <tr><td colSpan={6} className="meta">数据加载中…</td></tr> : templateRows}</tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div className="sys-table-toolbar">
              <button type="button" className="btn btn-primary" data-add-channel onClick={() => openChannelEditor(null)}>新增渠道</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>渠道</th><th>类型</th><th>协议</th><th>接入地址</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>{!ready ? <tr><td colSpan={6} className="meta">数据加载中…</td></tr> : channelRows}</tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {dialog === "template-view" && viewTemplate ? (
        <Modal title={`消息模板 · ${viewTemplate.name}`} okLabel="关闭" wide dismissOnly onClose={closeDialog}>
          <AlertFacts>
            <Fact label="来源模块">{viewTemplate.source || "—"}</Fact>
            <Fact label="接收对象">{viewTemplate.target || "—"}</Fact>
            <Fact label="状态"><span className={`dot ${sysTone(viewTemplate.enabled === false ? "停用" : "启用")}`}>{viewTemplate.enabled === false ? "停用" : "启用"}</span></Fact>
            <Fact label="通知渠道" wide>{(viewTemplate.channels || []).join("、") || "—"}</Fact>
            <Fact label="消息模板" wide>{viewTemplate.template || "—"}</Fact>
          </AlertFacts>
        </Modal>
      ) : null}

      {dialog === "channel-view" && viewChannel ? (
        <Modal title={`通知渠道 · ${viewChannel.name}`} okLabel="关闭" wide dismissOnly onClose={closeDialog}>
          <AlertFacts>
            <Fact label="类型">{viewChannel.kind || "—"}</Fact>
            <Fact label="协议">{viewChannel.protocol || "—"}</Fact>
            <Fact label="状态"><span className={`dot ${sysTone(viewChannel.status)}`}>{viewChannel.status || "—"}</span></Fact>
            <Fact label="接入地址" wide>{viewChannel.endpoint || "—"}</Fact>
          </AlertFacts>
        </Modal>
      ) : null}

      {dialog === "template-edit" ? (
        <Modal
          title={isNew ? "新增模板" : `编辑模板 · ${tplForm.name}`}
          okLabel="保存"
          wide
          error={error}
          onClose={closeDialog}
          onConfirm={saveTemplate}
        >
          <div className="form-fields">
            <label>模板名称<input className="field" name="name" value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} /></label>
            <label>来源模块
              <select className="field" name="source" value={tplForm.source || ""} onChange={(e) => setTplForm({ ...tplForm, source: e.target.value })}>
                {NOTIFY_TEMPLATE_SOURCES.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>接收对象
              <select className="field" name="target" value={tplForm.target || ""} onChange={(e) => setTplForm({ ...tplForm, target: e.target.value })}>
                {NOTIFY_TEMPLATE_TARGETS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>状态
              <select className="field" name="enabled" value={tplForm.enabled === false ? "停用" : "启用"} onChange={(e) => setTplForm({ ...tplForm, enabled: e.target.value !== "停用" })}>
                {["启用", "停用"].map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="span-2">通知渠道
              <CheckGroup name="channels" options={channelOptions} value={tplForm.channels || []} onChange={(channels) => setTplForm({ ...tplForm, channels })} />
            </label>
            <label className="span-2">消息模板<textarea className="field" name="template" rows={3} value={tplForm.template || ""} onChange={(e) => setTplForm({ ...tplForm, template: e.target.value })} /></label>
          </div>
        </Modal>
      ) : null}

      {dialog === "channel-edit" ? (
        <Modal
          title={isNew ? "新增渠道" : `编辑渠道 · ${chForm.name}`}
          okLabel="保存"
          wide
          error={error}
          onClose={closeDialog}
          onConfirm={saveChannel}
        >
          <div className="form-fields">
            <label>名称<input className="field" name="name" value={chForm.name} onChange={(e) => setChForm({ ...chForm, name: e.target.value })} /></label>
            <label>类型
              <select className="field" name="kind" value={chForm.kind || ""} onChange={(e) => setChForm({ ...chForm, kind: e.target.value })}>
                {NOTIFY_CHANNEL_KINDS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>协议
              <select className="field" name="protocol" value={chForm.protocol || ""} onChange={(e) => setChForm({ ...chForm, protocol: e.target.value })}>
                {NOTIFY_PROTOCOLS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>状态
              <select className="field" name="status" value={chForm.status || ""} onChange={(e) => setChForm({ ...chForm, status: e.target.value })}>
                {["启用", "停用"].map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="span-2">接入地址<input className="field" name="endpoint" placeholder="URL 或 IP:端口" value={chForm.endpoint || ""} onChange={(e) => setChForm({ ...chForm, endpoint: e.target.value })} /></label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
