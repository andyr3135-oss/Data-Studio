import { type NetworkMap, type Preview, type T, units } from "./lib";

export function mappingError(map: NetworkMap, t: T) {
  const chosen = [map.time, map.rx, map.tx].filter((i) => i >= 0);
  if (new Set(chosen).size !== chosen.length)
    return t(
      "각 항목에 서로 다른 열을 지정하세요.",
      "Choose distinct columns.",
    );
  if (map.rx < 0 && map.tx < 0)
    return t(
      "수신 또는 송신 전송률 열을 지정하세요.",
      "Select an incoming or outgoing rate.",
    );
  if ((map.rx >= 0 && !map.rxUnit) || (map.tx >= 0 && !map.txUnit))
    return t(
      "선택한 전송률의 단위를 확인하세요.",
      "Specify a unit for each selected rate.",
    );
  return "";
}

export function NetworkColumns({
  t,
  preview,
  map,
  change,
  locked,
}: {
  t: T;
  preview: Preview;
  map: NetworkMap;
  change: (next: NetworkMap) => void;
  locked: boolean;
}) {
  const { network, cols, quality } = preview;
  if (!network) return null;
  const names = {
    time: t("측정 시각", "Time"),
    rx: t("수신", "Inbound"),
    tx: t("송신", "Outbound"),
  };
  const column = (key: keyof typeof names) => (
    <label>
      {names[key]}
      <select
        value={map[key]}
        onChange={(e) => {
          const index = Number(e.target.value);
          const next = { ...map, [key]: index };
          if (key !== "time")
            next[key === "rx" ? "rxUnit" : "txUnit"] =
              network.units[index] ?? "";
          change(next);
        }}
      >
        <option value="-1">
          {key === "time" ? t("행 순서", "Row order") : t("선택 안 함", "None")}
        </option>
        {cols.map((name, i) => (
          <option
            value={i}
            key={i}
            disabled={
              key === "time"
                ? quality.columns[i].kind !== "date"
                : network.blocked.includes(i)
            }
          >
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const rate = (key: "rx" | "tx") => {
    const unit = key === "rx" ? "rxUnit" : "txUnit";
    return (
      <div className="ratePair">
        {column(key)}
        <label>
          {t("단위", "Unit")}
          <select
            aria-label={names[key] + t(" 단위", " unit")}
            disabled={map[key] < 0}
            value={map[unit]}
            onChange={(e) => change({ ...map, [unit]: e.target.value })}
          >
            <option value="">{t("선택", "Select")}</option>
            {units.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>
    );
  };
  return (
    <fieldset className="networkFields" disabled={locked}>
      <legend>
        {locked
          ? t(
              "기존 작업표의 연결을 유지합니다.",
              "Using the existing column mapping.",
            )
          : t(
              "한 회선의 전송률과 단위를 확인하세요. 누적량은 제외합니다.",
              "Check rates and units for one link. Exclude cumulative counters.",
            )}
      </legend>
      <div className="networkGrid">
        {column("time")}
        {rate("rx")}
        {rate("tx")}
      </div>
      {!locked && network.ambiguous.length > 0 && (
        <small>
          {t(
            "후보가 여러 개입니다. 열을 직접 선택하세요.",
            "Multiple matches. Select the relevant columns manually.",
          )}{" "}
          ({network.ambiguous.map((k) => names[k]).join(", ")})
        </small>
      )}
      {map.time < 0 && (
        <small>
          {t(
            "시각을 지정하지 않으면 각 행을 같은 간격으로 간주합니다.",
            "Row order assumes equally spaced samples.",
          )}
        </small>
      )}
      {mappingError(map, t) && (
        <p role="alert" className="warn">
          {mappingError(map, t)}
        </p>
      )}
    </fieldset>
  );
}
