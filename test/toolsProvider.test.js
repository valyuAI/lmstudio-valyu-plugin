const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const {
  toolsProvider,
  resolveSearchResponseLength,
  resolveContentsResponseLength,
} = require("../dist/toolsProvider");

function makeController(overrides = {}) {
  const defaults = {
    valyuApiKey: "test-api-key",
    searchType: "general",
    maxResults: 5,
    responseLength: "short",
    fastMode: false,
    ...overrides,
  };
  return {
    getPluginConfig: () => ({
      get: (key) => defaults[key],
    }),
  };
}

describe("response length resolution", () => {
  it("uses small-model-friendly integer limits for search", () => {
    assert.equal(resolveSearchResponseLength("short"), 1000);
    assert.equal(resolveSearchResponseLength("medium"), 2500);
    assert.equal(resolveSearchResponseLength("large"), 10000);
    assert.equal(resolveSearchResponseLength("long"), 10000);
    assert.equal(resolveSearchResponseLength("max"), "max");
    assert.equal(resolveSearchResponseLength("short", 4000), 4000);
  });

  it("uses full-page string presets for contents", () => {
    assert.equal(resolveContentsResponseLength("short"), "short");
    assert.equal(resolveContentsResponseLength("medium"), "medium");
    assert.equal(resolveContentsResponseLength("large"), "large");
    assert.equal(resolveContentsResponseLength("long"), "large");
    assert.equal(resolveContentsResponseLength("max"), "max");
    assert.equal(resolveContentsResponseLength("short", 8000), 8000);
  });
});

describe("toolsProvider", () => {
  const originalFetch = global.fetch;
  let calls = [];

  beforeEach(() => {
    calls = [];
    global.fetch = async (url, init = {}) => {
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ url, method: init.method, headers: init.headers, body });

      if (url.endsWith("/v1/search")) {
        return new Response(
          JSON.stringify({
            results: [
              { title: "Paper 1", url: "https://arxiv.org/abs/1", content: "Body", relevance_score: 0.9 },
            ],
            total_results: 1,
          }),
          { status: 206 }
        );
      }

      if (url.endsWith("/v1/contents")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                url: "https://example.com",
                final_url: "https://example.com/article",
                title: "Example",
                content: "Full webpage content",
                status: "success",
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (url.includes("/v1/datasources/search")) {
        return new Response(
          JSON.stringify({
            results: [{ id: "valyu/valyu-sec-filings", name: "SEC Filings", relevance_score: 0.95 }],
          }),
          { status: 200 }
        );
      }

      if (url.endsWith("/v1/deepresearch/tasks") && init.method === "POST") {
        return new Response(
          JSON.stringify({ success: true, deepresearch_id: "dr_1", status: "queued" }),
          { status: 200 }
        );
      }

      if (url.includes("/v1/deepresearch/list")) {
        return new Response(
          JSON.stringify([
            { deepresearch_id: "dr_1", title: "AI Report", status: "completed", mode: "fast", created_at: "2026-12-15T10:00:00Z" },
          ]),
          { status: 200 }
        );
      }

      if (url.endsWith("/v1/deepresearch/tasks/dr_1/cancel")) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }

      if (url.includes("/v1/monitor/alerts") && init.method === "GET") {
        return new Response(
          JSON.stringify({
            alerts: [
              { id: "al_1", item: { title: "Trial" }, clinical_trial: { nct_id: "NCT05556512", phases: ["PHASE3"] } },
              { id: "al_2", item: { title: "Patent" }, patent: { patent_uid: "US:12345678", kind_code: "B2" } },
            ],
            has_more: false,
          }),
          { status: 200 }
        );
      }

      if (url.endsWith("/v1/monitor/mon_priced")) {
        return new Response(
          JSON.stringify({ id: "mon_priced", active: true, sources: ["arxiv"], pricing: { daily_credits: 33 } }),
          { status: 200 }
        );
      }

      if (url.endsWith("/v1/monitor") && init.method === "GET") {
        return new Response(
          JSON.stringify({
            monitors: [
              {
                id: "mon_1",
                name: "CRISPR",
                query: "CRISPR base editing",
                sources: ["arxiv", "pubmed"],
                active: false,
                paused_reason: "insufficient_credits",
                webhook_url: null,
                deep_research: null,
                digest: null,
                created_at: "2026-12-15T10:00:00Z",
                updated_at: "2026-12-15T12:00:00Z",
              },
            ],
            has_more: false,
          }),
          { status: 200 }
        );
      }

      return new Response(JSON.stringify({ detail: "Not found", code: "not_found" }), { status: 404 });
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("registers all 9 tools", async () => {
    const tools = await toolsProvider(makeController());
    const names = tools.map((t) => t.name);
    assert.deepEqual(names, [
      "valyu_search",
      "valyu_contents",
      "valyu_datasources",
      "valyu_deepresearch",
      "valyu_monitor_list",
      "valyu_monitor_create",
      "valyu_monitor_control",
      "valyu_monitor_alerts",
      "valyu_monitor_feedback",
    ]);
  });

  it("sends integer response_length for search and string preset for contents", async () => {
    const tools = Object.fromEntries((await toolsProvider(makeController())).map((t) => [t.name, t]));
    const warn = () => {};

    const s = await tools.valyu_search.implementation({ query: "CRISPR" }, { warn });
    assert.equal(s.results.length, 1);
    assert.equal(calls[0].url, "https://api.valyu.ai/v1/search");
    assert.equal(calls[0].body.response_length, 1000);

    const c = await tools.valyu_contents.implementation({ urls: ["https://example.com"] }, { warn });
    assert.equal(c.contents[0].final_url, "https://example.com/article");
    assert.equal(calls[1].url, "https://api.valyu.ai/v1/contents");
    assert.equal(calls[1].body.response_length, "short");
  });

  it("supports datasources lookup, deepresearch filters/list/cancel, and monitor paused_reason + credits", async () => {
    const tools = Object.fromEntries((await toolsProvider(makeController())).map((t) => [t.name, t]));
    const warn = () => {};

    const ds = await tools.valyu_datasources.implementation({ query: "SEC filings" }, { warn });
    assert.equal(ds.datasources[0].id, "valyu/valyu-sec-filings");

    const drCreate = await tools.valyu_deepresearch.implementation(
      {
        action: "create",
        query: "Compare solid-state batteries",
        mode: "fast",
        included_sources: ["academic"],
        start_date: "2025-01-01",
        output_formats: ["markdown", "pdf"],
      },
      { warn }
    );
    assert.equal(drCreate.deepresearch_id, "dr_1");
    assert.equal(drCreate.mode_credits, 25);
    const drCall = calls.find((c) => c.url.endsWith("/v1/deepresearch/tasks"));
    assert.deepEqual(drCall.body.output_formats, ["markdown", "pdf"]);
    assert.deepEqual(drCall.body.search.included_sources, ["academic"]);

    const drList = await tools.valyu_deepresearch.implementation({ action: "list" }, { warn });
    assert.equal(drList.count, 1);

    const drCancel = await tools.valyu_deepresearch.implementation(
      { action: "cancel", task_id: "dr_1" },
      { warn }
    );
    assert.equal(drCancel.status, "cancelled");

    const monList = await tools.valyu_monitor_list.implementation({}, { warn });
    assert.equal(monList.monitors[0].paused_reason, "insufficient_credits");
    assert.equal(monList.monitors[0].estimated_daily_credits, 60);
  });

  it("returns trial and patent details on alerts, and API pricing on monitors", async () => {
    const tools = Object.fromEntries((await toolsProvider(makeController())).map((t) => [t.name, t]));
    const warn = () => {};

    const { alerts } = await tools.valyu_monitor_alerts.implementation({}, { warn });
    assert.equal(alerts[0].clinical_trial.nct_id, "NCT05556512");
    assert.equal(alerts[1].patent.patent_uid, "US:12345678");
    assert.equal("patent" in alerts[0], false);

    const monitor = await tools.valyu_monitor_list.implementation({ monitor_id: "mon_priced" }, { warn });
    assert.equal(monitor.pricing.daily_credits, 33);
    assert.equal("estimated_daily_credits" in monitor, false);
  });
});
