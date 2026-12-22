import { mappingError, NetworkColumns } from "./NetworkColumns";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  FileSpreadsheet,
  UploadCloud,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import {
  api,
  importOptions,
  errors,
  num,
  type Settings,
  type NetworkMap,
  type Preview,
  type T,
  type Workspace,
} from "./lib";

export function Drop({ t, pick }: { t: T; pick: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, set] = useState(false);
  return (
    <div
      className={"drop " + (over ? "over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={() => set(false)}
      onDrop={(e) => {
        e.preventDefault();
        set(false);
        const f = e.dataTransfer.files[0];
        if (f) pick(f);
      }}
    >
      <div className="uploadIcon">
        <UploadCloud />
      </div>
      <div>
        <h2>{t("파일을 여기에 놓으세요", "Drop your file here")}</h2>
        <p>
          {t(
            "Excel, CSV, TSV, TXT, JSON · 최대 6 MiB",
            "Excel, CSV, TSV, TXT, JSON · Up to 6 MiB",
          )}
        </p>
      </div>
      <button className="primary" onClick={() => input.current?.click()}>
        {t("파일 선택", "Choose file")}
        <ArrowRight />
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".csv,.xlsx,.tsv,.txt,.json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) pick(f);
        }}
      />
    </div>
  );
}

export function Importer({
  w,
  t,
  f,
  done,
  pick,
}: {
  w: Workspace;
  t: T;
  f: File | null;
  done: (analyze: boolean) => void;
  pick: (file: File | null) => void;
}) {
  const [settings, set] = useState<Settings>({
    encoding: "auto",
    sep: "auto",
    header: "auto",
    sheet: "",
  });
  const [preview, show] = useState<Preview | null>(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [mode, replace] = useState("replace");
  const [sheets, setSheets] = useState<string[]>([]);
  const [useNetwork, enable] = useState(false);
  const [mapping, setMapping] = useState<NetworkMap | null>(null);
  const append = mode === "append";
  const selected = append ? w.network : useNetwork ? mapping : null;
  function upload(mode: string) {
    const form = new FormData();
    form.set("file", f!);
    form.set(
      "options",
      JSON.stringify(
        mode === "preview"
          ? settings
          : importOptions(settings, preview, selected),
      ),
    );
    form.set("rev", String(w.head));
    form.set("mode", mode);
    return api("projects/" + w.id + "/import", form);
  }
  useEffect(() => {
    if (!f) return;
    let active = true;
    show(null);
    fail("");
    if (f.size > 6 * 1024 * 1024) {
      fail("size");
      return;
    }
    upload("preview")
      .then((d: Preview) => {
        if (active) {
          show(d);
          enable(d.network?.detected ?? false);
          setMapping(d.network?.mapping ?? null);
          setSheets(d.settings.sheets);
        }
      })
      .catch((e) => active && fail(e.message));
    return () => {
      active = false;
    };
  }, [settings, f, w.id]);
  if (!f) return <Drop t={t} pick={pick} />;
  const csv = !/\.(xlsx|json)$/i.test(f.name);
  const option = (
    key: keyof Settings,
    title: string,
    choices: [string, string][],
  ) => (
    <label>
      {title}
      <select
        value={settings[key]}
        onChange={(e) => set({ ...settings, [key]: e.target.value })}
      >
        {choices.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  const auto: [string, string] = ["auto", t("자동 감지", "Auto")];
  const commit = async (analyze = false) => {
    if (
      w.head &&
      !confirm(
        mode === "append"
          ? t("같은 열의 행을 추가할까요?", "Append these rows?")
          : t(
              "새 버전으로 교체할까요? 이전 버전은 보존됩니다.",
              "Create a replacement revision? Prior revisions will remain.",
            ),
      )
    )
      return;
    wait(true);
    try {
      await upload(mode);
      done(analyze);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  };
  return (
    <section className="panel importPanel">
      <header className="row between">
        <h3>
          <FileSpreadsheet />
          {f.name}
        </h3>
        <button disabled={busy} onClick={() => pick(null)}>
          <RefreshCw />
          {t("다른 파일", "Change file")}
        </button>
      </header>
      <fieldset className="row wrap fields" disabled={busy}>
        {!append && preview?.network && (
          <label>
            {t("데이터 유형", "Data type")}
            <select
              value={useNetwork ? "network" : "table"}
              onChange={(e) => {
                enable(e.target.value === "network");
                fail("");
              }}
            >
              <option value="table">{t("일반 표", "Table")}</option>
              <option value="network">
                {preview.network.detected
                  ? t(
                      "네트워크 트래픽 · 자동 감지",
                      "Network traffic · Detected",
                    )
                  : t("네트워크 트래픽", "Network traffic")}
              </option>
            </select>
          </label>
        )}
        {csv &&
          option("sep", t("구분자", "Delimiter"), [
            auto,
            [",", t("쉼표", "Comma")],
            ["\t", "Tab"],
            [";", ";"],
            ["|", "|"],
          ])}
        {!/\.xlsx$/i.test(f.name) &&
          option("encoding", t("인코딩", "Encoding"), [
            auto,
            ["utf-8", "UTF-8"],
            ["cp949", "CP949"],
            ["euc-kr", "EUC-KR"],
          ])}
        {!/\.json$/i.test(f.name) &&
          option("header", t("첫 행", "First row"), [
            auto,
            ["yes", t("열 이름", "Headers")],
            ["no", t("데이터", "Data")],
          ])}
        {sheets.length > 0 &&
          option("sheet", t("시트", "Sheet"), [
            ["", t("첫 시트", "First sheet")],
            ...sheets.map((x): [string, string] => [x, x]),
          ])}
        {w.head > 0 && (
          <label>
            {t("가져오기 방식", "Import mode")}
            <select
              value={mode}
              onChange={(e) => {
                replace(e.target.value);
                fail("");
              }}
            >
              <option value="replace">
                {t("새 버전으로 교체", "Replace in new version")}
              </option>
              <option value="append">
                {t("행 이어 붙이기", "Append rows")}
              </option>
            </select>
          </label>
        )}
      </fieldset>
      {error && (
        <p className="warn" role="alert">
          {errors(t)[error] || errors(t).format}
        </p>
      )}
      {preview ? (
        <>
          {!preview.network && (
            <p className="warn" role="status">
              {t(
                "이전 버전의 서버에 연결되어 있습니다. 일반 표로 가져올 수 있습니다. 네트워크 열 자동 인식을 사용하려면 Data Studio 서버를 종료한 뒤 다시 실행하세요.",
                "The server is running an older version. You can import a table now. Restart the Data Studio server to detect network columns.",
              )}
            </p>
          )}
          {preview.network && selected && (
            <NetworkColumns
              t={t}
              preview={preview}
              map={selected}
              change={(next) => {
                setMapping(next);
                fail("");
              }}
              locked={append}
            />
          )}
          <div className="row meta wrap">
            <CheckCircle2 />
            {num(preview.quality.count)} {t("행", "rows")} ·{" "}
            {preview.cols.length} {t("열", "columns")} ·{" "}
            {preview.settings.encoding.toUpperCase()} · {t("빈 셀", "Missing")}{" "}
            {preview.quality.missing} · {t("중복", "Duplicates")}{" "}
            {preview.quality.duplicates}
          </div>
          {preview.settings.short > 0 && (
            <p className="warn">
              {t(
                "짧은 행의 뒤쪽을 빈 셀로 표시합니다.",
                "Short rows are padded with empty values.",
              )}{" "}
              ({preview.settings.short})
            </p>
          )}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {preview.cols.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v || "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row between wrap">
            <small>
              {t(
                "최대 6행 미리보기 · 원본을 별도 보존합니다.",
                "First six rows · source retained separately.",
              )}
            </small>
            <div className="row wrap">
              <button
                disabled={busy || !!(selected && mappingError(selected, t))}
                onClick={() => commit(false)}
                title={t("표를 먼저 직접 고친 뒤 분석합니다.", "Edit the table first, analyze later.")}
              >
                {t("가져오기 확정", "Confirm import")}
              </button>
              <button
                className="primary"
                disabled={busy || !!(selected && mappingError(selected, t))}
                onClick={() => commit(true)}
              >
                {busy
                  ? t("저장 중…", "Saving…")
                  : t("가져와서 바로 분석", "Import and analyze")}
                <ArrowRight />
              </button>
            </div>
          </div>
        </>
      ) : (
        !error && <div className="skeleton" />
      )}
    </section>
  );
}
