import { listPagerPageNums } from "@/lib/format";

interface Props {
  page: number;
  totalPages: number;
  totalRows: number;
  onPage: (page: number) => void;
}

/** app.js listPagerHtml 的 React 版，复用 ant-pagination 样式 */
export function SysPager({ page, totalPages, totalRows, onPage }: Props) {
  const nums = listPagerPageNums(page, totalPages);
  const prevDisabled = page <= 1;
  const nextDisabled = page >= totalPages;

  return (
    <div className="ant-pagination-wrap">
      <span className="ant-pagination-total-text">共 {totalRows} 条</span>
      <ul className="ant-pagination" role="navigation" aria-label="分页">
        <li className={`ant-pagination-prev${prevDisabled ? " ant-pagination-disabled" : ""}`}>
          <button
            type="button"
            className="ant-pagination-item-link"
            data-page="prev"
            disabled={prevDisabled}
            aria-label="上一页"
            onClick={() => onPage(page - 1)}
          >
            <span className="ant-pagination-item-link-icon" aria-hidden="true">‹</span>
          </button>
        </li>
        {nums.map((num, index) =>
          num === "ellipsis" ? (
            <li key={`e-${index}`} className="ant-pagination-item ant-pagination-item-ellipsis" aria-hidden="true">
              <span className="ant-pagination-item-ellipsis">•••</span>
            </li>
          ) : (
            <li
              key={num}
              className={`ant-pagination-item${num === page ? " ant-pagination-item-active" : ""}`}
              title={String(num)}
            >
              <button type="button" className="ant-pagination-item-link" data-page-num={num} onClick={() => onPage(num)}>
                {num}
              </button>
            </li>
          ),
        )}
        <li className={`ant-pagination-next${nextDisabled ? " ant-pagination-disabled" : ""}`}>
          <button
            type="button"
            className="ant-pagination-item-link"
            data-page="next"
            disabled={nextDisabled}
            aria-label="下一页"
            onClick={() => onPage(page + 1)}
          >
            <span className="ant-pagination-item-link-icon" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
    </div>
  );
}
