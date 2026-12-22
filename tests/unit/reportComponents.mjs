// Load the same local report components in Node without a server or DOM.
import { createRequire, registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
const root = new URL("../../apps/frontend/src/", import.meta.url);
const web = createRequire(new URL("../package.json", root));
const ts = web("typescript");
const { createElement } = web("react");
const { renderToStaticMarkup } = web("react-dom/server");

export function render(component, props) {
  return renderToStaticMarkup(createElement(component, props));
}

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.startsWith(root.href) &&
      specifier.startsWith("./") &&
      !specifier.endsWith(".ts")
    ) {
      const file = new URL(specifier + ".tsx", context.parentURL);
      return next(specifier + (existsSync(file) ? ".tsx" : ".ts"), context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith("?raw"))
      return {
        format: "module",
        shortCircuit: true,
        source: 'export default ""',
      };
    if (!url.startsWith(root.href) || !url.endsWith(".tsx"))
      return next(url, context);
    const { outputText } = ts.transpileModule(
      readFileSync(new URL(url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      },
    );
    return { format: "module", shortCircuit: true, source: outputText };
  },
});
export const { OperationsReport, OperationsSummary, OperationsDetails } =
  await import(new URL("OperationsReport.tsx", root));
export const { ReviewBody } = await import(new URL("LineReview.tsx", root));
export const { Analysis } = await import(new URL("Analysis.tsx", root));
export const { TableReadout, ResultReadout } = await import(
  new URL("Readout.tsx", root)
);
export const { ReportPreview } = await import(
  new URL("ReportPreview.tsx", root)
);
export const { monthlyDemo } = await import(new URL("LinePortfolio.tsx", root));
export const { GroupBars } = await import(new URL("GroupChart.tsx", root));
hooks.deregister();
