import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Download, FileText, Printer } from "lucide-react";
import { save, type T } from "./lib";
import { SmartLink, type Source } from "./SmartLink";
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
  source?: Source;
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
  source,
  settings,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState(false);
  const sheet = useRef<HTMLIFrameElement | null>(null);
  useLayoutEffect(
    () => () => {
      sheet.current?.remove();
      sheet.current = null;
    },
    [],
  );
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

  function documentHTML() {
    if (!body.current || error) return "";
    // Only the selected, React-rendered report belongs in the offline file.
    return reportDocument(
      t,
      title,
      body.current.innerHTML,
      audience === "executive",
    );
  }
  function download() {
    const html = documentHTML();
    if (!html) return;
    save(new Blob([html], { type: "text/html;charset=utf-8" }), filename);
  }

  function print() {
    const html = documentHTML();
    if (!html || printing) return;
    setPrintError(false);
    setPrinting(true);
    sheet.current?.remove();
    const frame = document.createElement("iframe");
    sheet.current = frame;
    frame.className = "printFrame";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.addEventListener(
      "load",
      async () => {
        try {
          const win = frame.contentWindow;
          if (!win || !win.document.querySelector("h1")) throw Error("print");
          await win.document.fonts.ready;
          if (sheet.current !== frame) return;
          win.addEventListener("afterprint", () => frame.remove(), {
            once: true,
          });
          win.print();
        } catch {
          frame.remove();
          if (sheet.current === frame) setPrintError(true);
        } finally {
          if (sheet.current === frame) setPrinting(false);
        }
      },
      { once: true },
    );
    frame.srcdoc = html;
    document.body.appendChild(frame);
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
        {source && (
          <SmartLink
            t={t}
            source={source}
            close={close}
            disabled={!!error || printing}
          />
        )}
        <button type="button" onClick={print} disabled={!!error || printing}>
          <Printer />
          {t("인쇄 · PDF", "Print · PDF")}
        </button>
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
          <small>
            {t(
              "PDF 파일은 인쇄 창에서 ‘PDF로 저장’을 선택하세요.",
              "To create a PDF, choose Save as PDF in the print dialog.",
            )}
          </small>
          {printError && (
            <p className="warn" role="alert">
              {t(
                "인쇄 창을 열 수 없습니다. HTML을 저장한 뒤 브라우저에서 열어 인쇄해 주세요.",
                "The print dialog could not open. Save the HTML and print it from your browser.",
              )}
            </p>
          )}
        </div>
        <div className="reportSheet">
          <h2>{title}</h2>
          <div ref={body}>{children}</div>
        </div>
      </div>
    </dialog>
  );
}
