import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, ChevronDown, Sparkles } from "lucide-react";
import { api, errors, num, type Workspace, type T, type Result } from "./lib";
import { identifier, resultReading, tableReading } from "./readoutText";
import { SmartLink } from "./SmartLink";
import { HourChart } from "./HourChart";
import { GroupChart, type ChartLoader } from "./GroupChart";

type ModelText = { rev: number; meaning: string; next: string };
type Props = { w: Workspace; t: T };

function LocalExplanation({
  w,
  t,
  column,
  result,
}: Props & { column?: number; result?: number }) {
  const [retry, again] = useState(0);
  const [text, show] = useState<ModelText | null>(null);
  const [failure, fail] = useState("");
  const language = t("ko", "en");
  const [enabled, enable] = useState(
    () =>
      typeof sessionStorage !== "undefined" &&
      sessionStorage.getItem("studio.explain") === "yes",
  );
  useEffect(() => {
    if (!w.localAI || !enabled) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const answer: ModelText = await api("projects/" + w.id + "/explain", {
          rev: w.head,
          column,
          result,
          language,
        });
        if (!current) return;
        if (answer.rev !== w.head || !answer.meaning || !answer.next)
          throw Error("model");
        show(answer);
      } catch (error) {
        if (current) fail((error as Error).message || "model");
      }
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [w.localAI, w.id, w.head, column, result, language, retry, enabled]);
  if (!w.localAI)
    return (
      <details className="modelInfo">
        <summary>
          {t("로컬 AI 해설 설정", "Set up local AI explanations")}
        </summary>
        <p>
          {w.localAI === undefined
            ? t(
                "서버를 최신 버전으로 다시 실행하세요.",
                "Restart the updated server.",
              )
            : t(
                "현재는 계산값으로 만든 기본 해설입니다. 로컬 AI를 쓰려면 서버 환경에 llama-cpp-python과 신뢰하는 GGUF 대화 모델을 준비한 뒤 DATA_STUDIO_GGUF에 파일의 전체 경로를 지정해 다시 실행하세요.",
                "This summary is calculated from your data. For local AI, install llama-cpp-python in the server environment, set DATA_STUDIO_GGUF to the full path of a trusted GGUF chat model and restart.",
              )}
        </p>
      </details>
    );
  return (
    <div className="modelInfo">
      {w.koreanModel && (
        <strong>
          Qwen2.5 1.5B · {t("한국어 모델 연결됨", "Korean model connected")}
        </strong>
      )}
      <label className="row wrap">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            sessionStorage.setItem(
              "studio.explain",
              e.target.checked ? "yes" : "no",
            );
            enable(e.target.checked);
            show(null);
            fail("");
          }}
        />
        <Sparkles />
        {t(
          "이 탭에서 로컬 AI 해설 자동 추가",
          "Automatically add local AI explanations in this tab",
        )}
      </label>
      <small>
        {t(
          "이 PC의 모델에 집계값과 분석 조건만 전달합니다. 원본 행과 열 이름은 제외합니다.",
          "Only aggregates and settings reach the model on this PC. No rows or column names.",
        )}
      </small>
      {enabled && (
        <div role="status">
          {text ? (
            <div className="modelAnswer">
              <strong>{t("로컬 AI 해석", "Local AI interpretation")}</strong>
              <p>{text.meaning}</p>
              <p>
                <strong>{t("다음 행동", "Next action")}</strong> · {text.next}
              </p>
              <small>
                {t(
                  "모델의 제안은 위 수치와 대조해 주세요.",
                  "Check these suggestions against the figures above.",
                )}
              </small>
            </div>
          ) : failure ? (
            <div className="row wrap">
              {failure === "busy"
                ? t(
                    "다른 해설을 작성 중입니다.",
                    "Another explanation is in progress.",
                  )
                : failure === "stale"
                  ? t(
                      "데이터가 바뀌었습니다. 다시 열어 주세요.",
                      "The data changed. Reopen the project.",
                    )
                  : failure === "offline"
                    ? errors(t).offline
                    : t(
                      "AI 해설을 확인할 수 없어 기본 해설만 표시합니다.",
                      "Local AI is unavailable or returned invalid text. The calculated summary is still available.",
                    )}
              {failure !== "stale" && (
                <button
                  type="button"
                  onClick={() => {
                    fail("");
                    again((v) => v + 1);
                  }}
                >
                  {t("다시 시도", "Retry")}
                </button>
              )}
            </div>
          ) : (
            t(
              "이 PC에서 해설을 작성 중입니다…",
              "Writing an explanation on this PC…",
            )
          )}
        </div>
      )}
    </div>
  );
}

// Remount on a different revision, language, column or analysis so old prose
// never appears alongside new figures, even while the worker is finishing.
export function TableReadout({
  chartLoader,
  w,
  t,
  focus,
  select,
  go,
}: Props & {
  chartLoader?: ChartLoader;
  focus: number;
  select: (n: number) => void;
  go: (page: string) => void;
}) {
  const index = w.network
    ? w.network.rx >= 0
      ? w.network.rx
      : w.network.tx
    : focus;
  const brief = tableReading(w, index, t);
  const selected = w.quality.columns[index];
  const measured = selected?.kind === "number" && !identifier(selected.name);
  const levels = measured && !w.network && selected.distribution?.levels;
  const [expanded, expand] = useState(true);
  const prep =
    w.quality.missing > 0 ||
    w.quality.columns.some((c) => c.bad) ||
    w.quality.duplicates > 0;
  return (
    <section className="panel readout">
      <div className="row between wrap">
        <button
          type="button"
          className="readoutToggle"
          onClick={() => expand(!expanded)}
          aria-expanded={expanded}
        >
          <BookOpen />
          {t("데이터 한눈에 보기", "Your data at a glance")}
          <ChevronDown />
        </button>
        <small>
          {t("전체 작업표", "Full table")} · {num(w.quality.count)}
          {t("행", " rows")} · v{w.head}
        </small>
        <SmartLink t={t} source={{ kind: "table" }} />
      </div>
      {expanded && (
        <>
          <div className="readoutColumns">
            <div>
              {!w.network && (
                <select
                  aria-label={t("해설할 열", "Column to explain")}
                  value={index}
                  onChange={(e) => select(+e.target.value)}
                >
                  {w.cols.map((c, i) => (
                    <option key={i} value={i}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
              <p className="readoutLead">{brief.headline}</p>
              <small>{brief.evidence}</small>
              {levels && (
                <details className="levelDetails">
                  <summary>
                    {t(
                      "값을 두 그룹으로 나눠 보기",
                      "Explore two value groups",
                    )}
                  </summary>
                  <p>
                    {t(
                      `낮은 그룹은 ${num(levels.lower.count)}개로 평균 ${num(levels.lower.mean)}, 높은 그룹은 ${num(levels.upper.count)}개로 평균 ${num(levels.upper.mean)}입니다.`,
                      `The lower group contains ${num(levels.lower.count)} values averaging ${num(levels.lower.mean)}. The higher group contains ${num(levels.upper.count)} averaging ${num(levels.upper.mean)}.`,
                    )}
                  </p>
                  <p>
                    {t(
                      `낮은 그룹의 최댓값은 ${num(levels.lower.max)}, 높은 그룹의 최솟값은 ${num(levels.upper.min)}입니다.`,
                      `The lower group ends at ${num(levels.lower.max)} and the higher group starts at ${num(levels.upper.min)}.`,
                    )}
                  </p>
                  <small>
                    {t(
                      "이 PC에서 K-평균으로 값의 크기에 따라 두 그룹을 만들었습니다. 업무상 구분이나 이상 여부는 원본과 대조하세요.",
                      "Local k-means splits the values into two groups. Check the source before assigning business meaning or identifying anomalies.",
                    )}
                  </small>
                </details>
              )}
            </div>
            <div>
              <strong className={brief.attention ? "attention" : ""}>
                {t("다음에 할 일", "What to do next")}
              </strong>
              <p>{brief.next}</p>
              <button
                type="button"
                onClick={() => go(prep ? "prep" : "analysis")}
              >
                {prep
                  ? t("자료 점검하기", "Check data")
                  : w.network
                    ? t("계약 속도 설정", "Set line speed")
                    : t("분석 설정 열기", "Open analysis settings")}
                <ArrowRight />
              </button>
            </div>
          </div>
          {w.quality.hours && <HourChart key={w.head} {...{ w, t }} />}
          {!w.network && measured && w.localAI !== undefined && (
            <GroupChart
              key={w.head + "-" + index}
              {...{ w, t }}
              measure={index}
              load={chartLoader}
            />
          )}
          {(measured || w.network) && (
            <LocalExplanation
              key={[w.id, w.head, index, t("ko", "en")].join("-")}
              {...{ w, t }}
              column={index}
            />
          )}
        </>
      )}
    </section>
  );
}

export function ResultReadout({ w, t, record }: Props & { record: Result }) {
  return (
    <section className="resultReadout">
      <strong>
        {t("결과를 어떻게 활용할까요?", "What can you do with this result?")}
      </strong>
      <p>{resultReading(record.result, t)}</p>
      {w.head === record.revision && (
        <LocalExplanation
          key={[w.id, w.head, record.id, t("ko", "en")].join("-")}
          {...{ w, t }}
          result={record.id}
        />
      )}
    </section>
  );
}
