import { useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { STAGES, stageOf, swimmers } from "./growth";
import type { Project, T } from "./lib";

const SHOWN = 5;
// One lane per whale, by age of the project, so a new analysis moves nobody.
// Far whales are slower, darker and pass behind; size already means the number of analyses.
const LANES = [
  { top: 0.35, at: 0.1, lap: 52, far: false },
  { top: 1, at: 0.62, lap: 74, far: true },
  { top: 0, at: 0.36, lap: 64, far: false },
  { top: 0.7, at: 0.85, lap: 58, far: false },
  { top: 0.15, at: 0.5, lap: 82, far: true },
];

/**
 * Small tank in the empty part of the sidebar. One whale per analyzed project;
 * its size is the number of distinct analyses. The slot takes only the height
 * the menus leave over, and the tank hides when that is too little.
 * Everything moves by transform only: no script runs and nothing is redrawn.
 */
export function Aquarium({
  list,
  t,
  open,
}: {
  list: Project[];
  t: T;
  open: (id: number) => void;
}) {
  const [on, show] = useState(localStorage.aquarium !== "off");
  const toggle = () => {
    localStorage.aquarium = on ? "off" : "on";
    show(!on);
  };
  const shown = swimmers(list)
    .slice(0, SHOWN)
    .sort((a, b) => a.id - b.id);
  return (
    <div className="tankSlot">
      {shown.length > 0 &&
        (on ? (
          <section className="tank" aria-label={t("분석 기록", "Analysis record")}>
            {shown.map((p, i) => {
              const lane = LANES[i];
              const s = STAGES[stageOf(p.analyses)];
              const label = `${p.name} · ${t(s.ko, s.en)} · ${t(`분석 ${p.analyses}회`, `Analyses: ${p.analyses}`)}`;
              return (
                <button
                  key={p.id}
                  className="whale"
                  aria-label={label}
                  title={label}
                  onClick={() => open(p.id)}
                  style={
                    {
                      "--w": s.width + "px",
                      "--lane": lane.top,
                      "--at": lane.at,
                      "--lap": lane.lap + "s",
                      "--start": -lane.at * lane.lap + "s",
                      "--beat": 2.8 + lane.lap / 50 + "s",
                      zIndex: lane.far ? 1 : 2,
                    } as CSSProperties
                  }
                >
                  <span className="turn">
                    <span className="glide">
                      {["tail", "body", "fin"].map((part) => (
                        <img
                          key={part}
                          className={part}
                          src={`/whale-${part}${lane.far ? "-far" : ""}.svg`}
                          alt=""
                          draggable={false}
                        />
                      ))}
                    </span>
                  </span>
                </button>
              );
            })}
            <button
              className="tankClose"
              title={t("고래 숨기기", "Hide whales")}
              aria-label={t("고래 숨기기", "Hide whales")}
              onClick={toggle}
            >
              <X />
            </button>
          </section>
        ) : (
          <button className="tankShow" onClick={toggle}>
            <img src="/whale-swim.svg" alt="" />
            {t("고래 보기", "Show whales")}
          </button>
        ))}
    </div>
  );
}
