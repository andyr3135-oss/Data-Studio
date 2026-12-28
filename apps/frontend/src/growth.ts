import type { Project } from "./lib";
/** Distinct analyses needed for each stage, smallest first. */
export const STAGES = [
  { from: 1, ko: "새끼", en: "Calf", width: 30 },
  { from: 3, ko: "청소년", en: "Juvenile", width: 44 },
  { from: 6, ko: "성체", en: "Adult", width: 62 },
  { from: 12, ko: "대형", en: "Giant", width: 84 },
];
export const stageOf = (n: number) =>
  STAGES.reduce((best, s, i) => (n >= s.from ? i : best), -1);
/** Analyzed projects, latest analysis first. */
export const swimmers = (list: Project[]) =>
  list
    .filter((p) => p.analyses > 0)
    .sort(
      (a, b) =>
        (b.analyzed ?? "").localeCompare(a.analyzed ?? "") || b.id - a.id,
    );
