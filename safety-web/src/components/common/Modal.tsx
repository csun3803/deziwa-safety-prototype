import { type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** 返回 false 时保持弹窗打开（用于表单校验失败） */
  onConfirm?: () => boolean | void;
  okLabel?: string;
  wide?: boolean;
  dismissOnly?: boolean;
  error?: string;
  /** 附加在 .modal 上的类名，例如 work-modal */
  extraClass?: string;
  /** 头部右侧操作区，例如 channel modal 的「查看」按钮 */
  headerExtra?: ReactNode;
  /** 确认按钮左侧的附加操作，例如审批弹窗的「驳回」 */
  footerExtra?: ReactNode;
}

const DISMISS_LABELS = new Set(["关闭", "知道了"]);

/**
 * 与 app.js openAlertDialog 生成完全相同的 DOM 结构，
 * 但内容由 React 渲染、事件由回调驱动。
 */
export function Modal({
  title,
  children,
  onClose,
  onConfirm,
  okLabel = "确认",
  wide = false,
  dismissOnly,
  error = "",
  extraClass = "",
  headerExtra,
  footerExtra,
}: Props) {
  const dismiss = dismissOnly ?? DISMISS_LABELS.has(okLabel);

  function submit() {
    if (!onConfirm) {
      onClose();
      return;
    }
    if (onConfirm() !== false) onClose();
  }

  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal${wide ? " is-wide" : ""}${extraClass ? ` ${extraClass}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <header className={`modal-head${headerExtra ? " modal-head--actions" : ""}`}>
          <h3 id="modal-title">{title}</h3>
          {headerExtra}
        </header>
        <div className="modal-body">{children}</div>
        <p className="modal-err" id="modal-err" hidden={!error}>{error}</p>
        <footer className={`modal-foot${dismiss ? " modal-foot--dismiss" : ""}`}>
          {dismiss ? null : (
            <button type="button" className="btn" data-modal-cancel onClick={onClose}>取消</button>
          )}
          {footerExtra}
          <button
            type="button"
            className={`btn${dismiss ? "" : " btn-primary"}`}
            data-modal-ok
            onClick={submit}
          >
            {okLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
