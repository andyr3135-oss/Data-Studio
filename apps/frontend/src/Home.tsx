import { LinePortfolio } from "./LinePortfolio";
import { ContractExamples } from "./ContractExamples";
import {
  FolderPlus,
  Folder,
  Trash2,
  ArrowUpRight,
  Activity,
  TrendingUp,
  ChevronRight,
  Files,
} from "lucide-react";
import sales from "../../../examples/datasets/sales.csv?raw";
import fortnight from "../../../examples/datasets/traffic-14d.csv?raw";
import traffic from "../../../examples/datasets/traffic.csv?raw";
import { Drop } from "./Import";
import type { T, Project } from "./lib";
export function Projects({
  list,
  t,
  open,
  remove,
}: {
  list: Project[];
  t: T;
  open: (id: number) => void;
  remove: (id: number) => void;
}) {
  return (
    <div className="projectList">
      {list.length ? (
        list.map((p) => (
          <div key={p.id} className="row">
            <button className="projectLink" onClick={() => open(p.id)}>
              <Folder />
              <span>
                {p.name}
                {p.description && <small>{p.description}</small>}
              </span>
            </button>
            <small>
              {new Date(p.updated.replace(" ", "T") + "Z").toLocaleString()}
            </small>
            <button
              title={t("프로젝트 삭제", "Delete project")}
              onClick={() => remove(p.id)}
            >
              <Trash2 />
            </button>
          </div>
        ))
      ) : (
        <div className="empty row">
          <Files />
          {t(
            "아직 프로젝트가 없습니다. 파일을 열거나 예제로 시작하세요.",
            "No projects yet. Open a file or try a sample.",
          )}
        </div>
      )}
    </div>
  );
}
function Spark({ data, line }: { data: string; line: boolean }) {
  const v = data
    .trim()
    .split("\n")
    .slice(1)
    .map((row) => +row.split(",")[1]);
  const x = (i: number) => 4 + (148 * i) / (v.length - 1),
    y = (a: number) => 62 - (53 * a) / Math.max(...v);
  const path = v.map((a, i) => (i ? "L" : "M") + x(i) + " " + y(a)).join(" ");
  return (
    <svg className="spark" viewBox="0 0 156 67" aria-hidden="true">
      {[12, 36, 60].map((n) => (
        <path
          key={n}
          d={"M0 " + n + " H156"}
          stroke="currentColor"
          opacity=".13"
          strokeDasharray="3 3"
        />
      ))}
      {line ? (
        <>
          <path d={path + " L152 62 H4 Z"} fill="currentColor" opacity=".1" />
          <path
            d={path}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      ) : (
        v.map((a, i) => (
          <rect
            key={i}
            x={x(i)}
            y={y(a)}
            width="3.7"
            rx="1"
            height={62 - y(a)}
            fill="currentColor"
            opacity={i % 2 ? 0.55 : 0.9}
          />
        ))
      )}
    </svg>
  );
}
export function Home({
  list,
  t,
  open,
  remove,
  create,
  go,
  pick,
  sample,
  r,
}: {
  r: boolean;
  list: Project[];
  t: T;
  open: (id: number) => void;
  remove: (id: number) => void;
  create: () => void;
  go: (s: string) => void;
  pick: (f: File) => void;
  sample: (name: string, text: string) => void;
}) {
  const examples = [
    {
      name: t("네트워크 트래픽", "Network traffic"),
      data: traffic,
      label: t("회선 사용률 · 용량 계획", "Link utilization · Capacity"),
      icon: Activity,
    },
    {
      name: t("일별 매출", "Daily sales"),
      data: sales,
      label: t("매출 분포 · 상관관계", "Distribution · Correlation"),
      icon: TrendingUp,
    },
  ];
  return (
    <div className="home">
      <div className="row between wrap heroTitle">
        <div>
          <h1>{t("데이터 분석 시작하기", "Start your analysis")}</h1>
          <p>
            {t(
              "파일을 불러오거나 예제 데이터로 분석 과정을 살펴보세요.",
              "Open a file or explore the workflow with sample data.",
            )}
          </p>
        </div>
        <button className="outline" onClick={create}>
          <FolderPlus />
          {t("새 프로젝트", "New project")}
        </button>
      </div>
      <Drop t={t} pick={pick} />
      <div className="row between sectionTitle wrap">
        <div className="row wrap">
          <h2>{t("예제로 둘러보기", "Explore samples")}</h2>
          <small>{t("연습용 합성 데이터", "Synthetic datasets")}</small>
        </div>
        <button
          className="link"
          onClick={() =>
            sample(t("14일 트래픽 추세", "14-day traffic trends"), fortnight)
          }
        >
          {t("14일 트래픽 추세", "14-day traffic trends")}
          <ArrowUpRight />
        </button>
      </div>
      <LinePortfolio t={t} r={r} />
      <ContractExamples t={t} />
      <div className="samples">
        {examples.map(({ name, label, data, icon: Icon }, i) => (
          <button
            key={name}
            className={"sample panel " + (i ? "green" : "")}
            onClick={() => sample(name, data)}
          >
            <div>
              <div className="miniIcon">
                <Icon />
              </div>
              <h3>{name}</h3>
              <p>{label}</p>
            </div>
            <Spark data={data} line={!i} />
            <ArrowUpRight />
          </button>
        ))}
      </div>
      <div className="row between sectionTitle">
        <h2>{t("최근 프로젝트", "Recent projects")}</h2>
        <button className="link" onClick={() => go("projects")}>
          {t("전체 보기", "View all")}
          <ChevronRight />
        </button>
      </div>
      <Projects list={list.slice(0, 4)} {...{ t, open, remove }} />
    </div>
  );
}
