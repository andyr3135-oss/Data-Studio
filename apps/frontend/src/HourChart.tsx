import { useState } from "react";
import { num, type T, type Workspace } from "./lib";

export function HourChart({ w, t }: { w: Workspace; t: T }) {
  const h = w.quality.hours,
    m = w.network;
  const [direction, choose] = useState<"rx" | "tx">(h?.rx ? "rx" : "tx");
  const [hour, setHour] = useState<number | null>(null);
  const values = h?.[direction];
  if (!h || !m || !values?.length) return null;
  const unit = direction === "rx" ? m.rxUnit : m.txUnit;
  const maximum = Math.max(...values);
  const high = values.indexOf(maximum);
  const active = hour ?? high;
  const hours = (i: number) => String(i).padStart(2, "0") + ":00";
  const label = (i: number) =>
    hours(i) + " – " + hours(i + 1) + " · " + num(values[i]) + " " + unit;
  const busy = maximum > Math.min(...values);
  const name =
    direction === "rx" ? t("수신", "Inbound") : t("송신", "Outbound");
  const peak = values
    .flatMap((v, i) => (v === maximum ? [hours(i)] : []))
    .join(", ");
  return (
    <div className="hourChart">
      <div className="row between wrap">
        <strong>
          {t(
            `${h.days}일간 시간대별 평균`,
            `Hourly averages over ${h.days} days`,
          )}
        </strong>
        {h.rx && h.tx ? (
          <div className="seg">
            {(["rx", "tx"] as const).map((key) => (
              <button
                type="button"
                aria-pressed={direction === key}
                className={direction === key ? "on" : ""}
                key={key}
                onClick={() => {
                  choose(key);
                  setHour(null);
                }}
              >
                {key === "rx" ? t("수신", "Inbound") : t("송신", "Outbound")}
              </button>
            ))}
          </div>
        ) : (
          <span>{name}</span>
        )}
      </div>
      <p>
        {busy
          ? t(
              `${name} 평균이 가장 높은 시간대는 ${peak}부터 한 시간입니다. 이 시간에 예약된 전송 작업이 있는지 확인하세요.`,
              `The highest ${name.toLowerCase()} average occurs in the hour starting at ${peak}. Check scheduled transfers then.`,
            )
          : t(
              "모든 시간대의 평균이 같습니다.",
              "Every hour has the same average.",
            )}
      </p>
      <div
        className="hourBars"
        role="group"
        aria-label={t(
          "시간대를 선택해 평균 확인",
          "Select an hour to inspect its average",
        )}
      >
        {values.map((v, i) => (
          <button
            key={i}
            type="button"
            aria-label={label(i)}
            title={label(i)}
            aria-pressed={active === i}
            onClick={() => setHour(i)}
            onFocus={() => setHour(i)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next = (i + (e.key === "ArrowRight" ? 1 : 23)) % 24;
              (
                e.currentTarget.parentElement?.children[
                  next
                ] as HTMLButtonElement
              )?.focus();
            }}
            tabIndex={i === active ? 0 : -1}
          >
            <span
              style={{ height: maximum > 0 ? (v / maximum) * 100 + "%" : "0%" }}
            />
          </button>
        ))}
      </div>
      <div className="hourAxis" aria-hidden="true">
        {[0, 6, 12, 18, 24].map((x) => (
          <span key={x}>{hours(x)}</span>
        ))}
      </div>
      <output aria-live="polite">
        {name} · {label(active)}
      </output>
    </div>
  );
}
