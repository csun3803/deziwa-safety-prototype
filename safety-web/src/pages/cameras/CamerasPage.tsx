import { useEffect, useRef, useState } from "react";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { SysPager } from "@/components/common/SysPager";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  AI_ROI_OPTS,
  CAM_ALGO_ROW_STATUS,
  CAM_CODECS,
  CAMERA_FILTER_DEFAULTS,
  CAM_FORMS,
  CAM_PROTOCOLS,
  type CameraFilters,
  STRATEGIES,
  aiAlgos,
  aiAlgosByEventName,
  cameraAiBindings,
  cameraAiRows,
  filterCameras,
  normalizeAlertStrategy,
  plantName,
  zoneNameByCamId,
} from "@/lib/configCenter";
import type { PageProps } from "@/pages/registry";
import type { CameraAiBinding, CameraItem, SafetyData } from "@/types/safety";

const PAGE_SIZE = 20;

type CameraDialog =
  | { kind: "view" | "edit" | "delete" | "algo"; id: string }
  | { kind: "create" | "import" | "export" }
  | null;

interface AlgoRowDraft {
  status: string;
  strategy: string;
  confidence: string;
  roi: string;
  interval: string;
}

function makeCameraForm(cam: CameraItem): Record<string, string> {
  return {
    code: String(cam.code || ""),
    name: String(cam.name || ""),
    ip: String(cam.ip || ""),
    nvrChannel: String(cam.nvrChannel ?? ""),
    form: cam.form || CAM_FORMS[0],
    protocol: cam.protocol || "RTSP",
    codec: cam.codec || "H.265",
    online: cam.online ? "1" : "0",
    plant: cam.plant || "",
    area: cam.area || "",
    zone: cam.zone || "",
    maintNote: cam.maintNote || "",
  };
}

interface CameraFormPatch {
  code: string;
  name: string;
  ip: string;
  nvrChannel: number | string;
  form: string;
  plant: string;
  area: string;
  zone: string;
  protocol: string;
  codec: string;
  online: boolean;
  maintNote: string;
}

function readCameraForm(form: Record<string, string>, data: SafetyData | null): CameraFormPatch {
  const plants = (data?.plants ?? []).filter((row) => row.id !== "all");
  return {
    code: (form.code || "").trim(),
    name: (form.name || "").trim(),
    ip: (form.ip || "").trim(),
    nvrChannel: Number(form.nvrChannel) || "",
    form: form.form || CAM_FORMS[0],
    plant: form.plant || plants[0]?.id || "",
    area: form.area || "",
    zone: form.zone || "",
    protocol: form.protocol || "RTSP",
    codec: form.codec || "H.265",
    online: form.online === "1",
    maintNote: (form.maintNote || "").trim(),
  };
}

function makeAlgoDraft(data: SafetyData | null, cam: CameraItem): Record<string, AlgoRowDraft> {
  const bound = Object.fromEntries(cameraAiBindings(cam).map((row) => [row.algoId, row]));
  const draft: Record<string, AlgoRowDraft> = {};
  aiAlgos(data).forEach((algo) => {
    const row = bound[algo.id];
    const on = !!row;
    draft[algo.id] = {
      status: on ? (row.enabled !== false ? "启用" : "停用") : "停用",
      strategy: normalizeAlertStrategy(on ? row.strategy : algo.strategy),
      confidence: String(on ? (row.confidence ?? algo.confidence) : algo.confidence ?? 80),
      roi: (on ? row.roi || algo.roi : algo.roi) || "全画面",
      interval: String(on ? (row.interval ?? algo.interval) : algo.interval ?? 30),
    };
  });
  return draft;
}

/** t7/cameras 摄像头配置 —— 对应 app.js renderCameraPage，改为受控筛选 + 弹窗 + commit */
export function CamerasPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const cameras = data?.cameras ?? [];
  const focusId = search.id ?? "";
  const [filters, setFilters] = useState<CameraFilters>(CAMERA_FILTER_DEFAULTS);
  const [draftQ, setDraftQ] = useState({ qName: "", qIp: "", qChannel: "" });
  const [moreOpen, setMoreOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<CameraDialog>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [dialogError, setDialogError] = useState("");
  const [algoDraft, setAlgoDraft] = useState<Record<string, AlgoRowDraft>>({});
  const autoOpened = useRef(false);

  const plants = (data?.plants ?? []).filter((row) => row.id !== "all");
  const areas = data?.cameraAreas ?? [...new Set(cameras.map((cam) => cam.area || "").filter(Boolean))].sort();
  const forms = CAM_FORMS.filter((name) => cameras.some((cam) => cam.form === name));
  const zones = data?.zones ?? [];

  const rowsAll = filterCameras(cameras, filters);
  const totalPages = Math.max(1, Math.ceil(rowsAll.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const rows = rowsAll.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const extraOn = filters.area !== "全部" || filters.form !== "全部"
    || !!filters.qIp || !!draftQ.qIp.trim();
  const showMore = moreOpen || extraOn;

  function patchFilter(key: keyof CameraFilters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }

  function applySearch() {
    setFilters((prev) => ({
      ...prev,
      qName: draftQ.qName.trim().toLowerCase(),
      qIp: draftQ.qIp.trim().toLowerCase(),
      qChannel: draftQ.qChannel.trim().toLowerCase(),
    }));
    setPage(1);
  }

  function resetFilters() {
    setFilters(CAMERA_FILTER_DEFAULTS);
    setDraftQ({ qName: "", qIp: "", qChannel: "" });
    setMoreOpen(false);
    setPage(1);
  }

  function setFormValue(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function openView(cam: CameraItem) {
    setDialog({ kind: "view", id: cam.id });
    setDialogError("");
  }

  function openEdit(cam: CameraItem) {
    setForm(makeCameraForm(cam));
    setDialogError("");
    setDialog({ kind: "edit", id: cam.id });
  }

  function openCreate() {
    const draft: CameraItem = {
      id: "",
      code: "CH-NEW",
      name: "新摄像头",
      ip: "",
      nvrChannel: "",
      form: "枪机",
      plant: plants[0]?.id || "hydro",
      area: (data?.cameraAreas ?? [])[0] || "未分区",
      zone: "",
      protocol: "RTSP",
      codec: "H.265",
      online: true,
      calib: "未标定",
      sync: "已对齐",
      heading: 0,
      pitch: 0,
      fov: 68,
      streamConfigured: false,
    };
    setForm(makeCameraForm(draft));
    setDialogError("");
    setDialog({ kind: "create" });
  }

  function openAlgo(cam: CameraItem) {
    setAlgoDraft(makeAlgoDraft(data, cam));
    setDialogError("");
    setDialog({ kind: "algo", id: cam.id });
  }

  useEffect(() => {
    if (autoOpened.current || !data) return;
    if (!focusId) return;
    const cam = data.cameras?.find((row) => row.id === focusId);
    if (!cam) return;
    if (search.view === "archive") {
      autoOpened.current = true;
      const idx = filterCameras(data.cameras ?? [], CAMERA_FILTER_DEFAULTS).findIndex((row) => row.id === cam.id);
      if (idx >= 0) setPage(Math.floor(idx / PAGE_SIZE) + 1);
      openView(cam);
      return;
    }
    if (search.view !== "alert" && search.view !== "algo") return;
    autoOpened.current = true;
    openAlgo(cam);
    // 仅在数据就绪后按深链自动打开一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, focusId, search.view]);

  function patchAlgo(id: string, key: keyof AlgoRowDraft, value: string) {
    setAlgoDraft((prev) => prev[id] ? { ...prev, [id]: { ...prev[id], [key]: value } } : prev);
  }

  function confirmDialog(): boolean {
    if (!dialog) return false;
    if (dialog.kind === "edit" || dialog.kind === "create") {
      const patch = readCameraForm(form, data);
      if (!patch.code || !patch.name) {
        setDialogError("请填写通道编码与名称。");
        return false;
      }
      if (dialog.kind === "create") {
        const id = `cam-${Date.now()}`;
        commit((next) => {
          next.cameras = next.cameras || [];
          next.cameras.push({ id, ...patch, streamConfigured: true, aiBindings: [] });
        });
        setPage(1);
      } else if (dialog.kind === "edit") {
        const camId = dialog.id;
        commit((next) => {
          const target = next.cameras?.find((row) => row.id === camId);
          if (target) Object.assign(target, patch, { streamConfigured: true });
        });
      }
      return true;
    }
    if (dialog.kind === "delete") {
      const camId = dialog.id;
      commit((next) => {
        next.cameras = (next.cameras || []).filter((row) => row.id !== camId);
      });
      return true;
    }
    if (dialog.kind === "algo") {
      const camId = dialog.id;
      const cam = cameras.find((row) => row.id === camId);
      if (!cam) return true;
      const wasBound = new Set(cameraAiBindings(cam).map((row) => row.algoId));
      const bindings: CameraAiBinding[] = [];
      aiAlgos(data).forEach((algo) => {
        const draft = algoDraft[algo.id];
        if (!draft) return;
        if (draft.status === "停用" && !wasBound.has(algo.id)) return;
        bindings.push({
          algoId: algo.id,
          enabled: draft.status === "启用",
          strategy: normalizeAlertStrategy(draft.strategy, algo.strategy),
          confidence: Number(draft.confidence) || algo.confidence,
          roi: draft.roi || algo.roi,
          interval: Number(draft.interval) || algo.interval,
        });
      });
      commit((next) => {
        const target = next.cameras?.find((row) => row.id === camId);
        if (target) target.aiBindings = bindings;
      });
      return true;
    }
    return true;
  }

  const dialogCam = dialog && "id" in dialog ? cameras.find((row) => row.id === dialog.id) : undefined;
  const dialogTitle = (() => {
    if (!dialog) return "";
    switch (dialog.kind) {
      case "view": return `查看 · ${dialogCam?.name ?? ""}`;
      case "edit": return `编辑 · ${dialogCam?.name ?? ""}`;
      case "algo": return `识别告警 · ${dialogCam?.name ?? ""}`;
      case "delete": return "删除摄像头";
      case "create": return "新增摄像头";
      case "import": return "批量导入";
      case "export": return "导出";
    }
  })();

  return (
    <main className="main" id="main">
      <div className="camera-toolbar-stack">
        <div className="filter-row alert-toolbar camera-toolbar camera-toolbar-search">
          <label className="cam-field-label cam-field-label--channel">
            <span className="cam-field-label-name">通道</span>
            <input type="search" className="field alert-q-field" id="cam-q-channel" autoComplete="off" value={draftQ.qChannel} onChange={(e) => setDraftQ((prev) => ({ ...prev, qChannel: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") applySearch(); }} />
          </label>
          <label className="cam-field-label">
            <span className="cam-field-label-name">名称</span>
            <input type="search" className="field alert-q-field" id="cam-q-name" autoComplete="off" value={draftQ.qName} onChange={(e) => setDraftQ((prev) => ({ ...prev, qName: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") applySearch(); }} />
          </label>
          <label className="cam-field-label">
            <span className="cam-field-label-name">分厂</span>
            <select className="field cam-filter-sel" id="cam-plant-filter" value={filters.plant} onChange={(e) => patchFilter("plant", e.target.value)}>
              <option value="全部">全部</option>
              {plants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
          <label className="cam-field-label">
            <span className="cam-field-label-name">状态</span>
            <select className="field cam-filter-sel" id="cam-status-filter" value={filters.status} onChange={(e) => patchFilter("status", e.target.value)}>
              {["全部", "在线", "离线"].map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <div className="camera-toolbar-actions">
            <button type="button" className="btn btn-primary alert-q-submit" data-cam-search onClick={applySearch}>搜索</button>
            <button type="button" className="btn btn-ghost alert-q-reset" data-cam-reset onClick={resetFilters}>重置</button>
            <button type="button" className="btn btn-ghost" data-cam-more aria-expanded={showMore} onClick={() => setMoreOpen(!showMore)}>{showMore ? "收起" : "更多条件"}</button>
            <button type="button" className="btn" data-cam-import onClick={() => setDialog({ kind: "import" })}>导入</button>
            <button type="button" className="btn" data-cam-export onClick={() => setDialog({ kind: "export" })}>导出</button>
            <button type="button" className="btn btn-primary" data-cam-add onClick={openCreate}>新增</button>
          </div>
        </div>
        <div className="filter-row alert-toolbar camera-toolbar camera-toolbar-more" hidden={!showMore}>
          <label className="cam-field-label">
            <span className="cam-field-label-name">监控分区</span>
            <select className="field cam-filter-sel" id="cam-area-filter" value={filters.area} onChange={(e) => patchFilter("area", e.target.value)}>
              <option value="全部">全部</option>
              {areas.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="cam-field-label">
            <span className="cam-field-label-name">设备类型</span>
            <select className="field cam-filter-sel" id="cam-form-filter" value={filters.form} onChange={(e) => patchFilter("form", e.target.value)}>
              <option value="全部">全部</option>
              {forms.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="cam-field-label">
            <span className="cam-field-label-name">IP</span>
            <input type="search" className="field alert-q-field" id="cam-q-ip" autoComplete="off" value={draftQ.qIp} onChange={(e) => setDraftQ((prev) => ({ ...prev, qIp: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") applySearch(); }} />
          </label>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>通道</th><th>名称</th><th>IP</th><th>NVR</th><th>类型</th><th>监控分区</th><th>分厂</th>
              <th>关联区域</th><th>状态</th><th>编码</th><th>协议</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            {!ready ? (
              <tr><td colSpan={12} className="empty">数据加载中…</td></tr>
            ) : rows.length ? rows.map((cam) => (
              <tr key={cam.id} className={cam.id === focusId ? "is-on" : ""} data-cam={cam.id}>
                <td className="mono">{cam.code}</td>
                <td>{cam.name}{cam.maintNote ? <span className="dot off"> {cam.maintNote}</span> : null}</td>
                <td className="mono">{cam.ip || "—"}</td>
                <td className="mono">{cam.nvrChannel ?? "—"}</td>
                <td>{cam.form || "—"}</td>
                <td>{cam.area || "—"}</td>
                <td>{plantName(data, cam.plant)}</td>
                <td>{zoneNameByCamId(data, cam.zone)}</td>
                <td><span className={`dot ${cam.online ? "ok" : "off"}`}>{cam.online ? "在线" : "离线"}</span></td>
                <td>{cam.codec || "—"}</td>
                <td>{cam.protocol || "—"}</td>
                <td>
                  <div className="table-actions">
                    <button type="button" className="btn" data-cam-view={cam.id} onClick={() => openView(cam)}>查看</button>
                    <button type="button" className="btn" data-cam-edit={cam.id} onClick={() => openEdit(cam)}>编辑</button>
                    <button type="button" className="btn" data-cam-alert={cam.id} onClick={() => openAlgo(cam)}>识别告警</button>
                    <button type="button" className="btn" data-cam-del={cam.id} onClick={() => setDialog({ kind: "delete", id: cam.id })}>删除</button>
                  </div>
                </td>
              </tr>
            )) : <tr><td colSpan={12} className="empty">没有符合条件的摄像头。</td></tr>}
          </tbody>
        </table>
      </div>
      <SysPager page={currentPage} totalPages={totalPages} totalRows={rowsAll.length} onPage={setPage} />

      {dialog?.kind === "view" && dialogCam ? (
        <Modal title={dialogTitle} okLabel="关闭" wide onClose={() => setDialog(null)}>
          <div className="camera-modal-view">
            <div className="white-card flush camera-view-card">
              <h3>通道档案</h3>
              <AlertFacts>
                <Fact label="通道编码">{dialogCam.code || dialogCam.id}</Fact>
                <Fact label="名称">{dialogCam.name}</Fact>
                <Fact label="IP">{dialogCam.ip || "—"}</Fact>
                <Fact label="NVR">{dialogCam.nvrChannel ?? "—"}</Fact>
                <Fact label="设备类型">{dialogCam.form || "—"}</Fact>
                <Fact label="协议">{dialogCam.protocol || "—"}</Fact>
                <Fact label="编码">{dialogCam.codec || "—"}</Fact>
                <Fact label="在线"><span className={`dot ${dialogCam.online ? "ok" : "off"}`}>{dialogCam.online ? "在线" : "离线"}</span></Fact>
                <Fact label="分厂">{plantName(data, dialogCam.plant)}</Fact>
                <Fact label="监控分区">{dialogCam.area || "—"}</Fact>
                <Fact label="关联区域">{zoneNameByCamId(data, dialogCam.zone)}</Fact>
                <Fact label="地图坐标">{dialogCam.x != null && dialogCam.y != null ? <span className="mono">{dialogCam.x}, {dialogCam.y}</span> : "—"}</Fact>
                <Fact label="维护备注" wide>{dialogCam.maintNote || "—"}</Fact>
              </AlertFacts>
              <p className="work-form-legend">识别告警</p>
              {(() => {
                const aiRows = cameraAiRows(data, dialogCam);
                return aiRows.length ? (
                  <div className="table-wrap camera-view-algo-table">
                    <table>
                      <thead><tr><th>告警</th><th>状态</th><th>置信度</th><th>检测区域</th><th>间隔</th></tr></thead>
                      <tbody>
                        {aiRows.map((row, idx) => (
                          <tr key={idx}>
                            <td>{row.label}</td>
                            <td><span className={`dot ${row.on ? "ok" : "off"}`}>{row.on ? "启用" : "停用"}</span></td>
                            <td className="num">{row.confidence}%</td>
                            <td>{row.roi}</td>
                            <td className="num">{row.interval}s</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="meta camera-view-algo-empty">未绑定识别告警</p>;
              })()}
            </div>
          </div>
        </Modal>
      ) : null}

      {dialog && (dialog.kind === "edit" || dialog.kind === "create") ? (
        <Modal title={dialogTitle} okLabel="保存" wide error={dialogError} onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <div className="camera-edit-modal">
            <div className="form-fields camera-modal-form">
              <h4 className="camera-modal-section-title span-2">通道与接入</h4>
              <label className="camera-modal-field"><span className="camera-modal-label">通道编码</span><input className="field" name="code" value={form.code || ""} onChange={(e) => setFormValue("code", e.target.value)} /></label>
              <label className="camera-modal-field"><span className="camera-modal-label">名称</span><input className="field" name="name" value={form.name || ""} onChange={(e) => setFormValue("name", e.target.value)} /></label>
              <label className="camera-modal-field"><span className="camera-modal-label">IP</span><input className="field" name="ip" value={form.ip || ""} onChange={(e) => setFormValue("ip", e.target.value)} /></label>
              <label className="camera-modal-field"><span className="camera-modal-label">NVR 通道</span><input className="field" name="nvrChannel" type="number" value={form.nvrChannel || ""} onChange={(e) => setFormValue("nvrChannel", e.target.value)} /></label>
              <label className="camera-modal-field"><span className="camera-modal-label">设备类型</span>
                <select className="field" name="form" value={form.form || CAM_FORMS[0]} onChange={(e) => setFormValue("form", e.target.value)}>{CAM_FORMS.map((name) => <option key={name}>{name}</option>)}</select>
              </label>
              <label className="camera-modal-field"><span className="camera-modal-label">协议</span>
                <select className="field" name="protocol" value={form.protocol || "RTSP"} onChange={(e) => setFormValue("protocol", e.target.value)}>{CAM_PROTOCOLS.map((name) => <option key={name}>{name}</option>)}</select>
              </label>
              <label className="camera-modal-field"><span className="camera-modal-label">编码格式</span>
                <select className="field" name="codec" value={form.codec || "H.265"} onChange={(e) => setFormValue("codec", e.target.value)}>{CAM_CODECS.map((name) => <option key={name}>{name}</option>)}</select>
              </label>
              <label className="camera-modal-field span-2"><span className="camera-modal-label">在线状态</span>
                <select className="field" name="online" value={form.online || "1"} onChange={(e) => setFormValue("online", e.target.value)}><option value="1">在线</option><option value="0">离线</option></select>
              </label>
              <h4 className="camera-modal-section-title span-2">位置与归属</h4>
              <label className="camera-modal-field"><span className="camera-modal-label">分厂</span>
                <select className="field" name="plant" value={form.plant || ""} onChange={(e) => setFormValue("plant", e.target.value)}>{plants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
              </label>
              <label className="camera-modal-field"><span className="camera-modal-label">监控分区</span>
                <select className="field" name="area" value={form.area || ""} onChange={(e) => setFormValue("area", e.target.value)}>{areas.map((name) => <option key={name}>{name}</option>)}</select>
              </label>
              <label className="camera-modal-field"><span className="camera-modal-label">关联区域</span>
                <select className="field" name="zone" value={form.zone || ""} onChange={(e) => setFormValue("zone", e.target.value)}>
                  <option value="">—</option>
                  {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.mapLabel || zone.name}</option>)}
                </select>
              </label>
              <label className="camera-modal-field span-2"><span className="camera-modal-label">维护备注</span><input className="field" name="maintNote" value={form.maintNote || ""} onChange={(e) => setFormValue("maintNote", e.target.value)} /></label>
            </div>
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "algo" && dialogCam ? (
        <Modal title={dialogTitle} okLabel="保存" wide extraClass="algo-modal" onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <div className="table-wrap cam-algo-table-wrap">
            <table className="cam-algo-table">
              <thead><tr><th>告警</th><th>状态</th><th>告警规则</th><th>置信度</th><th>检测区域</th><th>间隔(秒)</th></tr></thead>
              <tbody>
                {aiAlgosByEventName(data).flatMap(({ eventName, algos }) => algos.map((algo, idx) => {
                  const draft = algoDraft[algo.id];
                  if (!draft) return null;
                  const locked = algo.enabled === false;
                  const disabled = locked || draft.status !== "启用";
                  return (
                    <tr key={algo.id} className={`cam-algo-row${locked ? " is-locked" : ""}`} data-algo-id={algo.id}>
                      <td className={`cam-algo-name${idx > 0 ? " cam-algo-name--child" : ""}`}>
                        {idx === 0 ? <strong>{eventName}</strong> : null}
                        <div className="cam-algo-sub">{algo.name}<span className="meta"> · {algo.code}{locked ? " · 模型已停用" : ""}</span></div>
                      </td>
                      <td>
                        <select className="field field-compact" name={`st-${algo.id}`} disabled={locked} value={draft.status} onChange={(e) => patchAlgo(algo.id, "status", e.target.value)}>
                          {CAM_ALGO_ROW_STATUS.map((name) => <option key={name}>{name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="field field-compact" name={`strat-${algo.id}`} disabled={disabled} value={draft.strategy} onChange={(e) => patchAlgo(algo.id, "strategy", e.target.value)}>
                          {STRATEGIES.map((name) => <option key={name}>{name}</option>)}
                        </select>
                      </td>
                      <td><input className="field field-compact" name={`conf-${algo.id}`} type="number" min={1} max={99} disabled={disabled} value={draft.confidence} onChange={(e) => patchAlgo(algo.id, "confidence", e.target.value)} /></td>
                      <td>
                        <select className="field field-compact" name={`roi-${algo.id}`} disabled={disabled} value={draft.roi} onChange={(e) => patchAlgo(algo.id, "roi", e.target.value)}>
                          {AI_ROI_OPTS.map((name) => <option key={name}>{name}</option>)}
                        </select>
                      </td>
                      <td><input className="field field-compact" name={`int-${algo.id}`} type="number" min={5} max={600} disabled={disabled} value={draft.interval} onChange={(e) => patchAlgo(algo.id, "interval", e.target.value)} /></td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "delete" && dialogCam ? (
        <Modal title={dialogTitle} okLabel="删除" onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <p>确认删除 <strong>{dialogCam.name}</strong>（{dialogCam.code}）？演示数据将从当前列表移除。</p>
        </Modal>
      ) : null}

      {dialog?.kind === "import" ? (
        <Modal title={dialogTitle} okLabel="导入" onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <p className="meta">按模板导入通道：通道编码、名称、IP、NVR 通道、设备类型、监控分区、分厂、协议、编码格式。</p>
          <p className="meta">原型不解析文件，确认后提示对接视频平台批量同步。</p>
        </Modal>
      ) : null}

      {dialog?.kind === "export" ? (
        <Modal title={dialogTitle} okLabel="导出" onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <p className="meta">导出当前筛选结果 {rowsAll.length} 条（CSV / Excel 模板）。</p>
        </Modal>
      ) : null}
    </main>
  );
}
