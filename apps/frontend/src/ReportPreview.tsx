import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { save, type T } from "./lib";
import { reportDocument } from "./reportDocument";

export type Audience = "executive" | "engineering";

export function ReportButton({
  t,
  open,
  disabled,
}: {
  t: T;
  open: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="primary reportButton"
      aria-haspopup="dialog"
      onClick={open}
      disabled={disabled}
    >
      <FileText />
      {t("보고서 만들기", "Create report")}
    </button>
  );
}

type Props = {
  t: T;
  close: () => void;
  title: string;
  filename: string;
  hint: string;
  warning?: string;
  error?: string;
  audience?: Audience;
  changeAudience?: (value: Audience) => void;
  filter?: ReactNode;
  settings?: ReactNode;
  children: ReactNode;
};

export function ReportPreview({
  t,
  close,
  title,
  filename,
  hint,
  warning,
  error,
  audience,
  changeAudience,
  filter,
  settings,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useLayoutEffect(() => {
    viewport.current!.scrollTop = 0;
  }, [filename]);

  useLayoutEffect(() => {
    const options = dialog.current?.querySelector<HTMLDetailsElement>(
      'details[data-invalid="true"]',
    );
    if (error && options) options.open = true;
  }, [error]);

  function download() {
    if (!body.current || error) return;
    // Only the selected, React-rendered report belongs in the offline file.
    const html = reportDocument(
      t,
      title,
      body.current.innerHTML,
      audience === "executive",
    );
    save(new Blob([html], { type: "text/html;charset=utf-8" }), filename);
  }

  return (
    <dialog
      className="reportDialog"
      ref={dialog}
      aria-label={t("보고서 미리보기", "Report preview")}
      onClose={close}
    >
      <div className="reportToolbar row wrap">
        <button
          type="button"
          className="link"
          onClick={() => dialog.current?.close()}
        >
          <ArrowLeft />
          {t("결과로 돌아가기", "Back to results")}
        </button>
        {changeAudience && (
          <div
            className="seg"
            role="group"
            aria-label={t("보고서 유형", "Report type")}
          >
            {(["executive", "engineering"] as const).map((kind) => (
              <button
                type="button"
                key={kind}
                aria-pressed={audience === kind}
                className={audience === kind ? "on" : ""}
                onClick={() => changeAudience(kind)}
              >
                {kind === "executive"
                  ? t("경영진 요약", "Executive summary")
                  : t("엔지니어 상세", "Engineering detail")}
              </button>
            ))}
          </div>
        )}
        {filter}
        <button
          type="button"
          className="primary"
          disabled={!!error}
          onClick={download}
        >
          <Download />
          {t("HTML 저장", "Save HTML")}
        </button>
      </div>
      <div className="reportViewport" ref={viewport}>
        <div className="reportOptions">
          {warning && <p className="warn">{warning}</p>}
          {settings}
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <small>{hint}</small>
        </div>
        <div className="reportSheet">
          <h2>{title}</h2>
          <div ref={body}>{children}</div>
        </div>
      </div>
    </dialog>
  );
}
