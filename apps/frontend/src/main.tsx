import { createRoot } from "react-dom/client";
import {
  Component,
  useEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Command,
  Download,
  FileUp,
  Folders,
  FolderPlus,
  History,
  House,
  Languages,
  Monitor,
  PanelLeft,
  Search,
  ChartNoAxesCombined,
  Table2,
  Sun,
  Moon,
  SlidersHorizontal,
  X,
  HardDrive,
  Plus,
  Play,
  Database,
  LoaderCircle,
  CheckCircle2,
  Sparkles,
  SquareTerminal,
  FileText,
  Link2,
} from "lucide-react";
import { SmartContext, type Source } from "./SmartLink";
import { SmartDesk } from "./SmartDesk";
import { Aquarium } from "./Aquarium";
import { Home, Projects } from "./Home";
import { Grid } from "./Grid";
import { TableReadout } from "./Readout";
import { startingColumn } from "./readoutText";
import { Importer } from "./Import";
import { Analysis } from "./Analysis";
import { Workbench } from "./Workbench";
import { ReportButton } from "./ReportPreview";
import { MonthlyOps, PiocLink } from "./MonthlyOps";
import {
  api,
  importOptions,
  type Preview,
  save,
  clean,
  num,
  ops,
  errors,
  methods,
  type Query,
  type Workspace,
  type Project,
  type Result,
  type Spec,
} from "./lib";
import "./style.css";

function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close} aria-label={title}>
      <header className="row between">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function App() {
  const [lang, language] = useState(localStorage.lang ?? "ko");
  const t = useCallback(
    (ko: string, en: string) => (lang === "ko" ? ko : en),
    [lang],
  );
  const [dark, theme] = useState(localStorage.theme === "dark");
  const [collapsed, collapse] = useState(false);
  const [page, setPage] = useState("home"),
    [list, setList] = useState<Project[]>([]),
    [w, workspace] = useState<Workspace | null>(null);
  const [ready, connect] = useState(false),
    [r, engine] = useState(false),
    [busy, loading] = useState(""),
    [msg, notify] = useState("");
  const [modal, dialog] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [pending, pendingFile] = useState<File | null>(null);
  const [focus, select] = useState(0),
    [query, search] = useState<Query>(clean),
    [cmd, find] = useState("");
  const [record, result] = useState<Result | null>(null),
    [job, setJob] = useState("");
  const [newName, name] = useState(""),
    [description, describe] = useState("");
  const working = useRef(false);
  const incoming = useRef(""); // one-time code from PIOC, used after connecting
  const [smart, inspect] = useState<Source | null>(null);
  const [autorun, setAutorun] = useState(false);
  const [suggestion, suggest] = useState<Pick<Spec, "method" | "x" | "y">>();
  const active = smart ? "smart" : page;
  const actions: Record<string, string> = {
    home: t("홈", "Home"),
    projects: t("프로젝트", "Projects"),
    import: t("데이터 가져오기", "Import data"),
    grid: t("데이터 편집", "Data editor"),
    prep: t("데이터 전처리", "Prepare data"),
    analysis: t("분석", "Analysis"),
    workbench: t("결론과 향후 계획", "Insights & plan"),
    smart: t("스마트 AI 분석", "Smart AI analysis"),
    history: t("작업 이력", "History"),
    monthly: t("월간 보고서", "Monthly report"),
  };
  const projectPage =
    !["home", "projects"].includes(active) && smart?.kind !== "monthly" && w;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  const title = `PDAS · ${ready ? actions[active] : t("연결", "Connect")}`;
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (msg) {
      const id = setTimeout(() => notify(""), 5000);
      return () => clearTimeout(id);
    }
  }, [msg]);
  async function run(label: string, fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    loading(label);
    notify("");
    try {
      await fn();
    } catch (e) {
      const code = (e as Error).message;
      if (code === "session") connect(false);
      notify(
        errors(t)[code] ??
          t(
            "입력값을 확인한 후 다시 시도하세요.",
            "Check the input and try again.",
          ),
      );
    } finally {
      working.current = false;
      loading("");
      setJob("");
    }
  }
  async function refresh() {
    const d = await api("projects");
    setList(d.projects);
    engine(d.r);
    connect(true);
  }
  // The analysis is already saved; a failed count must not hide its result.
  const recount = () => void refresh().catch(() => {});
  const init = (key?: string) =>
    run(t("연결 중", "Connecting"), async () => {
      if (key) await api("connect", { key });
      await refresh();
      const code = incoming.current;
      incoming.current = "";
      if (code) {
        const { id } = await api("pioc/open", { code });
        await refresh();
        await load(id, clean, true);
        dialog("");
        inspect(null);
        setPage("monthly");
      }
    });
  useEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    const key = hash.get("access");
    incoming.current = hash.get("pioc") ?? "";
    if (key || incoming.current)
      history.replaceState(null, "", location.pathname);
    void init(key ?? undefined);
  }, []);
  // PIOC sends the next report to this tab: only the hash changes.
  useEffect(() => {
    function arrive() {
      const code = new URLSearchParams(location.hash.slice(1)).get("pioc");
      if (!code) return;
      history.replaceState(null, "", location.pathname);
      if (working.current) {
        notify(
          t(
            "다른 작업이 진행 중입니다. 끝난 뒤 PIOC에서 다시 누르세요.",
            "Another task is running. Start the report again in PIOC when it is done.",
          ),
        );
        return;
      }
      incoming.current = code;
      void init();
    }
    addEventListener("hashchange", arrive);
    return () => removeEventListener("hashchange", arrive);
  });
  function create(f: File | null = null) {
    pendingFile(f);
    name(f ? f.name.replace(/\.[^.]+$/, "").slice(0, 80) : "");
    describe("");
    dialog("new");
  }
  function go(s: string) {
    dialog("");
    if (s === "smart") {
      if (!smart)
        inspect(
          page === "analysis" && record
            ? { kind: "result", record }
            : { kind: "table" },
        );
      return;
    }
    inspect(null);
    suggest(undefined);
    if (s === "import") {
      setFile(null);
      if (!w) {
        create();
        return;
      }
    }
    if (s === "analysis" && page !== "analysis") result(null);
    setPage(s);
  }
  function palette() {
    dialog("palette");
    find("");
  }
  useEffect(() => {
    function hot(e: KeyboardEvent) {
      if (document.querySelector(".reportDialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        palette();
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        w &&
        ["grid", "prep"].includes(active) &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault();
        void edit(e.shiftKey ? "redo" : "undo");
      }
    }
    document.addEventListener("keydown", hot);
    return () => document.removeEventListener("keydown", hot);
  });
  async function load(id: number, q = clean, reset = false) {
    const project: Workspace = await api(
      "projects/" +
        id +
        "?" +
        new URLSearchParams({
          q: q.q,
          page: String(q.page),
          sort: String(q.sort),
          desc: String(q.desc),
        }),
    );
    workspace(project);
    search(q);
    if (reset) {
      suggest(undefined);
      select(project.head ? startingColumn(project) : 0);
      result(null);
      setFile(null);
    } else if (project.head && focus >= project.cols.length) select(0);
    return project;
  }
  const open = (id: number) =>
    run(t("열고 있습니다", "Opening"), async () => {
      const a = await load(id, clean, true);
      dialog("");
      inspect(null);
      setPage(a.monthly ? "monthly" : a.head ? "grid" : "import");
    });
  async function make(n: string, d: string) {
    const { id } = await api("projects", { name: n, description: d });
    await refresh();
    return id;
  }
  const submit = () =>
    run(t("만드는 중", "Creating"), async () => {
      const id = await make(newName, description);
      await load(id, clean, true);
      inspect(null);
      setFile(pending);
      dialog("");
      setPage("import");
    });
  const remove = (id: number) => {
    if (
      confirm(
        t(
          "원본과 이력을 포함한 프로젝트를 삭제할까요?",
          "Delete this project including sources and history?",
        ),
      )
    )
      void run(t("삭제 중", "Deleting"), async () => {
        await api("projects/" + id, undefined, "DELETE");
        if (w?.id === id) workspace(null);
        await refresh();
      });
  };
  function sample(n: string, text: string) {
    void run(t("예제를 불러오고 있습니다", "Loading sample"), async () => {
      const id = await make(
        t("[예제] ", "[Sample] ") + n,
        t("연습용 합성 데이터", "Synthetic example"),
      );
      const form = new FormData();
      form.set("file", new File([text], n + ".csv"));
      const preview: Preview = await api("projects/" + id + "/import", form);
      if (preview.network?.detected)
        form.set(
          "options",
          JSON.stringify(importOptions({}, preview, preview.network.mapping)),
        );
      form.set("mode", "replace");
      await api("projects/" + id + "/import", form);
      await load(id, clean, true);
      await refresh();
      setPage("analysis");
    });
  }
  const edit = (kind: string, props: Record<string, unknown> = {}) =>
    run(t("저장 중", "Saving"), async () => {
      if (!w) return;
      await api("projects/" + w.id + "/edit", {
        rev: w.head,
        kind,
        col: focus,
        ...props,
      });
      await load(
        w.id,
        kind === "addRow"
          ? { ...clean, page: Math.floor(w.quality.count / 80) }
          : kind === "restore"
            ? clean
            : query,
      );
      await refresh();
      result(null);
      if (kind === "restore") setPage("grid");
    });
  const start = (spec: Spec, rev: number) =>
    run(t("분석 중", "Analyzing"), async () => {
      if (!w) return;
      const job = crypto.randomUUID();
      setJob(job);
      const out = await api("projects/" + w.id + "/run", { job, spec, rev });
      await load(w.id, query);
      result(out);
      setPage("analysis");
      recount();
    });
  const download = (fmt: string, id = 0) =>
    run(t("내보내는 중", "Exporting"), async () => {
      if (!w) return;
      const blob = await api(
        "projects/" + w.id + "/export?fmt=" + fmt + "&result=" + id,
      );
      save(blob, (id ? "result-" + id : "data-" + w.id) + "." + fmt);
      dialog("");
    });
  function nav(s: string, icon: ReactNode) {
    return (
      <button
        key={s}
        title={actions[s]}
        aria-label={actions[s]}
        className={"nav " + (active === s ? "current" : "")}
        aria-current={active === s ? "page" : undefined}
        onClick={() => go(s)}
      >
        {icon}
        <span>{actions[s]}</span>
      </button>
    );
  }
  const commands = [
    ...Object.entries(actions)
      .filter(
        ([k]) =>
          k === "monthly"
            ? w?.monthly
            : w?.head || ["home", "projects", "import", "smart"].includes(k),
      )
      .map(([k, label]) => ({ label, fn: () => go(k) })),
    { label: t("새 프로젝트", "New project"), fn: () => create() },
    { label: t("PIOC 연결", "PIOC link"), fn: () => dialog("pioc") },
    ...list.map((p) => ({ label: p.name, fn: () => open(p.id) })),
  ].filter((x) => x.label.toLowerCase().includes(cmd.toLowerCase()));
  if (!ready)
    return (
      <div className="connect">
        <div className="panel">
          <h2>PDAS</h2>
          {busy ? (
            <div className="skeleton" />
          ) : (
            <>
              <p>
                {t(
                  "실행기에서 열린 브라우저로 접속하거나 현재 실행 주소를 붙여넣으세요.",
                  "Use the browser opened by the launcher or paste your current launch URL.",
                )}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = String(
                    new FormData(e.currentTarget).get("code"),
                  );
                  void init(input.split("access=").pop());
                }}
              >
                <input
                  type="password"
                  name="code"
                  aria-label="Access URL"
                  required
                />
                <button className="primary">{t("연결", "Connect")}</button>
              </form>
              {incoming.current && (
                <p>
                  {t(
                    "연결하면 PIOC에서 보낸 월간 보고서가 열립니다.",
                    "The monthly report from PIOC opens once connected.",
                  )}
                </p>
              )}
              {msg}
            </>
          )}
        </div>
      </div>
    );
  return (
    <div className={"shell " + (collapsed ? "collapsed" : "")}>
      <aside className="rail">
        <button className="brand" onClick={() => go("home")}>
          <img src="/whale.svg" width="48" height="48" alt="" />
          <span>
            <b>PDAS</b>
            <small>Data Analysis Studio</small>
          </span>
        </button>
        <div className="group">
          <div className="caps">WORKSPACE</div>
          {nav("home", <House />)}
          {nav("projects", <Folders />)}
          {nav("import", <FileUp />)}
        </div>
        <div className="group">
          <div className="caps">ANALYTICS</div>
          {w?.monthly ? nav("monthly", <FileText />) : null}
          {w?.head ? (
            <>
              {nav("grid", <Table2 />)}
              {nav("prep", <SlidersHorizontal />)}
              {nav("analysis", <ChartNoAxesCombined />)}
              {nav("workbench", <SquareTerminal />)}
            </>
          ) : null}
          {nav("smart", <Sparkles />)}
          {w?.head ? nav("history", <History />) : null}
        </div>
        <div className="group recent">
          <div className="caps">
            {t("최근 프로젝트", "RECENT PROJECTS")}
            <button
              title={t("새 프로젝트", "New project")}
              onClick={() => create()}
            >
              <Plus />
            </button>
          </div>
          {list.length ? (
            list.slice(0, 5).map((p) => (
              <button
                key={p.id}
                className={"nav " + (p.id === w?.id ? "selected" : "")}
                onClick={() => open(p.id)}
              >
                <Database />
                <span>{p.name}</span>
              </button>
            ))
          ) : (
            <small>
              {t(
                "새 프로젝트가 여기에 표시됩니다.",
                "Projects will appear here.",
              )}
            </small>
          )}
        </div>
        <Aquarium {...{ list, t, open }} />
        <div className="local">
          <span className="drive">
            <HardDrive />
          </span>
          <div>
            <b>{t("로컬 워크스페이스", "Local workspace")}</b>
            <small>
              <i />
              {r ? "Rscript · Python" : "Python"}
            </small>
          </div>
        </div>
      </aside>
      <main>
        <header className="top row">
          <button
            title={t("메뉴 전환", "Toggle menu")}
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft />
          </button>
          <span className="divider" />
          {projectPage ? (
            <>
              <button className="crumb" onClick={() => go("projects")}>
                {w.name}
              </button>
              <ChevronRight />
            </>
          ) : null}
          <b>{actions[active]}</b>
          <div className="spacer" />
          <button className="command" onClick={palette}>
            <Search />
            <span>{t("빠른 검색", "Quick search")}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            title="한국어 / English"
            onClick={() => language(lang === "ko" ? "en" : "ko")}
          >
            <Languages />
            {lang === "ko" ? "EN" : "KO"}
          </button>
          <div
            className="theme-picker"
            role="group"
            aria-label={t("화면 테마", "Theme")}
          >
            <button
              data-theme-choice="light"
              aria-label={t("라이트 테마", "Light theme")}
              title={t("라이트 테마", "Light theme")}
              aria-pressed={!dark}
              onClick={() => theme(false)}
            >
              <Sun />
            </button>
            <button
              data-theme-choice="dark"
              aria-label={t("다크 테마", "Dark theme")}
              title={t("다크 테마", "Dark theme")}
              aria-pressed={dark}
              onClick={() => theme(true)}
            >
              <Moon />
            </button>
          </div>
        </header>
        {smart && (
          <SmartDesk
            key={w?.id ?? "empty"}
            {...{ t, w, list, focus, go }}
            initial={smart}
            back={() => inspect(null)}
            chooseProject={(id) =>
              run(t("열고 있습니다", "Opening"), async () => {
                await load(id, clean, true);
                setPage("projects");
                inspect({ kind: "table" });
              })
            }
            showResult={(item) => {
              suggest(undefined);
              result(item);
              setPage("analysis");
              inspect(null);
            }}
            recommend={(index, method, y) => {
              select(index);
              result(null);
              suggest({ method, x: index, y: y ?? (index === 0 ? 1 : 0) });
              setPage("analysis");
              inspect(null);
            }}
            viewColumn={(index, destination) => {
              select(index);
              go(destination);
            }}
          />
        )}
        <SmartContext.Provider value={inspect}>
          <div hidden={!!smart} className={"content " + page}>
            {page === "home" ? (
              <Home
                {...{ list, t, open, remove, go, sample, r }}
                create={() => create()}
                pick={create}
              />
            ) : page === "projects" ? (
              <>
                <div className="row between heroTitle">
                  <h1>{actions.projects}</h1>
                  <div className="row wrap">
                    <button onClick={() => dialog("pioc")}>
                      <Link2 />
                      {t("PIOC 연결", "PIOC link")}
                    </button>
                    <button className="primary" onClick={() => create()}>
                      <FolderPlus />
                      {t("새 프로젝트", "New project")}
                    </button>
                  </div>
                </div>
                <Projects {...{ list, t, open, remove }} />
              </>
            ) : (
              w && (
                <>
                  <div className="row between wrap viewTitle">
                    <div>
                      <h1>{w.name}</h1>
                      <div className="row meta">
                        <CheckCircle2 />
                        {t("자동 저장", "Autosaved")}
                        {w.head > 0 && (
                          <span>
                            · v{w.head}　{num(w.quality.count)}{" "}
                            {t("행", "rows")} × {w.cols.length}{" "}
                            {t("열", "columns")}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="row wrap">
                      {page !== "import" && (
                        <button onClick={() => go("import")}>
                          <FileUp />
                          {actions.import}
                        </button>
                      )}
                      {w.head > 0 && (
                        <>
                          <button onClick={() => dialog("export")}>
                            <Download />
                            {t("내보내기", "Export")}
                          </button>
                          {page !== "analysis" ? (
                            <button
                              className="primary"
                              onClick={() => go("analysis")}
                            >
                              <ChartNoAxesCombined />
                              {t("분석하기", "Analyze")}
                            </button>
                          ) : (
                            <button onClick={() => go("grid")}>
                              <Table2 />
                              {actions.grid}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {page === "import" && (
                    <Importer
                      key={file?.name ?? "empty"}
                      {...{ w, t }}
                      f={file}
                      pick={setFile}
                      done={(analyze) =>
                        run(t("저장 중", "Saving"), async () => {
                          await load(w.id, clean, true);
                          await refresh();
                          setAutorun(analyze);
                          setPage(analyze ? "workbench" : "grid");
                        })
                      }
                    />
                  )}
                  {w.head > 0 && (
                    <>
                      {page === "monthly" && w.monthly && (
                        <MonthlyOps key={w.id} {...{ w, t }} />
                      )}
                      {page === "grid" && (
                        <TableReadout
                          key={w.id}
                          {...{ w, t, focus, select, go }}
                        />
                      )}
                      {["grid", "prep"].includes(page) && (
                        <Grid
                          {...{ w, t, query, focus, edit, go }}
                          busy={!!busy}
                          prep={page === "prep"}
                          setFocus={select}
                          load={(q) =>
                            run(t("조회 중", "Loading"), async () => {
                              await load(w.id, q);
                            })
                          }
                        />
                      )}
                      {page === "analysis" && (
                        <Analysis
                          key={[
                            w.id,
                            suggestion?.method,
                            suggestion?.x,
                            suggestion?.y,
                          ].join("-")}
                          suggestion={suggestion}
                          {...{ w, t, dark, record, r, focus, go, start }}
                          save={download}
                          reporting={modal === "report"}
                          setReporting={(show) => dialog(show ? "report" : "")}
                          analyzing={!!job}
                        />
                      )}
                      {page === "workbench" && (
                        <Workbench
                          key={w.id}
                          {...{ w, t, lang, r, go }}
                          autorun={autorun}
                          started={() => setAutorun(false)}
                          finished={recount}
                          recommend={(index, method, y) => {
                            select(index);
                            result(null);
                            suggest({ method, x: index, y: y ?? (index === 0 ? 1 : 0) });
                            setPage("analysis");
                            inspect(null);
                          }}
                        />
                      )}
                      {page === "history" && (
                        <div className="historyPanels">
                          <section className="panel pad">
                            <h2>{t("최근 분석 50건", "Latest 50 analyses")}</h2>
                            {!w.history.length && (
                              <p>
                                {t(
                                  "분석을 실행하면 여기에 기록됩니다.",
                                  "Run an analysis to see its history.",
                                )}
                              </p>
                            )}
                            {w.history.map((h) => (
                              <button
                                className="entry"
                                key={h.id}
                                onClick={() => {
                                  result(h);
                                  setPage("analysis");
                                }}
                              >
                                <div>
                                  <b>{methods(t)[h.result.spec.method]}</b>
                                  <small>
                                    {h.result.variables.join(", ")} · v
                                    {h.revision} · {h.result.engine} ·{" "}
                                    {h.created} UTC
                                  </small>
                                </div>
                                <ChevronRight />
                              </button>
                            ))}
                          </section>
                          <section className="panel pad">
                            <h2>
                              {t(
                                "최근 데이터 버전 100개",
                                "Latest 100 data versions",
                              )}
                            </h2>
                            {w.steps.map((s) => (
                              <button
                                className="entry"
                                key={s.id}
                                disabled={s.id === w.head}
                                onClick={() =>
                                  confirm(
                                    t(
                                      "이 버전으로 복원할까요?",
                                      "Restore this revision?",
                                    ),
                                  ) && edit("restore", { row: s.id })
                                }
                              >
                                <div>
                                  v{s.id}　
                                  {s.op.file || ops(t)[s.op.kind] || s.op.kind}
                                  <small>
                                    {s.parent ? "v" + s.parent + " → " : ""}v
                                    {s.id}
                                  </small>
                                </div>
                                {s.id === w.head ? <Check /> : <History />}
                              </button>
                            ))}
                          </section>
                        </div>
                      )}
                    </>
                  )}
                </>
              )
            )}
          </div>
        </SmartContext.Provider>
      </main>
      {modal === "new" && (
        <Modal close={() => dialog("")} title={t("새 프로젝트", "New project")}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label>
              {t("프로젝트 이름", "Name")}
              <input
                value={newName}
                onChange={(e) => name(e.target.value)}
                required
                maxLength={80}
                placeholder={t("예: 월간 트래픽 분석", "Monthly traffic")}
              />
            </label>
            <label>
              {t("설명 (선택)", "Description (optional)")}
              <input
                value={description}
                onChange={(e) => describe(e.target.value)}
                maxLength={400}
              />
            </label>
            <button className="primary">
              {t("프로젝트 만들기", "Create project")}
              <ArrowRight />
            </button>
          </form>
        </Modal>
      )}
      {modal === "export" && (
        <Modal
          close={() => dialog("")}
          title={t("내보내기 범위", "Export scope")}
        >
          <div className="stack">
            {record && page === "analysis" && (
              <div className="row between wrap">
                <b>
                  {t("분석 보고서", "Analysis report")} · #{record.id}
                </b>
                <ReportButton
                  t={t}
                  open={() => dialog("report")}
                  disabled={!!job}
                />
              </div>
            )}
            {[0, ...(record ? [record.id] : [])].map((id) => (
              <div key={id} className="row wrap">
                <b>
                  {id
                    ? t("분석 결과만", "Results only")
                    : t("작업표 전체", "Full working table")}
                </b>
                <div className="spacer" />
                {["csv", "xlsx"].map((f) => (
                  <button key={f} onClick={() => download(f, id)}>
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {modal === "pioc" && (
        <Modal close={() => dialog("")} title={t("PIOC 연결", "PIOC link")}>
          <PiocLink t={t} />
        </Modal>
      )}
      {modal === "palette" && (
        <Modal close={() => dialog("")} title={t("빠른 검색", "Quick search")}>
          <input
            placeholder={t("메뉴 및 프로젝트 검색", "Find a page or project")}
            value={cmd}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commands[0]?.fn();
            }}
          />
          {commands.map((c, i) => (
            <button className="entry" key={i} onClick={c.fn}>
              {c.label}
              <ArrowRight />
            </button>
          ))}
        </Modal>
      )}
      {busy && (
        <div className="busy" role="status">
          <LoaderCircle />
          {busy}
          {job && (
            <button onClick={() => void api("cancel/" + job, {}).catch(() => {})}>
              {t("취소", "Cancel")}
            </button>
          )}
        </div>
      )}
      {msg && (
        <div className="toast" role="alert">
          {msg}
          <button onClick={() => notify("")}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
class AppBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const english = document.documentElement.lang === "en";
    return (
      <div className="connect">
        <div className="panel" role="alert">
          <h2>PDAS</h2>
          <p>
            {english
              ? "Could not display this screen. Reload and reopen the project. Unsaved changes may be lost."
              : "화면을 표시하지 못했습니다. 새로고침 후 프로젝트를 다시 여세요. 저장하지 않은 변경 사항은 사라질 수 있습니다."}
          </p>
          <button className="primary" onClick={() => location.reload()}>
            {english ? "Reload" : "새로고침"}
          </button>
        </div>
      </div>
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <AppBoundary>
    <App />
  </AppBoundary>,
);
