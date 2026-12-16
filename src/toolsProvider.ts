import { text, tool, ToolsProviderController } from "@lmstudio/sdk";
import { z } from "zod";
import { configSchematics } from "./configSchematics";
import {
  DEFAULT_VALYU_BASE_URL,
  DEEPRESEARCH_MODE_CREDITS,
  MONITOR_ALL_SOURCES_DAILY_CREDITS,
  MONITOR_SOURCE_DAILY_CREDITS,
  MONITOR_SOURCES,
  ValyuApiError,
  ValyuClient,
  type DeepResearchMode,
  type DeepResearchOutputFormat,
  type MonitorAlertRecord,
  type MonitorFeedbackRecord,
  type MonitorRecord,
  type ResponseLength,
  type SearchType,
} from "./valyuClient";
import * as dotenv from "dotenv";
import * as path from "path";

// Load environment variables from the plugin root directory
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const DEEP_RESEARCH_MODES = ["instant", "fast", "standard", "heavy", "max"] as const;
const ALERT_STATUSES = [
  "alert_only",
  "scheduled",
  "starting",
  "started",
  "failed",
  "skipped",
] as const;

const MODE_PRICING_SUMMARY = DEEP_RESEARCH_MODES.map(
  (m) => `${m} (${DEEPRESEARCH_MODE_CREDITS[m].toLocaleString("en-US")} credits)`
).join(", ");

const MONITOR_PRICING_SUMMARY =
  `arxiv (40/day), pubmed (20/day), patents_us/patents_eu/clinicaltrials/biorxiv/medrxiv/chemrxiv (5/day each), or all sources (${MONITOR_ALL_SOURCES_DAILY_CREDITS}/day); JSON extract adds 2 credits/match`;

const monitorResearchSchema = z
  .object({
    mode: z
      .enum(DEEP_RESEARCH_MODES)
      .optional()
      .describe(`DeepResearch mode for triggered tasks: ${MODE_PRICING_SUMMARY}. Default "standard".`),
    query: z
      .string()
      .min(1)
      .max(10_000)
      .nullable()
      .optional()
      .describe("Custom research brief (up to 10,000 chars), or null for the built-in brief."),
    settings: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Passthrough DeepResearch task settings (e.g. output_formats). Replaced whole on update."),
  })
  .strict();

const monitorDigestSchema = z
  .object({
    every: z
      .enum(["day", "week", "month"])
      .optional()
      .describe('Digest cadence: "day" (default), "week", or "month".'),
    at: z
      .string()
      .regex(/^([01][0-9]|2[0-3]):00$/)
      .optional()
      .describe('Whole hour in HH:00 24-hour format (default "09:00").'),
    timezone: z
      .string()
      .max(64)
      .optional()
      .describe('IANA timezone name (e.g. "Europe/London", default "UTC").'),
    days: z
      .array(z.number().int().min(1).max(28))
      .min(1)
      .max(28)
      .nullable()
      .optional()
      .describe('Days the digest runs on (1-7 for "week", 1-28 for "month"; omit for "day").'),
  })
  .strict();

const monitorExtractSchema = z
  .object({
    schema: z
      .record(z.string(), z.unknown())
      .describe(
        'JSON Schema with top-level "type": "object" or "array" to extract structured JSON from each match.'
      ),
  })
  .strict();

/**
 * Search results use small-model-friendly character limits by default
 * (Valyu's string "short" is 25,000 chars/result, which can overwhelm small local models).
 */
export function resolveSearchResponseLength(
  value: string,
  override?: ResponseLength
): ResponseLength {
  if (override !== undefined) return override;
  if (value === "short") return 1_000;
  if (value === "medium") return 2_500;
  if (value === "large" || value === "long") return 10_000;
  if (value === "max") return "max";
  return 1_000;
}

/**
 * Contents extraction is meant to pull full webpages, so it uses Valyu's standard
 * string presets ("short"=25k, "medium"=50k, "large"=100k, "max"=unlimited).
 */
export function resolveContentsResponseLength(
  value: string,
  override?: ResponseLength
): ResponseLength {
  if (override !== undefined) return override;
  if (value === "short" || value === "medium" || value === "large" || value === "max") {
    return value;
  }
  if (value === "long") return "large";
  return "short";
}

function estimateMonitorDailyCredits(sources?: string[] | null): number {
  if (!sources || sources.length === 0) return MONITOR_ALL_SOURCES_DAILY_CREDITS;
  let total = 0;
  for (const s of sources) {
    if (s === "patents") {
      total += MONITOR_SOURCE_DAILY_CREDITS.patents_us + MONITOR_SOURCE_DAILY_CREDITS.patents_eu;
    } else if (s in MONITOR_SOURCE_DAILY_CREDITS) {
      total += MONITOR_SOURCE_DAILY_CREDITS[s as keyof typeof MONITOR_SOURCE_DAILY_CREDITS];
    }
  }
  return total;
}

function formatError(err: unknown, warn: (msg: string) => void, context: string): string {
  if (err instanceof ValyuApiError) {
    warn(`${context}: ${err.message}`);
    return `Error: ${err.message}`;
  }
  const message = err instanceof Error ? err.message : String(err);
  warn(`${context}: ${message}`);
  return `Error: ${context} failed - ${message}`;
}

function formatMonitor(m: MonitorRecord) {
  // Support both the current API shape (separate `digest` and `deep_research: object | null`)
  // and the legacy shape (`deep_research.enabled` / `deep_research.run`).
  const dr = m.deep_research;
  const legacyShape = dr != null && "enabled" in dr;
  const researchEnabled = legacyShape ? Boolean(dr.enabled) : dr != null;
  const isDigest = legacyShape ? dr.run === "daily" : m.digest != null;

  const delivery = isDigest
    ? {
        type: "digest",
        every: (legacyShape ? dr?.run_every : m.digest?.every) ?? "day",
        at: (legacyShape ? dr?.run_at : m.digest?.at) ?? "09:00",
        timezone: (legacyShape ? dr?.timezone : m.digest?.timezone) ?? "UTC",
        days: (legacyShape ? dr?.run_days : m.digest?.days) ?? null,
        next_run_at: (legacyShape ? dr?.next_run_at : m.digest?.next_run_at) ?? null,
      }
    : { type: "each_match" };

  return {
    id: m.id,
    name: m.name,
    query: m.query,
    status: m.active ? "active" : "paused",
    ...(m.paused_reason ? { paused_reason: m.paused_reason } : {}),
    pause_at: m.pause_at ?? null,
    sources: m.sources ?? "all",
    ...(m.pricing
      ? { pricing: m.pricing }
      : { estimated_daily_credits: estimateMonitorDailyCredits(m.sources) }),
    delivery,
    deep_research: researchEnabled
      ? {
          mode: dr?.mode ?? "standard",
          credits_per_run: DEEPRESEARCH_MODE_CREDITS[(dr?.mode ?? "standard") as DeepResearchMode],
          query: dr?.query ?? null,
          settings: dr?.settings ?? {},
        }
      : null,
    extract: m.extract ?? null,
    webhook_url: m.webhook_url,
    ...(m.webhook_secret
      ? {
          webhook_secret: m.webhook_secret,
          webhook_secret_note: "Shown once — store this signing secret now.",
        }
      : {}),
    email_alerts: m.email_alerts ?? false,
    email_recipients: m.email_recipients ?? null,
    created_at: m.created_at,
    updated_at: m.updated_at,
  };
}

function formatAlert(a: MonitorAlertRecord) {
  return {
    id: a.id,
    monitor_id: a.monitor_id,
    monitor_name: a.monitor_name,
    query: a.query,
    status: a.status,
    status_reason: a.status_reason,
    score: a.score,
    matched_at: a.matched_at,
    started_at: a.started_at,
    deepresearch_id: a.deepresearch_id,
    item: a.item,
    ...(a.clinical_trial ? { clinical_trial: a.clinical_trial } : {}),
    ...(a.patent ? { patent: a.patent } : {}),
    ...(a.extracted !== undefined ? { extracted: a.extracted } : {}),
    ...(a.feedback !== undefined ? { feedback: a.feedback } : {}),
  };
}

function formatFeedback(f: MonitorFeedbackRecord) {
  return {
    alert_id: f.alert_id,
    item_title: f.item_title ?? null,
    is_match: f.is_match,
    feedback: f.feedback ?? null,
    created_at: f.created_at ?? null,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function toolsProvider(ctl: ToolsProviderController) {
  const config = ctl.getPluginConfig(configSchematics);

  const apiKey = config.get("valyuApiKey") || process.env.VALYU_API_KEY;
  const baseUrl = process.env.VALYU_BASE_URL || DEFAULT_VALYU_BASE_URL;

  const getClient = (toolName: string): ValyuClient | null => {
    if (!apiKey) return null;
    return new ValyuClient(apiKey, baseUrl, `lmstudio:${toolName}`);
  };

  // ---------------------------------------------------------------------------
  // 1. Search API (POST /v1/search)
  // ---------------------------------------------------------------------------
  const searchTool = tool({
    name: "valyu_search",
    description: text`
      Search across the live web, news, academic papers, patents, and financial datasets using Valyu's Search API (POST /v1/search).
      Returns ranked search results with content, URLs, citations, and metadata for you to reason over.
      Use valyu_datasources to discover exact dataset IDs before filtering included_sources.
      For a synthesized cited answer or deeper multi-step investigation, use valyu_deepresearch instead.
    `,
    parameters: {
      query: z.string().min(1).describe("The search query"),
      search_type: z
        .enum(["all", "web", "proprietary", "news"])
        .optional()
        .describe(
          "Override default search scope: 'all' (web + datasets), 'web', 'proprietary' (datasets only), or 'news'."
        ),
      included_sources: z
        .array(z.string())
        .optional()
        .describe(
          "Optional domains, dataset IDs (e.g. 'valyu/valyu-arxiv'), or presets ('academic', 'finance', 'patent', 'legal', 'health', 'genomics', 'chemistry', 'physics')."
        ),
      excluded_sources: z
        .array(z.string())
        .optional()
        .describe("Optional domains, dataset IDs, or presets to exclude."),
      max_num_results: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe("Optional override for max results (1-20)."),
      response_length: z
        .union([z.enum(["short", "medium", "large", "max"]), z.number().int().min(100)])
        .optional()
        .describe(
          "Optional per-call override for max characters per result (integer char count or 'short'|'medium'|'large'|'max')."
        ),
      start_date: z
        .string()
        .optional()
        .describe("Optional start date filter in YYYY-MM-DD format."),
      end_date: z
        .string()
        .optional()
        .describe("Optional end date filter in YYYY-MM-DD format."),
      country_code: z
        .string()
        .length(2)
        .optional()
        .describe("Optional 2-letter ISO country code (e.g. 'US', 'GB')."),
    },
    implementation: async (
      {
        query,
        search_type,
        included_sources,
        excluded_sources,
        max_num_results,
        response_length,
        start_date,
        end_date,
        country_code,
      },
      { warn }
    ) => {
      const client = getClient("valyu_search");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      const defaultSearchType = config.get("searchType");
      let resolvedSearchType: SearchType = search_type ?? "all";
      let resolvedIncluded = included_sources ? [...included_sources] : undefined;

      if (!search_type && !resolvedIncluded) {
        if (defaultSearchType === "web") {
          resolvedSearchType = "web";
        } else if (defaultSearchType === "news") {
          resolvedSearchType = "news";
        } else if (defaultSearchType === "academic") {
          resolvedIncluded = ["academic"];
        } else if (defaultSearchType === "financial") {
          resolvedIncluded = ["finance"];
        }
      }

      const fastMode = config.get("fastMode") && resolvedSearchType !== "proprietary";

      try {
        const data = await client.search({
          query,
          search_type: resolvedSearchType,
          max_num_results: max_num_results ?? config.get("maxResults"),
          response_length: resolveSearchResponseLength(
            config.get("responseLength"),
            response_length
          ),
          fast_mode: fastMode,
          included_sources: resolvedIncluded,
          excluded_sources,
          start_date,
          end_date,
          country_code,
        });

        if (!data.results || data.results.length === 0) {
          return {
            message: "No results found for your query.",
            suggestion: "Try broadening your search terms or adjusting source filters.",
            ...(data.warnings?.length ? { warnings: data.warnings } : {}),
          };
        }

        const results = data.results.map((result) => {
          let content = "";
          if (result.content !== undefined && result.content !== null) {
            if (typeof result.content === "string") {
              content = result.content;
            } else if (typeof result.content === "object") {
              content = JSON.stringify(result.content, null, 2);
            } else {
              content = String(result.content);
            }
          } else {
            content =
              result.text ||
              result.snippet ||
              result.description ||
              result.full_text ||
              result.body ||
              "";
          }

          return {
            title: result.title || "Untitled",
            url: result.url || "",
            content,
            relevance_score: result.relevance_score,
            author: result.author ?? (result.authors?.length ? result.authors.join(", ") : undefined),
            published_date: result.publication_date,
            source: result.source,
            doi: result.doi,
            citation: result.citation,
          };
        });

        return {
          results,
          total_results: data.total_results ?? results.length,
          ...(data.warnings?.length ? { warnings: data.warnings } : {}),
          hint: `Found ${results.length} results. Cite the URLs above in your answer.`,
        };
      } catch (error) {
        return formatError(error, warn, "valyu_search");
      }
    },
  });

  // ---------------------------------------------------------------------------
  // 2. Contents API (POST /v1/contents)
  // ---------------------------------------------------------------------------
  const contentsTool = tool({
    name: "valyu_contents",
    description: text`
      Extract clean full-page text, metadata, or AI summaries from up to 10 specific URLs using Valyu's Contents API (POST /v1/contents).
      Costs 0.2 credits per extracted URL (0.6 credits with summary). Uses full-page length presets ('short'=25k, 'medium'=50k, 'large'=100k, 'max'=unlimited).
    `,
    parameters: {
      urls: z
        .array(z.string().url())
        .min(1)
        .max(10)
        .describe("Array of 1-10 HTTP/HTTPS URLs to extract content from."),
      summary: z
        .union([z.boolean(), z.string().max(500)])
        .optional()
        .describe(
          "Optional: true for a page summary, or a short instruction string (max 500 chars) for guided extraction."
        ),
      extract_effort: z
        .enum(["auto", "normal", "high"])
        .optional()
        .describe("Extraction effort: 'auto' (default), 'normal', or 'high' for JS-heavy pages."),
      response_length: z
        .union([z.enum(["short", "medium", "large", "max"]), z.number().int().min(100)])
        .optional()
        .describe(
          "Optional per-call override for max characters per URL ('short'=25k, 'medium'=50k, 'large'=100k, 'max'=full, or positive integer)."
        ),
    },
    implementation: async ({ urls, summary, extract_effort, response_length }, { warn }) => {
      const client = getClient("valyu_contents");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        const data = await client.contents({
          urls,
          response_length: resolveContentsResponseLength(
            config.get("responseLength"),
            response_length
          ),
          extract_effort: extract_effort ?? "auto",
          summary,
        });

        const resultsArray = data.results || data.contents;
        if (!resultsArray || resultsArray.length === 0) {
          return {
            message: "No content could be extracted from the provided URLs.",
            suggestion: "Check if the URLs are valid and accessible, or retry with extract_effort='high'.",
          };
        }

        const contents = resultsArray.map((item) => {
          const rawContent = item.content ?? item.text ?? item.body ?? "";
          return {
            url: item.url,
            ...(item.final_url ? { final_url: item.final_url } : {}),
            status: item.status ?? "success",
            ...(item.error ? { error: item.error } : {}),
            title: item.title || "Untitled",
            content: typeof rawContent === "string" ? rawContent : JSON.stringify(rawContent, null, 2),
            ...(item.summary !== undefined
              ? { summary: item.summary, summary_success: item.summary_success }
              : {}),
            metadata: {
              author: item.author,
              published_date: item.published_date,
              description: item.description,
              cache_state: item.cache_state,
              crawled_at: item.crawled_at,
            },
          };
        });

        return {
          contents,
          extracted_count: contents.length,
          total_requested: urls.length,
          ...(data.warnings?.length ? { warnings: data.warnings } : {}),
        };
      } catch (error) {
        return formatError(error, warn, "valyu_contents");
      }
    },
  });

  // ---------------------------------------------------------------------------
  // 3. Datasources API (GET /v1/datasources)
  // ---------------------------------------------------------------------------
  const datasourcesTool = tool({
    name: "valyu_datasources",
    description: text`
      Discover available Valyu dataset IDs for use in valyu_search or valyu_deepresearch included_sources.
      Pass query to semantically search datasets, category to filter by category, or categories_only=true to list categories.
    `,
    parameters: {
      query: z
        .string()
        .min(1)
        .optional()
        .describe("Semantic search query to find relevant dataset IDs (e.g. 'SEC filings', 'clinical trials')."),
      category: z
        .string()
        .min(1)
        .optional()
        .describe("Filter datasets by category ID (ignored if query is set)."),
      categories_only: z
        .boolean()
        .optional()
        .describe("If true, list available datasource categories instead of individual datasets."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Max results when searching by query (1-50, default 10)."),
    },
    implementation: async ({ query, category, categories_only, limit }, { warn }) => {
      const client = getClient("valyu_datasources");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        if (categories_only) {
          return await client.listDatasourceCategories();
        }
        if (query) {
          const res = await client.searchDatasources(query, limit ?? 10);
          const items = res.results ?? res.datasources ?? [];
          return {
            query,
            count: items.length,
            datasources: items,
          };
        }
        const res = await client.listDatasources(category);
        const items = res.datasources ?? res.results ?? [];
        return {
          ...(category ? { category } : {}),
          count: items.length,
          datasources: items,
        };
      } catch (error) {
        return formatError(error, warn, "valyu_datasources");
      }
    },
  });

  // ---------------------------------------------------------------------------
  // 4. DeepResearch API (replaces deprecated Answer API)
  // ---------------------------------------------------------------------------
  const deepResearchTool = tool({
    name: "valyu_deepresearch",
    description: text`
      Create, check, list, or cancel Valyu DeepResearch tasks (POST /v1/deepresearch/tasks).
      Replaces the deprecated Answer API: mode="instant" (default) returns a short cited answer in under ~30 seconds.
      Mode credit costs: ${MODE_PRICING_SUMMARY}.
      Actions:
      - "create" (default): start a research task (supports source/date/country filters and PDF output).
      - "status": fetch a task's progress, report, PDF link, and sources by task_id (also works for Monitor deepresearch_id).
      - "list": list recent DeepResearch tasks to recover a task_id.
      - "cancel": stop a queued or running task by task_id.
    `,
    parameters: {
      action: z
        .enum(["create", "status", "list", "cancel"])
        .optional()
        .describe('"create" (default), "status", "list", or "cancel".'),
      query: z
        .string()
        .min(1)
        .optional()
        .describe('Research question (required when action is "create").'),
      mode: z
        .enum(DEEP_RESEARCH_MODES)
        .optional()
        .describe(`Research depth and credit cost: ${MODE_PRICING_SUMMARY}. Default "instant".`),
      task_id: z
        .string()
        .min(1)
        .optional()
        .describe('DeepResearch task ID (required for "status" and "cancel").'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe('Max recent tasks to return for action="list" (default 20).'),
      search_type: z
        .enum(["all", "web", "proprietary", "news"])
        .optional()
        .describe("Optional source scope filter for research searches."),
      included_sources: z
        .array(z.string())
        .optional()
        .describe("Optional domains, dataset IDs, or presets to include."),
      excluded_sources: z
        .array(z.string())
        .optional()
        .describe("Optional domains, dataset IDs, or presets to exclude."),
      start_date: z
        .string()
        .optional()
        .describe("Optional start date filter (YYYY-MM-DD)."),
      end_date: z
        .string()
        .optional()
        .describe("Optional end date filter (YYYY-MM-DD)."),
      country_code: z
        .string()
        .length(2)
        .optional()
        .describe("Optional 2-letter ISO country code (e.g. 'US', 'GB')."),
      output_formats: z
        .array(z.enum(["markdown", "pdf"]))
        .min(1)
        .optional()
        .describe('Output formats to generate, e.g. ["markdown", "pdf"].'),
    },
    implementation: async (
      {
        action = "create",
        query,
        mode = "instant",
        task_id,
        limit,
        search_type,
        included_sources,
        excluded_sources,
        start_date,
        end_date,
        country_code,
        output_formats,
      },
      { warn }
    ) => {
      const client = getClient("valyu_deepresearch");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        if (action === "list") {
          const tasks = await client.listDeepResearch(limit ?? 20);
          return {
            count: tasks.length,
            tasks: tasks.map((t) => ({
              deepresearch_id: t.deepresearch_id,
              status: t.status,
              mode: t.mode,
              title: t.title || t.query || "(untitled)",
              created_at: t.created_at,
            })),
          };
        }

        if (action === "cancel") {
          if (!task_id) {
            return 'Error: task_id is required when action is "cancel".';
          }
          await client.cancelDeepResearch(task_id);
          return {
            deepresearch_id: task_id,
            status: "cancelled",
            message: `DeepResearch task ${task_id} cancelled.`,
          };
        }

        if (action === "status") {
          if (!task_id) {
            return 'Error: task_id is required when action is "status".';
          }
          const status = await client.getDeepResearchStatus(task_id);
          return {
            deepresearch_id: status.deepresearch_id ?? task_id,
            status: status.status,
            ...(status.output !== undefined ? { output: status.output } : {}),
            ...(status.pdf_url ? { pdf_url: status.pdf_url } : {}),
            ...(status.sources?.length ? { sources: status.sources } : {}),
            ...(status.cost !== undefined ? { cost_usd: status.cost } : {}),
            ...(status.warnings?.length ? { warnings: status.warnings } : {}),
            ...(status.error ? { error: status.error } : {}),
          };
        }

        if (!query) {
          return 'Error: query is required when action is "create".';
        }

        const searchFilters = {
          ...(search_type ? { search_type } : {}),
          ...(included_sources?.length ? { included_sources } : {}),
          ...(excluded_sources?.length ? { excluded_sources } : {}),
          ...(start_date ? { start_date } : {}),
          ...(end_date ? { end_date } : {}),
          ...(country_code ? { country_code } : {}),
        };

        const created = await client.createDeepResearch({
          query,
          mode: mode as DeepResearchMode,
          ...(output_formats?.length
            ? { output_formats: output_formats as DeepResearchOutputFormat[] }
            : {}),
          ...(Object.keys(searchFilters).length > 0 ? { search: searchFilters } : {}),
        });

        const createdId = created.deepresearch_id;
        if (!createdId) {
          return `Error: Failed to create DeepResearch task${created.error ? ` - ${created.error}` : ""}.`;
        }

        const modeCredits = DEEPRESEARCH_MODE_CREDITS[mode as DeepResearchMode];

        // For instant mode, poll briefly until completion so the model gets the answer in one turn.
        if (mode === "instant") {
          const deadline = Date.now() + 45_000;
          while (Date.now() < deadline) {
            await sleep(2_000);
            const current = await client.getDeepResearchStatus(createdId);
            if (
              current.status === "completed" ||
              current.status === "failed" ||
              current.status === "cancelled"
            ) {
              return {
                deepresearch_id: createdId,
                status: current.status,
                mode,
                mode_credits: modeCredits,
                output: current.output,
                ...(current.pdf_url ? { pdf_url: current.pdf_url } : {}),
                sources: current.sources ?? [],
                ...(current.warnings?.length ? { warnings: current.warnings } : {}),
                ...(current.error ? { error: current.error } : {}),
              };
            }
          }
          return {
            deepresearch_id: createdId,
            status: "running",
            mode,
            mode_credits: modeCredits,
            hint: `Task is still running. Call valyu_deepresearch with action="status" and task_id="${createdId}" to retrieve the result.`,
          };
        }

        return {
          deepresearch_id: createdId,
          status: created.status ?? "queued",
          mode,
          mode_credits: modeCredits,
          hint: `DeepResearch task started (${modeCredits} credits). Check progress with action="status" or stop it with action="cancel" using task_id="${createdId}".`,
        };
      } catch (error) {
        return formatError(error, warn, "valyu_deepresearch");
      }
    },
  });

  // ---------------------------------------------------------------------------
  // 5. Monitor API (/v1/monitor)
  // ---------------------------------------------------------------------------
  const monitorListTool = tool({
    name: "valyu_monitor_list",
    description: text`
      List your organisation's standing Valyu Monitors (newest first), or fetch a single monitor by monitor_id.
      Includes status, paused_reason (if auto-paused), and estimated daily credit cost.
    `,
    parameters: {
      monitor_id: z
        .string()
        .min(1)
        .optional()
        .describe("If provided, fetch this single monitor UUID instead of listing."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe("Max monitors to return when listing (1-100, default 50)."),
      offset: z
        .number()
        .int()
        .min(0)
        .max(10_000)
        .optional()
        .describe("Pagination offset when listing (default 0)."),
    },
    implementation: async ({ monitor_id, limit, offset }, { warn }) => {
      const client = getClient("valyu_monitor_list");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        if (monitor_id) {
          const monitor = await client.getMonitor(monitor_id);
          return formatMonitor(monitor);
        }
        const res = await client.listMonitors({ limit, offset });
        return {
          count: res.monitors.length,
          has_more: Boolean(res.has_more),
          monitors: res.monitors.map(formatMonitor),
        };
      } catch (error) {
        return formatError(error, warn, "valyu_monitor_list");
      }
    },
  });

  const monitorCreateTool = tool({
    name: "valyu_monitor_create",
    description: text`
      Create a standing Valyu Monitor (POST /v1/monitor) that watches newly published items and records matches as alerts.
      Daily credit cost: ${MONITOR_PRICING_SUMMARY}. DeepResearch runs are billed separately by mode (${MODE_PRICING_SUMMARY}).
      Available sources: ${MONITOR_SOURCES.join(", ")}. Omit sources or pass null to watch all available sources.
      Delivery & actions are independent:
      - deep_research: null (default, alerts only) or an object { mode, query, settings } to run DeepResearch on matches.
      - digest: null (default, each match as it happens) or { every, at, timezone, days } to batch matches into a scheduled digest.
      - extract: { schema } to extract structured JSON from each match (requires deep_research: null and digest: null).
    `,
    parameters: {
      query: z
        .string()
        .min(1)
        .max(2_000)
        .describe("Plain-language standing query describing what to watch for (1-2,000 chars)."),
      name: z
        .string()
        .min(1)
        .max(120)
        .nullable()
        .optional()
        .describe("Optional human-readable label (1-120 chars)."),
      sources: z
        .array(z.string().min(1))
        .min(1)
        .nullable()
        .optional()
        .describe(
          `Optional source IDs to pin (${MONITOR_SOURCES.join(", ")}). Omit or null for all available sources.`
        ),
      active: z
        .boolean()
        .optional()
        .describe("False creates the monitor paused. Default true."),
      webhook_url: z
        .string()
        .url()
        .max(2_048)
        .nullable()
        .optional()
        .describe("HTTPS public URL to receive Standard Webhooks signed alert deliveries."),
      pause_at: z
        .string()
        .nullable()
        .optional()
        .describe("ISO 8601 timestamp with timezone when the monitor auto-pauses (up to 366 days ahead)."),
      email_alerts: z
        .boolean()
        .optional()
        .describe("Email matches (each-match monitors or alert-only digests; refused on research digests)."),
      email_recipients: z
        .array(z.string().email())
        .max(20)
        .nullable()
        .optional()
        .describe("Organisation member emails receiving alert emails (up to 20); null sends to owner only."),
      deep_research: monitorResearchSchema
        .nullable()
        .optional()
        .describe("Null (default) for alerts only, or an object to run DeepResearch on matches."),
      digest: monitorDigestSchema
        .nullable()
        .optional()
        .describe("Null (default) for each match as it happens, or a schedule object to batch matches."),
      extract: monitorExtractSchema
        .nullable()
        .optional()
        .describe("Structured JSON output schema for each match (requires deep_research: null and digest: null)."),
    },
    implementation: async (args, { warn }) => {
      const client = getClient("valyu_monitor_create");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        const monitor = await client.createMonitor({
          query: args.query,
          name: args.name,
          sources: args.sources,
          active: args.active,
          webhook_url: args.webhook_url,
          pause_at: args.pause_at,
          email_alerts: args.email_alerts,
          email_recipients: args.email_recipients,
          deep_research: args.deep_research !== undefined ? args.deep_research : null,
          digest: args.digest !== undefined ? args.digest : null,
          extract: args.extract,
        });
        return {
          message: "Monitor created.",
          monitor: formatMonitor(monitor),
        };
      } catch (error) {
        return formatError(error, warn, "valyu_monitor_create");
      }
    },
  });

  const monitorControlTool = tool({
    name: "valyu_monitor_control",
    description: text`
      Manage an existing Valyu Monitor: update its settings, pause or resume it, delete it, send a test webhook, or rotate its webhook signing secret.
      Only perform the specific action the user requested.
    `,
    parameters: {
      monitor_id: z.string().min(1).describe("The monitor UUID."),
      action: z
        .enum(["update", "pause", "resume", "delete", "test_webhook", "rotate_webhook_secret"])
        .describe("Action to perform on the monitor."),
      query: z.string().min(1).max(2_000).optional(),
      name: z.string().min(1).max(120).nullable().optional(),
      sources: z.array(z.string().min(1)).min(1).nullable().optional(),
      active: z.boolean().optional(),
      webhook_url: z.string().url().max(2_048).nullable().optional(),
      pause_at: z.string().nullable().optional(),
      email_alerts: z.boolean().optional(),
      email_recipients: z.array(z.string().email()).max(20).nullable().optional(),
      deep_research: monitorResearchSchema.nullable().optional(),
      digest: monitorDigestSchema.nullable().optional(),
      extract: monitorExtractSchema.nullable().optional(),
    },
    implementation: async (args, { warn }) => {
      const client = getClient("valyu_monitor_control");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        switch (args.action) {
          case "pause": {
            const monitor = await client.updateMonitor(args.monitor_id, { active: false });
            return { message: "Monitor paused.", monitor: formatMonitor(monitor) };
          }
          case "resume": {
            const monitor = await client.updateMonitor(args.monitor_id, { active: true });
            return { message: "Monitor resumed.", monitor: formatMonitor(monitor) };
          }
          case "update": {
            const patch = {
              query: args.query,
              name: args.name,
              sources: args.sources,
              active: args.active,
              webhook_url: args.webhook_url,
              pause_at: args.pause_at,
              email_alerts: args.email_alerts,
              email_recipients: args.email_recipients,
              deep_research: args.deep_research,
              digest: args.digest,
              extract: args.extract,
            };
            if (!Object.values(patch).some((v) => v !== undefined)) {
              return 'Error: action "update" requires at least one field to change.';
            }
            const monitor = await client.updateMonitor(args.monitor_id, patch);
            return { message: "Monitor updated.", monitor: formatMonitor(monitor) };
          }
          case "delete": {
            const res = await client.deleteMonitor(args.monitor_id);
            return {
              id: res.id,
              deleted: res.deleted,
              message: res.deleted
                ? `Monitor ${res.id} deleted. Existing alerts remain accessible.`
                : `Monitor ${res.id} was not deleted.`,
            };
          }
          case "test_webhook": {
            const res = await client.testMonitorWebhook(args.monitor_id);
            return {
              delivered: res.delivered,
              status_code: res.status_code ?? null,
              error: res.error ?? null,
            };
          }
          case "rotate_webhook_secret": {
            const monitor = await client.rotateMonitorWebhookSecret(args.monitor_id);
            return {
              message: "Webhook secret rotated (the previous secret is immediately invalid).",
              monitor: formatMonitor(monitor),
            };
          }
        }
      } catch (error) {
        return formatError(error, warn, "valyu_monitor_control");
      }
    },
  });

  const monitorAlertsTool = tool({
    name: "valyu_monitor_alerts",
    description: text`
      List matched Valyu Monitor alerts (newest first) with optional filters, or fetch a single alert by alert_id.
      If an alert has a deepresearch_id, inspect its report using valyu_deepresearch with action="status".
    `,
    parameters: {
      alert_id: z
        .string()
        .min(1)
        .optional()
        .describe("If provided, fetch this single alert UUID instead of listing."),
      monitor_id: z.string().min(1).optional().describe("Filter alerts by monitor UUID."),
      status: z.enum(ALERT_STATUSES).optional().describe("Filter alerts by status."),
      since: z
        .string()
        .optional()
        .describe("Inclusive ISO 8601 date or date-time lower bound on matched_at."),
      until: z
        .string()
        .optional()
        .describe("Exclusive ISO 8601 date or date-time upper bound on matched_at."),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).max(100_000).optional(),
    },
    implementation: async ({ alert_id, monitor_id, status, since, until, limit, offset }, { warn }) => {
      const client = getClient("valyu_monitor_alerts");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        if (alert_id) {
          const alert = await client.getMonitorAlert(alert_id);
          return formatAlert(alert);
        }
        const res = await client.listMonitorAlerts({
          monitor_id,
          status,
          since,
          until,
          limit,
          offset,
        });
        return {
          count: res.alerts.length,
          has_more: Boolean(res.has_more),
          alerts: res.alerts.map(formatAlert),
        };
      } catch (error) {
        return formatError(error, warn, "valyu_monitor_alerts");
      }
    },
  });

  const monitorFeedbackTool = tool({
    name: "valyu_monitor_feedback",
    description: text`
      Submit, read, delete, or list match-quality feedback on Valyu Monitor alerts.
    `,
    parameters: {
      action: z.enum(["submit", "get", "delete", "list"]).describe("Feedback operation."),
      alert_id: z
        .string()
        .min(1)
        .optional()
        .describe("Alert UUID (required for submit, get, delete)."),
      monitor_id: z
        .string()
        .min(1)
        .optional()
        .describe("Monitor UUID (required for list)."),
      is_match: z
        .boolean()
        .optional()
        .describe("True if good match, false if false positive (required for submit)."),
      feedback: z
        .string()
        .max(1_000)
        .nullable()
        .optional()
        .describe("Optional short explanation (up to 1,000 chars, for submit)."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(1_000)
        .optional()
        .describe("Max feedback entries for list (1-1,000, default 100)."),
    },
    implementation: async ({ action, alert_id, monitor_id, is_match, feedback, limit }, { warn }) => {
      const client = getClient("valyu_monitor_feedback");
      if (!client) {
        return "Error: Valyu API key not configured. Set it in plugin settings (get one at platform.valyu.ai).";
      }

      try {
        switch (action) {
          case "submit": {
            if (!alert_id) return 'Error: alert_id is required for action "submit".';
            if (is_match === undefined) return 'Error: is_match is required for action "submit".';
            const fb = await client.submitMonitorFeedback(alert_id, { is_match, feedback });
            return { message: "Feedback saved.", feedback: formatFeedback(fb) };
          }
          case "get": {
            if (!alert_id) return 'Error: alert_id is required for action "get".';
            const res = await client.getMonitorFeedback(alert_id);
            return {
              alert_id,
              feedback: res.feedback ? formatFeedback(res.feedback) : null,
            };
          }
          case "delete": {
            if (!alert_id) return 'Error: alert_id is required for action "delete".';
            const res = await client.deleteMonitorFeedback(alert_id);
            return { alert_id: res.alert_id, deleted: res.deleted };
          }
          case "list": {
            if (!monitor_id) return 'Error: monitor_id is required for action "list".';
            const res = await client.listMonitorFeedback(monitor_id, { limit });
            return {
              count: res.feedback.length,
              has_more: Boolean(res.has_more),
              feedback: res.feedback.map(formatFeedback),
            };
          }
        }
      } catch (error) {
        return formatError(error, warn, "valyu_monitor_feedback");
      }
    },
  });

  return [
    searchTool,
    contentsTool,
    datasourcesTool,
    deepResearchTool,
    monitorListTool,
    monitorCreateTool,
    monitorControlTool,
    monitorAlertsTool,
    monitorFeedbackTool,
  ];
}
