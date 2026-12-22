import { useEffect, useState } from "react";
import {
  Plus,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  Search,
  MoreHorizontal,
  ChartColumn,
  TriangleAlert,
  Pin,
  Copy,
  CheckCircle2,
  ArrowRight,
  Settings2,
} from "lucide-react";
import { kinds, ops, num, type Workspace, type Query, type T } from "./lib";

export function Grid({
  w,
  t,
  query,
  load,
  edit,
  busy,
  focus,
  setFocus,
  go,
  prep,
}: {
  w: Workspace;
  t: T;
  query: Query;
  load: (q: Query) => void;
  edit: (kind: string, data?: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  focus: number;
  setFocus: (i: number) => void;
  go: (page: string) => void;
  prep: boolean;
}) {
  const [q, setQ] = useState(query.q),
    [pin, setPin] = useState(-1),
    [selected, select] = useState(-1);
  const cols = w.quality.columns,
    c = cols[focus] ?? cols[0],
    o = ops(t);
  const [end, range] = useState<[number, number] | null>(null);
  const [operand, right] = useState(0),
    [operator, operatorSet] = useState("+");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    setQ(query.q);
    select(-1);
    range(null);
  }, [query]);
  const ask = (k: string) => {
    const title = o[k] ?? k;
    if (k === "rename" || k === "addCol") {
      const value = prompt(title, k === "rename" ? c.name : "");
      if (value) void edit(k, { value });
    } else if (k === "replace") {
      const find = prompt(t("찾을 값 (셀 전체)", "Exact value to find"));
      if (!find) return;
      const value = prompt(t("변경할 값", "Replace with"));
      if (value !== null && confirm(c.name + " · " + find + " → " + value))
        void edit(k, { value, find });
    } else if (k === "addRow") void edit(k);
    else if (
      confirm(
        title +
          " · " +
          (k === "dropRow"
            ? "#" + (selected + 1)
            : k === "dedup"
              ? w.name
              : c.name) +
          "\n" +
          t(
            "작업표 전체에 적용합니다. 원본은 보존됩니다.",
            "Applies to the full working table. The source is preserved.",
          ),
      )
    )
      void edit(k, { row: k === "dropRow" ? selected : 0 });
  };
  const copy = async (row: boolean) => {
    const values = row
      ? w.rows
          .find((r) => r[0] === selected)?.[1]
          .map(copySafe)
          .join("\t")
      : w.rows.map((r) => copySafe(r[1][focus])).join("\n");
    if (values !== undefined) {
      try {
        await navigator.clipboard.writeText(values);
        setMsg(t("복사했습니다", "Copied"));
      } catch {
        setMsg(t("클립보드 권한이 필요합니다", "Clipboard permission needed"));
      }
      setTimeout(() => setMsg(""), 1800);
    }
  };
  const order = w.cols
    .map((_, i) => i)
    .sort((a, b) => Number(b === pin) - Number(a === pin));
  const ql = w.quality;
  const first = w.rows.findIndex((a) => a[0] === selected);
  const between = (n: number, l: number, h: number) =>
    n >= Math.min(l, h) && n <= Math.max(l, h);
  const inside = (j: number, i: number) =>
    end &&
    first >= 0 &&
    between(j, first, end[0]) &&
    between(order.indexOf(i), order.indexOf(focus), order.indexOf(end[1]));
  const block = end
    ? w.rows.flatMap(([, row], j) =>
        order.filter((i) => inside(j, i)).map((i) => row[i]),
      )
    : [];
  const numbers = block
    .filter((x) => x.trim() && Number.isFinite(Number(x)))
    .map(Number);
  const sum = numbers.reduce((a, b) => a + b, 0);
  const copySafe = (v: string) => {
    const clean = v.replace(/[\n\r\t]/g, " ");
    return /^[=+@-]/.test(clean.trim()) && !Number.isFinite(+clean)
      ? "'" + clean
      : clean;
  };

  return (
    <div className="gridLayout" inert={busy} aria-busy={busy}>
      <div className="panel gridPane">
        <div className="toolbar row wrap">
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              load({ ...query, q, page: 0 });
            }}
          >
            <Search />
            <input
              aria-label={t("전체 검색", "Find rows")}
              placeholder={t("행 검색 후 Enter", "Find rows · Enter")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
          <button
            title={t("실행 취소", "Undo")}
            disabled={!w.parent}
            onClick={() => edit("undo")}
          >
            <Undo2 />
          </button>
          <button
            title={t("다시 실행", "Redo")}
            disabled={!w.canRedo}
            onClick={() => edit("redo")}
          >
            <Redo2 />
          </button>
          <div className="spacer" />
          <button onClick={() => ask("addRow")}>
            <Plus />
            {o.addRow}
          </button>
          <button onClick={() => ask("addCol")}>
            <Plus />
            {o.addCol}
          </button>
          <details className="menu">
            <summary aria-label={t("편집 메뉴", "Edit menu")}>
              <MoreHorizontal />
            </summary>
            <div className="pop">
              {["rename", "replace", "dropCol", "dropRow"].map((k) => (
                <button
                  key={k}
                  disabled={k === "dropRow" && selected < 0}
                  onClick={() => ask(k)}
                >
                  {o[k]}
                </button>
              ))}
              <button disabled={selected < 0} onClick={() => copy(true)}>
                <Copy />
                {t("행 복사", "Copy row")}
              </button>
              <button onClick={() => copy(false)}>
                <Copy />
                {t("현재 페이지 열 복사", "Copy column on page")}
              </button>
              <button onClick={() => setPin(pin === focus ? -1 : focus)}>
                <Pin />
                {t("열 고정 전환", "Toggle pin")}
              </button>
            </div>
          </details>
        </div>
        <div className="gridScroll">
          <table className="dataTable">
            <thead>
              <tr>
                <th>#</th>
                {order.map((i) => (
                  <th
                    key={i}
                    className={
                      (i === pin ? "pinned " : "") +
                      (i === focus ? "active" : "")
                    }
                  >
                    <div className="row">
                      <button onClick={() => setFocus(i)}>
                        <span className="type">
                          {
                            (
                              {
                                number: "#",
                                category: "≡",
                                date: "◷",
                                text: "Aa",
                              } as Record<string, string>
                            )[cols[i].kind]
                          }
                        </span>
                        {w.cols[i]}
                      </button>
                      <button
                        title={t("정렬", "Sort")}
                        onClick={() => {
                          setFocus(i);
                          load({
                            ...query,
                            sort: i,
                            page: 0,
                            desc: query.sort === i && !query.desc,
                          });
                        }}
                      >
                        {query.sort !== i ? (
                          <ArrowUpDown />
                        ) : query.desc ? (
                          <ArrowDown />
                        ) : (
                          <ArrowUp />
                        )}
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {w.rows.map(([r, row], j) => (
                <tr key={r}>
                  <td>
                    <button onClick={() => select(r)}>{r + 1}</button>
                  </td>
                  {order.map((i) => (
                    <td
                      key={i}
                      className={[
                        i === pin ? "pinned" : "",
                        i === focus ? "column" : "",
                        inside(j, i) ? "inRange" : "",
                        !row[i].trim() ? "blank" : "",
                      ].join(" ")}
                    >
                      <input
                        key={row[i] + "-" + r + "-" + i}
                        aria-label={w.cols[i] + " " + (r + 1)}
                        className={cols[i].kind}
                        defaultValue={row[i]}
                        placeholder="—"
                        onMouseDown={(e) => {
                          if (e.shiftKey && first >= 0) {
                            e.preventDefault();
                            range([j, i]);
                          } else range(null);
                        }}
                        onFocus={() => {
                          range(null);
                          setFocus(i);
                          select(r);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.currentTarget.value = row[i];
                            e.currentTarget.blur();
                          } else if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const value = e.currentTarget.value;
                          if (value !== row[i]) {
                            e.currentTarget.value = row[i];
                            void edit("edit", { row: r, col: i, value });
                          }
                        }}
                        onPaste={(e) => {
                          const value = e.clipboardData.getData("text/plain");
                          if (value.includes("\t") || value.includes("\n")) {
                            e.preventDefault();
                            if (query.q || query.sort >= 0) {
                              alert(
                                t(
                                  "검색·정렬을 초기화하세요.",
                                  "Clear search and sort.",
                                ),
                              );
                              return;
                            }
                            if (
                              confirm(
                                t(
                                  "여러 셀에 붙여넣을까요?",
                                  "Paste into multiple cells?",
                                ),
                              )
                            )
                              void edit("paste", { row: r, col: i, value });
                          }
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!w.total && (
            <p className="pad">
              {t("표시할 행이 없습니다.", "No rows found.")}
            </p>
          )}
        </div>
        <div className="row foot wrap">
          <span>
            {block.length
              ? t("선택 ", "Selected ") +
                block.length +
                " · " +
                t("합계 ", "Sum ") +
                num(sum) +
                " · " +
                t("평균 ", "Avg ") +
                num(sum / numbers.length)
              : msg ||
                num(w.total) +
                  " " +
                  t("행", "rows") +
                  " · " +
                  w.cols.length +
                  " " +
                  t("열", "columns")}
          </span>
          {(query.q || query.sort >= 0) && (
            <button
              onClick={() => load({ q: "", page: 0, sort: -1, desc: false })}
            >
              {t("초기화", "Reset")}
            </button>
          )}
          <div className="spacer" />
          <button
            aria-label={t("이전", "Previous")}
            disabled={!w.page}
            onClick={() => load({ ...query, page: w.page - 1 })}
          >
            <ChevronLeft />
          </button>
          {w.page + 1} / {Math.max(1, Math.ceil(w.total / 80))}
          <button
            aria-label={t("다음", "Next")}
            disabled={(w.page + 1) * 80 >= w.total}
            onClick={() => load({ ...query, page: w.page + 1 })}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <aside className="panel inspector">
        <h3>
          <Settings2 />
          {prep ? t("전처리", "Preparation") : t("데이터 진단", "Data health")}
        </h3>
        <div className="health">
          <div className="row between">
            <span>
              {ql.missing + ql.duplicates ? (
                <TriangleAlert />
              ) : (
                <CheckCircle2 />
              )}{" "}
              {t("결측 셀", "Missing cells")}
            </span>
            <b>{num(ql.missing)}</b>
          </div>
          <div className="row between">
            {t("중복 행", "Duplicate rows")}
            <b>{num(ql.duplicates)}</b>
          </div>
          {ql.duplicates > 0 && (
            <button onClick={() => ask("dedup")}>{o.dedup}</button>
          )}
        </div>
        <label>
          {t("선택한 열", "Selected column")}
          <select value={focus} onChange={(e) => setFocus(+e.target.value)}>
            {cols.map((v, i) => (
              <option key={i} value={i}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("열 유형", "Column type")}
          <select
            value={w.types?.[focus] || "auto"}
            onChange={(e) => edit("type", { value: e.target.value })}
          >
            <option value="auto">{t("자동 감지", "Auto")}</option>
            {Object.entries(kinds(t)).map(([key, v]) => (
              <option key={key} value={key}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <dl>
          {[
            [t("유형", "Type"), kinds(t)[c.kind]],
            [t("고유값", "Unique"), num(c.unique)],
            [
              t("빈 셀", "Missing"),
              num(c.missing) +
                " (" +
                num((c.missing / Math.max(1, ql.count)) * 100) +
                "%)",
            ],
            [t("형식 불일치", "Type conflicts"), num(c.bad)],
            [t("이상치 후보", "IQR flags"), num(c.outliers)],
            [t("평균", "Mean"), num(c.mean)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {c.unique === 1 && (
          <small>
            {t("한 값만 있는 상수 열입니다.", "This column is constant.")}
          </small>
        )}
        {c.missing > 0 && (
          <p className="hint">
            {t(
              "빈 셀이 있습니다. 분포를 확인하고 처리 방법을 선택하세요.",
              "Review missing values before choosing a treatment.",
            )}
          </p>
        )}
        {(prep || c.missing > 0) && (
          <div className="stack">
            {[
              ...(c.missing
                ? [
                    "remove",
                    "mode",
                    ...(c.kind === "number" ? ["mean", "median"] : []),
                  ]
                : []),
              ...(prep && c.kind === "number"
                ? ["scale", "normalize", "log"]
                : []),
              ...(prep ? ["replace"] : []),
            ].map((k) => (
              <button key={k} onClick={() => ask(k)}>
                {o[k]}
              </button>
            ))}
          </div>
        )}
        {prep && (
          <details>
            <summary>{o.calculate}</summary>
            <div className="stack calc">
              <b>{c.name}</b>
              <label>
                {t("연산", "Operation")}
                <select
                  value={operator}
                  onChange={(e) => operatorSet(e.target.value)}
                >
                  {["+", "-", "*", "/"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("두 번째 열", "Second column")}
                <select
                  value={operand}
                  onChange={(e) => right(+e.target.value)}
                >
                  {cols.map((v, i) => (
                    <option key={i} value={i}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!cols[operand]}
                onClick={() => {
                  const value = prompt(
                    o.calculate,
                    c.name + " " + operator + " " + cols[operand].name,
                  );
                  if (value)
                    void edit("calculate", {
                      value,
                      row: operand,
                      find: operator,
                    });
                }}
              >
                {o.calculate}
              </button>
            </div>
          </details>
        )}
        <small>
          {t(
            "첫 셀을 누른 뒤 Shift + 클릭으로 범위 통계를 확인하세요.",
            "Shift + click a second cell to summarize a range.",
          )}
        </small>
        <button className="primary" onClick={() => go("analysis")}>
          <ChartColumn />
          {t("분석하기", "Analyze")}
          <ArrowRight />
        </button>
      </aside>
    </div>
  );
}
