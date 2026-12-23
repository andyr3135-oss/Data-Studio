import test from "node:test";
import assert from "node:assert/strict";
import { api, errors } from "../../apps/frontend/src/lib.ts";

const ko = (a) => a;
const wait = AbortSignal.timeout;
const net = globalThis.fetch;
// A server that accepts the request and never answers.
const silent = (calls) => (url, init) => {
  calls.push(url);
  return new Promise((_, no) =>
    init.signal?.addEventListener("abort", () => no(init.signal.reason)),
  );
};
function setup(t, fetcher) {
  const limits = [];
  const alive = setInterval(() => {}, 1000);
  AbortSignal.timeout = (ms) => {
    limits.push(ms);
    return wait.call(AbortSignal, 15);
  };
  globalThis.fetch = fetcher;
  t.after(() => {
    clearInterval(alive);
    AbortSignal.timeout = wait;
    globalThis.fetch = net;
  });
  return limits;
}
const settle = (p) =>
  Promise.race([
    p.then(
      () => "ok",
      (e) => e.message,
    ),
    new Promise((ok) => setTimeout(() => ok("still waiting"), 300)),
  ]);

test("a request without an answer ends with its own message", async (t) => {
  setup(t, silent([]));
  assert.equal(await settle(api("projects")), "slow");
  assert.ok(errors(ko).slow);
});

test("an answer that stops halfway also ends", async (t) => {
  setup(t, async (_, init) => ({
    ok: true,
    json: () => silent([])("", init),
  }));
  assert.equal(await settle(api("projects")), "slow");
});

test("limits stay above what the server allows itself", async (t) => {
  const limits = setup(t, silent([]));
  for (const path of ["projects/1/run", "projects/1/explain", "smart/brief", "projects/1/diagnose", "projects/1/import", "lines/import", "projects/1?q="])
    await settle(api(path, {}));
  const [run, explain, brief, diagnose, load, lines, view] = limits;
  assert.ok(run > 20_000 && explain > 60_000 && brief > 60_000);
  assert.ok(diagnose > run && load > 30_000 && lines > 40_000 && view > 60_000);
});

test("giving up on a calculation also cancels it on the server", async (t) => {
  const calls = [];
  setup(t, silent(calls));
  assert.equal(await settle(api("projects/1/run", { job: "j-1" })), "slow");
  assert.deepEqual(calls, ["/api/projects/1/run", "/api/cancel/j-1"]);
});

test("a stopped server is not reported as wrong input", async (t) => {
  setup(t, async () => {
    throw new TypeError("Failed to fetch");
  });
  assert.equal(await settle(api("projects")), "offline");
  assert.ok(errors(ko).offline);
});

test("server codes and answers are unchanged", async (t) => {
  setup(t, async () => ({ ok: false, json: async () => ({ error: "stale" }) }));
  assert.equal(await settle(api("projects/1/edit", {})), "stale");
  globalThis.fetch = async () => ({ ok: false, json: async () => { throw new SyntaxError("x"); } });
  assert.equal(await settle(api("projects")), "server");
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ id: 3 }) });
  assert.deepEqual(await api("projects"), { id: 3 });
});
