// Exercise the production report components without starting an HTTP server.
import { readFileSync } from "node:fs";
import {
  monthlyDemo,
  OperationsDetails,
  OperationsSummary,
  render,
  ReviewBody,
} from "../unit/reportComponents.mjs";
import {
  reviewCapacity,
  initialAssumptions,
} from "../../apps/frontend/src/capacityReview.ts";
import { exampleBudget } from "../../apps/frontend/src/contracts.ts";
import { compareMonths } from "../../apps/frontend/src/monthly.ts";
import { reportDocument } from "../../apps/frontend/src/reportDocument.ts";

async function examples() {
  return Promise.all(
    [0, 1, 2].map((index) =>
      Promise.all(monthlyDemo(index).map((file) => file.text())),
    ),
  );
}

function reports({ record, links }, t) {
  const r = reviewCapacity(record.result, {
    ...initialAssumptions,
    growth: "15",
    backup: "500",
    degraded: "750",
  });
  const budget = exampleBudget();
  const rows = compareMonths(links, 80);
  const props = {
    t,
    rows,
    names: links.map((x) => x.name),
    target: 80,
    example: true,
    engine: record.result.engine,
    offers: new Map([[rows[0].name, { budget, growth: "" }]]),
  };
  const investment = t(
    "회선 증설 투자 검토",
    "Executive decision · Link investment",
  );
  const technical = t(
    "네트워크 엔지니어용 상세 기술 보고서",
    "Engineering report · Link capacity",
  );
  const operations = t(
    "네트워크 종합 운영 보고서",
    "Network operations report",
  );
  const monthly = t("월간 회선 증설 투자 검토", "Monthly link investments");
  const single = (executive) =>
    render(ReviewBody, { t, record, r, executive, budget });
  const january = rows.filter((x) => x.month === "2026-01");
  return {
    "capacity-executive-summary.html": reportDocument(
      t,
      investment,
      single(true),
      true,
    ),
    "capacity-engineering-report.html": reportDocument(
      t,
      technical,
      single(false),
      false,
    ),
    "operations-executive-2026-02.html": reportDocument(
      t,
      monthly,
      render(OperationsSummary, props),
      true,
    ),
    "operations-engineering-2026-01_2026-02.html": reportDocument(
      t,
      operations,
      render(OperationsDetails, props),
      false,
    ),
    "operations-engineering-2026-01.html": reportDocument(
      t,
      operations,
      render(OperationsDetails, { ...props, rows: january }),
      false,
    ),
  };
}

const input = JSON.parse(readFileSync(0, "utf8"));
const result =
  input === null
    ? await examples()
    : {
        ko: reports(input, (ko) => ko),
        en: reports(input, (ko, en) => en),
      };
process.stdout.write(JSON.stringify(result));
