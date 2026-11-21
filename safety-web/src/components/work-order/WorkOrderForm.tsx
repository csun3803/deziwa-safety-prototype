import { MultiSelectChecks } from "@/components/common/MultiSelectChecks";
import { workLevelLabel, workTypeById } from "@/lib/archive";
import { workTypeLevels } from "@/lib/configCenter";
import {
  workExtras,
  workHotPeopleSelectOptions,
  workOrgOptions,
  workPeopleOptions,
  workPeopleSelectOptions,
  type WorkOrderFormState,
} from "@/lib/workOrders";
import type { SafetyData, WorkOrder, WorkType } from "@/types/safety";

interface Props {
  data: SafetyData | null;
  item: WorkOrder;
  form: WorkOrderFormState;
  onChange: (next: WorkOrderFormState) => void;
  /** 只回写本次改动，避免弹窗里连续填写时用过期 form 覆盖 */
  onPatch?: (fields: Partial<WorkOrderFormState>) => void;
}

/** app.js workOrderFormHtml + bindWorkOrderFormSync 的 React 受控版 */
export function WorkOrderForm({ data, item, form, onChange, onPatch }: Props) {
  const types = (data?.workTypes || []).filter((row) => row.enabled || row.id === item.typeId);
  const type = workTypeById(data, form.typeId) || workTypeById(data, item.typeId);
  const extras = workExtras(type);
  const levels = workTypeLevels(type ?? ({} as WorkType));
  const zoneIds = type?.zoneIds?.length ? type.zoneIds : (data?.zones || []).map((z) => z.id);
  const people = workPeopleOptions(data);
  const orgs = workOrgOptions(data);

  function patch(fields: Partial<WorkOrderFormState>) {
    if (onPatch) onPatch(fields);
    else onChange({ ...form, ...fields });
  }
  function changeType(typeId: string) {
    const nextType = workTypeById(data, typeId);
    const nextLevels = workTypeLevels(nextType ?? ({} as WorkType));
    const keep = Number(form.level);
    const level = nextLevels.includes(keep)
      ? keep
      : (nextLevels.includes(Number(nextType?.level)) ? Number(nextType?.level) : (nextLevels[0] || 1));
    patch({ typeId, level });
  }

  const personOptions = () => (
    <>
      <option value="">请选择</option>
      {people.map((row) => (
        <option key={row.name} value={row.name}>{`${row.name}${row.job ? ` · ${row.job}` : ""}`}</option>
      ))}
    </>
  );

  return (
    <div className="work-order-form">
      <p className="work-form-legend">作业安排</p>
      <div className="work-info-grid">
        <label>作业类型
          <select id="wo-type" className="field" value={form.typeId} onChange={(e) => changeType(e.currentTarget.value)}>
            {types.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        <label>作业等级
          <select id="wo-level" className="field" value={String(form.level)} data-keep={String(item.level ?? "")}
            onChange={(e) => patch({ level: Number(e.currentTarget.value) })}>
            {levels.map((n) => <option key={n} value={n}>{workLevelLabel(n)}</option>)}
          </select>
        </label>
        <label>作业区域
          <select id="wo-zone" className="field" value={form.zoneId} onChange={(e) => patch({ zoneId: e.currentTarget.value })}>
            <option value="">请选择</option>
            {zoneIds.map((id) => (
              <option key={id} value={id}>{(data?.zones || []).find((z) => z.id === id)?.name || id}</option>
            ))}
          </select>
        </label>
        <label>申请单位
          <select id="wo-org" className="field" value={form.applyOrg} onChange={(e) => patch({ applyOrg: e.currentTarget.value })}>
            {orgs.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label>申请人
          <select id="wo-applicant" className="field" value={form.applicant} onChange={(e) => patch({ applicant: e.currentTarget.value })}>
            {personOptions()}
          </select>
        </label>
        <label>作业负责人
          <select id="wo-supervisor" className="field" value={form.supervisor} onChange={(e) => patch({ supervisor: e.currentTarget.value })}>
            {personOptions()}
          </select>
        </label>
        <label>开始时间
          <input id="wo-start" className="field" value={form.start} autoComplete="off" onChange={(e) => patch({ start: e.currentTarget.value })} />
        </label>
        <label>结束时间
          <input id="wo-end" className="field" value={form.end} autoComplete="off" onChange={(e) => patch({ end: e.currentTarget.value })} />
        </label>
        <label id="wo-height-wrap" hidden={!extras.heightRequired}>作业高度
          <input id="wo-height" className="field" value={form.height} placeholder="如 20m" autoComplete="off"
            onChange={(e) => patch({ height: e.currentTarget.value })} />
        </label>
        <label id="wo-hot-spot-wrap" className="span-all" hidden={!extras.hotWorker}>动火设施/部位
          <input id="wo-hot-spot" className="field" value={form.hotSpot}
            placeholder="如 2#储罐人孔法兰、配电间东侧电缆桥架" autoComplete="off"
            onChange={(e) => patch({ hotSpot: e.currentTarget.value })} />
        </label>
        <label className="span-all">作业内容
          <textarea id="wo-content" className="field" rows={2} placeholder="简述作业范围、对象与方式"
            value={form.content} onChange={(e) => patch({ content: e.currentTarget.value })} />
        </label>
      </div>
      <p className="work-form-legend">作业人员</p>
      <div className="work-info-grid">
        <div className="span-all wo-people-field">
          <span className="wo-people-label">作业人</span>
          <MultiSelectChecks
            id="wo-worker-select"
            value={form.workers}
            options={workPeopleSelectOptions(data)}
            placeholder="搜索并选择作业人"
            notFound="无匹配人员"
            onChange={(workers) => patch({ workers })}
          />
        </div>
        <div className="span-all wo-people-field" id="wo-hot-wrap" hidden={!extras.hotWorker}>
          <span className="wo-people-label">动火人</span>
          <MultiSelectChecks
            id="wo-hot-select"
            value={form.hotWorkers}
            options={workHotPeopleSelectOptions(data)}
            placeholder="搜索并选择动火人"
            notFound="无匹配人员"
            onChange={(hotWorkers) => patch({ hotWorkers })}
          />
        </div>
      </div>
    </div>
  );
}

