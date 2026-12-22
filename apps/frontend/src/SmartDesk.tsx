import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  Download,
  FileUp,
  ListChecks,
  Sparkles,
  Table2,
} from "lucide-react";
import {
  api,
  errors,
  methods,
  num,
  save,
  type Project,
  type Result,
  type T,
  type Workspace,
} from "./lib";
import type { Source } from "./SmartLink";
import {
  measures,
  monthlyFindings,
  reportFindings,
  tableFindings,
  type Finding,
  type Scan,
} from "./smartFindings";

type Props = {
  t: T;
  initial: Source;
  w: Workspace | null;
  list: Project[];
  focus: number;
  back: () => void;
  go: (destination: string) => void;
  chooseProject: (id: number) => void;
  showResult: (record: Result) => void;
  viewColumn: (index: number, destination: string) => void;
  recommend: (index: number, method: string, y?: number) => void;
};

type Model = { localAI?: boolean; koreanModel?: boolean };
type Answer = { meaning: string; next: string; signal: string };

function resultTitle(t: T, record: Result) {
  return `#${record.id} · ${methods(t)[record.result.spec.method]} · v${record.revision} · ${record.result.engine}`;
}
function sourceTitle(t: T, source: Source, w: Workspace | null) {
  if (source.kind === "monthly")
    return [
      source.audience === "executive"
        ? t("월간 증설 검토", "Monthly investments")
        : t("월별 운영 보고서", "Monthly operations"),
      source.rows.at(-1)!.month === source.rows[0].month
        ? source.rows[0].month
        : source.rows.at(-1)!.month + " – " + source.rows[0].month,
      source.engine,
      source.example ? t("합성 예제 포함", "Includes synthetic data") : "",
    ]
      .filter(Boolean)
      .join(" · ");
  if (source.kind === "result")
    return (
      resultTitle(t, source.record) +
      (source.audience === "executive"
        ? t(" · 경영진 요약", " · Executive summary")
        : source.audience === "engineering"
          ? t(" · 엔지니어 상세", " · Engineering detail")
          : "")
    );
  return w?.head
    ? t(
        `작업표 전체 · v${w.head} · ${num(w.quality.count)}행`,
        `Full table · v${w.head} · ${num(w.quality.count)} rows`,
      )
    : "";
}

export function SmartDesk(props: Props) {
  const { initial, t, list, w, focus, go, chooseProject, back } = props;
  const monthly = initial.kind === "monthly";
  const active = monthly ? null : w?.head ? w : null;
  const available = active ? measures(active) : [];
  const [column, select] = useState(
    available.includes(focus) ? focus : (available[0] ?? -1),
  );
  const [sourceId, pick] = useState(
    initial.kind === "result" ? initial.record.id : 0,
  );
  const source: Source = monthly
    ? initial
    : !sourceId
      ? { kind: "table" }
      : initial.kind === "result" && initial.record.id === sourceId
        ? initial
        : {
            kind: "result",
            record: active!.history.find((r) => r.id === sourceId)!,
          };
  const title = sourceTitle(t, source, active);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const projects = list.filter((p) => p.head);
  return (
    <div className="content smart">
      <div className="row between wrap">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {t("스마트 AI 분석", "Smart AI analysis")}
          </h1>
          <p>
            {t(
              "자료에서 발견한 패턴과 근거를 보고 다음 점검을 정하세요.",
              "Explore the evidence and decide what to check next.",
            )}
          </p>
        </div>
        <button onClick={back}>
          <ArrowLeft />
          {t("이전 화면", "Back")}
        </button>
      </div>
      <section className="panel smartSource">
        {monthly ? (
          <div className="stack">
            <h3>{title}</h3>
            <small>
              {t(
                "이 탭에서 선택한 회선과 기간의 측정 결과를 사용합니다. 견적과 업체 정보는 제외합니다.",
                "Uses measurements from the selected links and period in this tab. Quotes and vendor details are excluded.",
              )}
            </small>
          </div>
        ) : (
          <>
            <div className="smartFields">
              <label>
                {t("프로젝트", "Project")}
                <select
                  disabled={!projects.length}
                  value={active?.id ?? ""}
                  onChange={(e) => chooseProject(+e.target.value)}
                >
                  {!active && (
                    <option value="" disabled>
                      {t("프로젝트 선택", "Choose a project")}
                    </option>
                  )}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {active && (
                <>
                  <label>
                    {t("분석할 자료", "Source")}
                    <select
                      value={sourceId}
                      onChange={(e) => pick(+e.target.value)}
                    >
                      <option value={0}>
                        {sourceTitle(t, { kind: "table" }, active)}
                      </option>
                      {active.history.length > 0 && (
                        <optgroup
                          label={t(
                            "저장된 분석 · 보고서",
                            "Saved analyses and reports",
                          )}
                        >
                          {active.history.map((r) => (
                            <option key={r.id} value={r.id}>
                              {initial.kind === "result" &&
                              r.id === initial.record.id
                                ? sourceTitle(t, initial, active)
                                : resultTitle(t, r)}{" "}
                              · {r.result.variables.join(", ")}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  {source.kind === "table" && available.length > 0 ? (
                    <label>
                      {t("중심 지표", "Measure")}
                      <select
                        value={column}
                        onChange={(e) => select(+e.target.value)}
                      >
                        {available.map((i) => (
                          <option value={i} key={i}>
                            {active.cols[i]}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : source.kind === "result" ? (
                    <button onClick={() => props.showResult(source.record)}>
                      {t("분석 결과 열기", "Open result")}
                      <ArrowRight />
                    </button>
                  ) : null}
                </>
              )}
            </div>
            {source.kind === "result" &&
              source.record.revision !== active?.head && (
                <p className="warn">
                  {t(
                    "이전 버전의 보고서입니다. 당시 저장한 결과만 사용합니다.",
                    "Earlier revision. This review uses only the result saved at the time.",
                  )}
                </p>
              )}
            {source.kind === "result" && source.plan && (
              <small>
                {t(
                  "보고서의 측정 결과와 성장 가정을 사용합니다. 견적과 업체 정보는 제외합니다.",
                  "Includes measured values and growth assumptions. Quotes and vendors are excluded.",
                )}
              </small>
            )}
            {source.kind === "table" && active && (
              <small>
                {available.length
                  ? t(
                      "검색과 페이지 구분 없이 전체 행을 비교합니다. 최근 분석 50건까지 선택할 수 있습니다.",
                      "Includes all rows regardless of search or pagination. Select from the last 50 analyses.",
                    )
                  : t(
                      "비교할 숫자 열이 없어 자료 품질만 점검합니다.",
                      "No eligible numeric measures. Reviewing data quality only.",
                    )}
              </small>
            )}
          </>
        )}
      </section>
      {!monthly && !active ? (
        <section className="panel ready">
          <div className="articon">
            <Table2 />
          </div>
          <h2>{t("분석할 자료를 선택하세요", "Choose data to explore")}</h2>
          <p>
            {t(
              "프로젝트의 작업표나 저장된 분석을 선택하세요. 보고서 미리보기에서 바로 가져올 수도 있습니다.",
              "Choose a project table or a saved analysis, or send a report from its preview.",
            )}
          </p>
          <button className="primary" onClick={() => go("import")}>
            <FileUp />
            {t("데이터 가져오기", "Import data")}
          </button>
        </section>
      ) : (
        <Review
          key={[source.kind, sourceId, column, t("ko", "en")].join("-")}
          {...props}
          w={active}
          source={source}
          column={column}
          title={title}
        />
      )}
    </div>
  );
}

function Review({
  w,
  t,
  source,
  column,
  title,
  recommend,
  viewColumn,
}: Props & { source: Source; column: number; title: string }) {
  const [scan, scanned] = useState<Scan>();
  const [failure, fail] = useState("");
  const [attempt, retry] = useState(0);
  const [model, setModel] = useState<Model>(w ?? {});
  const needsScan = source.kind === "table" && column >= 0;
  const pid = w?.id,
    rev = w?.head;
  useEffect(() => {
    let valid = true;
    if (needsScan)
      api(`projects/${pid}/smart`, { rev, column })
        .then((data: Scan) => {
          if (data.rev !== rev || data.column !== column) throw Error("stale");
          if (valid) scanned(data);
        })
        .catch((e) => {
          if (valid) fail(e.message || "server");
        });
    if (!pid)
      api("smart/model")
        .then((data) => {
          if (valid) setModel(data);
        })
        .catch(() => {
          if (valid) setModel({ localAI: false });
        });
    return () => {
      valid = false;
    };
  }, [pid, rev, column, needsScan, attempt]);
  if (failure)
    return (
      <section className="panel pad stack" role="alert">
        <p>
          {errors(t)[failure] ??
            t(
              "자료를 다시 열고 서버 버전을 확인하세요.",
              "Reopen the source and check the server version.",
            )}
        </p>
        <button
          onClick={() => {
            fail("");
            retry(attempt + 1);
          }}
        >
          {t("다시 시도", "Retry")}
        </button>
      </section>
    );
  if (needsScan && !scan)
    return (
      <div role="status" className="panel pad">
        {t(
          "전체 행에서 비교 가능한 패턴을 찾고 있습니다…",
          "Scanning all rows for patterns…",
        )}
      </div>
    );
  const findings =
    source.kind === "table"
      ? tableFindings(t, w!, column, scan)
      : source.kind === "result"
        ? reportFindings(t, source)
        : monthlyFindings(t, source);
  const header = [
    w?.name,
    title,
    source.kind === "table"
      ? w?.cols[column]
      : source.kind === "result"
        ? source.record.result.variables.join(" · ")
        : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="smartBody">
      <section
        className="smartEvidence panel"
        aria-label={t("분석 근거", "Evidence")}
      >
        <h2 className="row">
          <ListChecks />
          {t("핵심 발견", "Findings")} <small>{findings.length}</small>
        </h2>
        {findings.map((item, i) => (
          <Evidence key={i} {...{ t, item }} />
        ))}
        {source.kind === "table" && scan && (
          <small className="smartMethod">
            {t(
              "서로 다른 관측일이 4일 이상이면 기간을 비교합니다. 범주별 비교는 항목 2~25개, 각 2행 이상이며 날짜와 범주는 조건을 만족하는 첫 열을 사용합니다. 피어슨 상관은 유효한 쌍이 10개 이상이고 양쪽 값이 변할 때 탐색합니다. 식별자로 추정되는 열은 제외합니다.",
              "Compares at least four dates and two to twenty-five categories with at least two rows each, using the first eligible date and category columns. Pearson screening requires ten complete pairs and variation in both measures. Likely identifiers are omitted.",
            )}
          </small>
        )}
      </section>
      <div className="smartAside stack">
        <BriefPanel {...{ t, findings, header, source, model, pid, rev }} />
        {source.kind === "table" && w && (
          <section className="stack panel pad">
            <h3>{t("이어서 확인하기", "Explore further")}</h3>
            <button
              onClick={() =>
                viewColumn(
                  Math.max(0, column),
                  findings[0]?.signal === "quality" ? "prep" : "grid",
                )
              }
            >
              <Table2 />
              {t("작업표 확인", "Review table")}
            </button>
            {column >= 0 && (
              <button
                onClick={() =>
                  recommend(
                    column,
                    w.network && [w.network.rx, w.network.tx].includes(column)
                      ? "capacity"
                      : "summary",
                  )
                }
              >
                {w.network && [w.network.rx, w.network.tx].includes(column)
                  ? t("회선 용량 설정", "Set link capacity")
                  : t("기술통계 설정", "Set up summary")}
                <ArrowRight />
              </button>
            )}
            {scan?.relations[0] && (
              <button
                onClick={() =>
                  recommend(column, "correlation", scan.relations[0].column)
                }
              >
                {t("상관분석 설정", "Set up correlation")}
                <ArrowRight />
              </button>
            )}
            {scan?.group && (
              <button
                onClick={() =>
                  recommend(
                    column,
                    scan.group!.groups.length === 2 ? "welch" : "anova",
                    scan.group!.column,
                  )
                }
              >
                {t("집단 비교 설정", "Set up group test")}
                <ArrowRight />
              </button>
            )}
            <small>
              {t(
                "추천 열을 채워 분석 설정을 엽니다. 조건을 확인한 뒤 실행하세요.",
                "Opens analysis with suggested columns. Check settings before running.",
              )}
            </small>
          </section>
        )}
      </div>
    </div>
  );
}

function Evidence({ item, t }: { item: Finding; t: T }) {
  const rows = (visible: [string, string][]) => (
    <dl>
      {visible.map(([k, v], i) => (
        <div key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <article>
      <h3>
        {item.title}
        {item.attention && <span>{t("점검 필요", "Check")}</span>}
      </h3>
      <p>{item.text}</p>
      {rows(item.evidence.slice(0, 3))}
      {item.evidence.length > 3 && (
        <details>
          <summary>
            {t("근거 더 보기", "More evidence")} · {item.evidence.length - 3}
          </summary>
          {rows(item.evidence.slice(3))}
        </details>
      )}
      <small>{item.check}</small>
    </article>
  );
}

function BriefPanel({
  t,
  findings,
  header,
  model,
  source,
  pid,
  rev,
}: {
  t: T;
  findings: Finding[];
  header: string;
  model: Model;
  source: Source;
  pid?: number;
  rev?: number;
}) {
  const [scope, choose] = useState(-1);
  const [answer, show] = useState<Answer>();
  const [failure, fail] = useState("");
  const [loading, wait] = useState(false);
  const items = scope === -1 ? findings : [findings[scope]];
  const signals = Array.from(
    new Set(items.flatMap((x) => (x.signal ? [x.signal] : []))),
  );
  const focus = items.find((x) => x.signal === answer?.signal);
  const record = source.kind === "result" ? source.record : undefined;
  async function ask() {
    if (loading || !signals.length) return;
    wait(true);
    fail("");
    show(undefined);
    try {
      const reply: Answer = await api("smart/brief", {
        project: pid,
        rev: record?.revision ?? rev,
        result: record?.id,
        language: t("ko", "en"),
        signals,
      });
      if (!signals.includes(reply.signal) || !reply.meaning || !reply.next)
        throw Error("model");
      show(reply);
    } catch (e) {
      fail((e as Error).message || "model");
    } finally {
      wait(false);
    }
  }
  function download() {
    const text = [
      t("스마트 AI 분석", "Smart AI analysis"),
      header,
      ...findings.map((f) =>
        [
          f.title,
          f.text,
          ...f.evidence.map((row) => row.join(" · ")),
          f.check,
        ].join("\n"),
      ),
      ...(answer && focus
        ? [
            [
              t("로컬 AI 제안", "Local AI suggestion"),
              focus.title,
              answer.meaning,
              answer.next,
            ].join("\n"),
          ]
        : []),
    ];
    save(
      new Blob(["\ufeff" + text.join("\n\n")], {
        type: "text/plain;charset=utf-8",
      }),
      "smart-analysis.txt",
    );
  }
  return (
    <>
      <section className="smartBrief stack panel pad">
        <h2 className="row">
          <Sparkles />
          {t("AI 우선 점검", "AI priority review")}
        </h2>
        <small className="row">
          {model.localAI ? (
            <>
              <CircleCheck />
              {model.koreanModel
                ? "Qwen2.5 1.5B"
                : t("로컬 모델", "Local model")}{" "}
              · {t("연결됨", "Connected")}
            </>
          ) : model.localAI === false ? (
            t(
              "로컬 모델이 연결되지 않았습니다. 계산 근거는 계속 확인할 수 있습니다.",
              "Local model unavailable. Calculated evidence is still available.",
            )
          ) : (
            t("모델 연결 확인 중…", "Checking local model…")
          )}
        </small>
        <p>
          {t(
            "계산으로 확인한 사실 중에서 AI가 먼저 살펴볼 항목을 고르고 점검 방법을 제안합니다.",
            "AI selects a priority from the calculated findings and suggests one check.",
          )}
        </p>
        {model.localAI && (
          <>
            <label>
              {t("해설 범위", "Focus")}
              <select
                value={scope}
                disabled={loading}
                onChange={(e) => {
                  choose(+e.target.value);
                  show(undefined);
                  fail("");
                }}
              >
                <option value="-1">
                  {t("핵심 발견 종합", "All findings")}
                </option>
                {findings.map(
                  (f, i) =>
                    f.signal && (
                      <option key={i} value={i}>
                        {f.title}
                      </option>
                    ),
                )}
              </select>
            </label>
            <button
              className="primary large"
              onClick={ask}
              disabled={loading || !signals.length}
            >
              <Sparkles />
              {loading
                ? t("분석 중…", "Analyzing…")
                : failure
                  ? t("다시 시도", "Retry")
                  : answer
                    ? t("다시 분석", "Analyze again")
                    : t("AI 분석 시작", "Start AI analysis")}
            </button>
            <div role="status" aria-live="polite">
              {failure && (
                <p className="warn">
                  {errors(t)[failure] ??
                    t(
                      "해설을 확인할 수 없습니다. 연결과 자료를 확인한 뒤 다시 시도하세요.",
                      "Could not verify the response. Check the source and local model.",
                    )}
                </p>
              )}
              {loading && (
                <small>
                  {t(
                    "이 PC에서 해설을 준비합니다.",
                    "Preparing a response on this PC.",
                  )}
                </small>
              )}
              {answer && focus && (
                <div className="smartAnswer stack">
                  <strong>{focus.title}</strong>
                  <p>{answer.meaning}</p>
                  <b>{t("AI가 제안하는 다음 행동", "Suggested check")}</b>
                  <p>
                    {answer.next === answer.meaning ? focus.check : answer.next}
                  </p>
                  <small>
                    {t(
                      "제안은 원본과 계산 근거에 비춰 확인하세요.",
                      "Verify suggestions against the source and calculations.",
                    )}
                  </small>
                </div>
              )}
            </div>
          </>
        )}
        <small>
          {t(
            "모델에는 정해진 관찰 문장만 전달합니다. 원본 행, 열 이름, 회선명과 견적은 보내지 않습니다.",
            "Only predefined observations reach the model. No raw rows, column or link names, or quotes.",
          )}
        </small>
      </section>
      <button onClick={download} disabled={loading}>
        <Download />
        {t("분석 메모 저장", "Save findings")} · TXT
      </button>
      <small>
        {t(
          "메모에는 자료와 항목 이름, 계산 결과가 포함됩니다. 공유 전 확인하세요.",
          "Notes include source and category names and calculated results. Review before sharing.",
        )}
      </small>
    </>
  );
}
