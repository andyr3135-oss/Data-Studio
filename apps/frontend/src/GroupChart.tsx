import { useEffect, useState } from "react";
import { api, num, type Workspace, type T } from "./lib";

type Category = { name: string; count: number; mean: number; sum: number };
type Response = { rev: number; excluded: number; groups: Category[] };
type Metric = "count" | "sum" | "mean";
type Period = "value" | "day" | "month" | "year";
type Selection = {
  group: number;
  measure: number;
  period: Period;
  rev: number;
};
export type ChartLoader = (
  path: string,
  selection: Selection,
) => Promise<Response>;

export function GroupChart({
  w,
  measure,
  t,
  load = api,
}: {
  w: Workspace;
  measure: number;
  t: T;
  load?: ChartLoader;
}) {
  const choices = w.quality.columns
    .map((c, i) => ({ ...c, i }))
    .filter(
      (c) => c.i !== measure && ["date", "category", "text"].includes(c.kind),
    );
  const [open, toggle] = useState(false);
  const [group, setGroup] = useState(
    choices.find((c) => c.kind === "category")?.i ?? choices[0]?.i ?? -1,
  );
  const [period, setPeriod] = useState<Period>("month");
  const [metric, setMetric] = useState<Metric>("mean");
  const [page, setPage] = useState(0);
  const [reply, setReply] = useState<Response | null>(null);
  const [failure, setFailure] = useState("");
  const calendar = w.quality.columns[group]?.kind === "date";
  const unit = calendar ? period : "value";
  const reset = () => {
    setReply(null);
    setFailure("");
    setPage(0);
  };
  useEffect(() => {
    if (!open || group < 0) return;
    let active = true;
    load("projects/" + w.id + "/overview", {
      group,
      measure,
      period: unit,
      rev: w.head,
    })
      .then((v) => {
        if (!active) return;
        if (v.rev !== w.head) throw Error("stale");
        setReply(v);
      })
      .catch((e) => {
        if (active) setFailure(e.message || "invalid");
      });
    return () => {
      active = false;
    };
  }, [open, w.id, w.head, group, measure, unit, load]);
  if (!choices.length) return null;
  const names = {
    mean: t("평균", "Mean"),
    sum: t("합계", "Sum"),
    count: t("유효 건수", "Valid count"),
  };
  return (
    <div className="breakdown">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          reset();
          toggle(!open);
        }}
      >
        {open
          ? t("비교 차트 접기", "Hide comparison")
          : t("항목별 비교 차트", "Compare by group")}
      </button>
      {open && (
        <div className="chartBody">
          <div className="row wrap">
            <label>
              {t("묶을 기준", "Group by")}
              <select
                value={group}
                onChange={(e) => {
                  reset();
                  setGroup(+e.target.value);
                }}
              >
                {choices.map((c) => (
                  <option value={c.i} key={c.i}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {calendar && (
              <label>
                {t("기간", "Period")}
                <select
                  value={period}
                  onChange={(e) => {
                    reset();
                    setPeriod(e.target.value as Period);
                  }}
                >
                  <option value="day">{t("일별", "Daily")}</option>
                  <option value="month">{t("월별", "Monthly")}</option>
                  <option value="year">{t("연도별", "Yearly")}</option>
                </select>
              </label>
            )}
            <label>
              {t("계산", "Measure")}
              <select
                value={metric}
                onChange={(e) => {
                  setPage(0);
                  setMetric(e.target.value as Metric);
                }}
              >
                {(["mean", "sum", "count"] as const).map((key) => (
                  <option value={key} key={key}>
                    {names[key]}
                  </option>
                ))}
              </select>
            </label>
            <strong>
              {w.cols[measure]} · {names[metric]}
            </strong>
          </div>
          {failure ? (
            <p role="alert">
              {failure === "groups"
                ? t(
                    "그룹이 366개를 넘습니다. 더 넓은 기간이나 다른 열을 선택하세요.",
                    "Over 366 groups. Choose a wider interval or a different column.",
                  )
                : failure === "stale"
                  ? t(
                      "작업표를 다시 열어 최신 값을 확인하세요.",
                      "Reopen the sheet to see the current values.",
                    )
                  : t(
                      "자료와 서버 버전을 확인하세요.",
                      "Check the input and server version.",
                    )}
            </p>
          ) : !reply ? (
            <small role="status">
              {t("전체 표를 계산하는 중…", "Reading the full table…")}
            </small>
          ) : (
            <GroupBars
              {...{ t, metric, reply, calendar, page, setPage }}
              title={names[metric]}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function GroupBars({
  t,
  metric,
  reply,
  calendar,
  page,
  setPage,
  title,
}: {
  t: T;
  metric: Metric;
  reply: Response;
  calendar: boolean;
  page: number;
  setPage: (n: number) => void;
  title: string;
}) {
  const rows = [...reply.groups];
  if (!calendar) rows.sort((a, b) => b[metric] - a[metric]);
  if (!rows.length)
    return (
      <p>
        {t("비교할 유효한 행이 없습니다.", "No valid rows to compare.")} ·{" "}
        {t("제외", "Excluded")} {num(reply.excluded)}
      </p>
    );
  const values = rows.map((r) => r[metric]);
  const hi = Math.max(...values),
    lo = Math.min(...values);
  const start = Math.min(0, lo),
    end = Math.max(0, hi);
  const x = (v: number) =>
    end === start ? 0 : 100 * ((v - start) / (end - start));
  const highest = rows.filter((r) => r[metric] === hi);
  const count = rows.reduce((n, r) => n + r.count, 0);
  const pages = Math.ceil(rows.length / 10);
  return (
    <>
      <p role="status">
        {rows.length === 1
          ? t(
              "한 그룹만 있습니다. 다른 기준을 선택해 비교하세요.",
              "One group. Choose another dimension for a comparison.",
            )
          : highest.length === rows.length
            ? t("모든 그룹의 값이 같습니다.", "All groups have the same value.")
            : highest.length === 1
              ? t(
                  `‘${highest[0].name}’의 ${title} 값이 ${num(hi)}로 가장 높습니다.`,
                  `“${highest[0].name}” has the highest value at ${num(hi)}.`,
                )
              : t(
                  `${highest.length}개 그룹이 최댓값 ${num(hi)}로 같습니다.`,
                  `${highest.length} groups share the maximum of ${num(hi)}.`,
                )}
      </p>
      <small>
        {t(
          `전체 ${rows.length}개 그룹 · 유효 ${num(count)}행 · 제외 ${num(reply.excluded)}행`,
          `${rows.length} groups · ${num(count)} valid rows · ${num(reply.excluded)} excluded`,
        )}
      </small>
      <div className="groupRows">
        {rows.slice(page * 10, page * 10 + 10).map((r) => (
          <div className="groupLine" key={r.name}>
            <span>{r.name}</span>
            <span className="groupMeter" aria-hidden="true">
              <i
                style={{
                  left: x(Math.min(r[metric], 0)) + "%",
                  width: Math.abs(x(r[metric]) - x(0)) + "%",
                  background: r[metric] < 0 ? "var(--amber)" : "var(--accent)",
                }}
              />
              <b style={{ left: x(0) + "%" }} />
            </span>
            <span>
              <strong>{num(r[metric])}</strong>
              {metric !== "count" && <small> · n={num(r.count)}</small>}
            </span>
          </div>
        ))}
      </div>
      {pages > 1 && (
        <div className="row">
          <button
            type="button"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            {t("이전 그룹", "Previous groups")}
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t("다음 그룹", "Next groups")}
          </button>
        </div>
      )}
      <small>
        {t(
          "선택한 열의 유효한 숫자만 포함합니다. 그룹 이름이나 날짜가 비어 있거나 형식이 잘못된 행은 제외합니다.",
          "Only valid numbers in the selected column count. Rows with missing group names or invalid dates are excluded.",
        )}
      </small>
    </>
  );
}
