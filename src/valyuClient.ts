export const DEFAULT_VALYU_BASE_URL = "https://api.valyu.ai";

export type ResponseLength = "short" | "medium" | "large" | "max" | number;
export type SearchType = "all" | "web" | "proprietary" | "news";
export type DeepResearchMode = "instant" | "fast" | "standard" | "heavy" | "max";
export type DeepResearchOutputFormat = "markdown" | "pdf";
export type DigestEvery = "day" | "week" | "month";
export type MonitorAlertStatus =
  | "alert_only"
  | "scheduled"
  | "starting"
  | "started"
  | "failed"
  | "skipped";

export const MONITOR_SOURCES = [
  "arxiv",
  "pubmed",
  "biorxiv",
  "medrxiv",
  "chemrxiv",
  "clinicaltrials",
  "patents_us",
  "patents_eu",
] as const;

export const MONITOR_SOURCE_DAILY_CREDITS: Record<(typeof MONITOR_SOURCES)[number], number> = {
  arxiv: 40,
  pubmed: 20,
  patents_us: 5,
  patents_eu: 5,
  clinicaltrials: 5,
  biorxiv: 5,
  medrxiv: 5,
  chemrxiv: 5,
};

export const MONITOR_ALL_SOURCES_DAILY_CREDITS = Object.values(
  MONITOR_SOURCE_DAILY_CREDITS
).reduce((sum, n) => sum + n, 0);

export const DEEPRESEARCH_MODE_CREDITS: Record<DeepResearchMode, number> = {
  instant: 8,
  fast: 25,
  standard: 100,
  heavy: 500,
  max: 2_500,
};

export interface ApiWarning {
  type?: string;
  message?: string;
  detail?: unknown;
}

export interface SearchParams {
  query: string;
  search_type?: SearchType;
  max_num_results?: number;
  response_length?: ResponseLength;
  fast_mode?: boolean;
  max_price?: number;
  included_sources?: string[];
  excluded_sources?: string[];
  start_date?: string;
  end_date?: string;
  country_code?: string;
  is_tool_call?: boolean;
}

export interface SearchResultItem {
  title?: string;
  url?: string;
  content?: unknown;
  text?: string;
  snippet?: string;
  description?: string;
  full_text?: string;
  body?: string;
  relevance_score?: number;
  author?: string;
  authors?: string[];
  publication_date?: string;
  source?: string;
  doi?: string;
  citation?: string;
}

export interface SearchResponse {
  success?: boolean;
  results?: SearchResultItem[];
  total_results?: number;
  warnings?: ApiWarning[];
  error?: string;
}

export interface ContentsParams {
  urls: string[];
  response_length?: ResponseLength;
  extract_effort?: "auto" | "normal" | "high";
  summary?: boolean | string | Record<string, unknown>;
  max_age?: number;
}

export interface ContentsResultItem {
  url: string;
  final_url?: string;
  title?: string;
  content?: unknown;
  text?: string;
  body?: string;
  summary?: unknown;
  summary_success?: boolean;
  status?: string;
  error?: string;
  author?: string;
  published_date?: string;
  description?: string;
  cache_state?: string;
  crawled_at?: string | null;
}

export interface ContentsResponse {
  success?: boolean;
  results?: ContentsResultItem[];
  contents?: ContentsResultItem[];
  warnings?: ApiWarning[];
  error?: string;
}

export interface DatasourceItem {
  id: string;
  name?: string;
  description?: string;
  category?: string;
  type?: string;
  modality?: string;
  price?: number;
  relevance_score?: number;
}

export interface DatasourcesResponse {
  success?: boolean;
  datasources?: DatasourceItem[];
  results?: DatasourceItem[];
  categories?: Array<{ id: string; name?: string; description?: string }>;
  error?: string;
}

export interface DeepResearchCreateParams {
  query: string;
  mode?: DeepResearchMode;
  output_formats?: DeepResearchOutputFormat[];
  search?: {
    search_type?: SearchType;
    included_sources?: string[];
    excluded_sources?: string[];
    start_date?: string;
    end_date?: string;
    country_code?: string;
  };
}

export interface DeepResearchCreateResponse {
  success?: boolean;
  deepresearch_id?: string;
  status?: string;
  error?: string;
}

export interface DeepResearchSource {
  title?: string;
  url?: string;
  source?: string;
  date?: string;
}

export interface DeepResearchStatusResponse {
  success?: boolean;
  deepresearch_id?: string;
  status?: string;
  output?: unknown;
  pdf_url?: string;
  sources?: DeepResearchSource[];
  usage?: Record<string, unknown>;
  cost?: number;
  warnings?: ApiWarning[];
  error?: string;
}

export interface DeepResearchListItem {
  deepresearch_id: string;
  title?: string;
  query?: string;
  status: string;
  mode?: string;
  public?: boolean;
  created_at: string;
}

export interface MonitorDigestConfig {
  every?: DigestEvery;
  at?: string;
  timezone?: string;
  days?: number[] | null;
  next_run_at?: string | null;
}

export interface MonitorResearchConfig {
  mode?: DeepResearchMode;
  query?: string | null;
  settings?: Record<string, unknown>;
  // Legacy fields accepted in responses for backwards compatibility
  enabled?: boolean;
  run?: "each_item" | "daily";
  run_at?: string | null;
  timezone?: string | null;
  run_every?: DigestEvery | null;
  run_days?: number[] | null;
  next_run_at?: string | null;
}

export interface MonitorExtractConfig {
  schema: Record<string, unknown>;
}

export interface MonitorCreateParams {
  query: string;
  name?: string | null;
  sources?: string[] | null;
  active?: boolean;
  webhook_url?: string | null;
  pause_at?: string | null;
  email_alerts?: boolean;
  email_recipients?: string[] | null;
  deep_research?: Omit<
    MonitorResearchConfig,
    "enabled" | "run" | "run_at" | "timezone" | "run_every" | "run_days" | "next_run_at"
  > | null;
  digest?: Omit<MonitorDigestConfig, "next_run_at"> | null;
  extract?: MonitorExtractConfig | null;
}

export interface MonitorUpdateParams {
  query?: string;
  name?: string | null;
  sources?: string[] | null;
  active?: boolean;
  webhook_url?: string | null;
  pause_at?: string | null;
  email_alerts?: boolean;
  email_recipients?: string[] | null;
  deep_research?: Omit<
    MonitorResearchConfig,
    "enabled" | "run" | "run_at" | "timezone" | "run_every" | "run_days" | "next_run_at"
  > | null;
  digest?: Omit<MonitorDigestConfig, "next_run_at"> | null;
  extract?: MonitorExtractConfig | null;
}

export interface MonitorRecord {
  id: string;
  name: string | null;
  query: string;
  sources?: string[] | null;
  active: boolean;
  paused_reason?: string | null;
  pricing?: Record<string, unknown> | null;
  webhook_url: string | null;
  webhook_secret?: string;
  pause_at?: string | null;
  email_alerts?: boolean;
  email_recipients?: string[] | null;
  deep_research?: MonitorResearchConfig | null;
  digest?: MonitorDigestConfig | null;
  extract?: MonitorExtractConfig | null;
  created_at: string;
  updated_at: string;
}

export interface MonitorListResponse {
  monitors: MonitorRecord[];
  has_more?: boolean;
}

export interface MonitorDeleteResponse {
  id: string;
  deleted: boolean;
}

export interface MonitorWebhookTestResponse {
  delivered: boolean;
  status_code?: number | null;
  error?: string | null;
}

export interface MonitorAlertItem {
  title: string | null;
  url: string | null;
  authors?: string[];
  published_at?: string | null;
  doi?: string | null;
  source?: string | null;
  categories?: string[];
  journal?: string | null;
}

export interface MonitorFeedbackRecord {
  alert_id: string;
  item_title?: string | null;
  is_match: boolean;
  feedback?: string | null;
  created_at?: string | null;
}

export interface MonitorAlertRecord {
  id: string;
  monitor_id: string | null;
  monitor_name: string | null;
  query: string;
  item: MonitorAlertItem;
  clinical_trial?: Record<string, unknown> | null;
  patent?: Record<string, unknown> | null;
  score: number;
  status: MonitorAlertStatus;
  status_reason: string | null;
  deepresearch_id: string | null;
  matched_at: string;
  started_at: string | null;
  feedback?: MonitorFeedbackRecord | null;
  extracted?: unknown;
}

export interface MonitorAlertsListResponse {
  alerts: MonitorAlertRecord[];
  has_more?: boolean;
}

export interface MonitorFeedbackDeleteResponse {
  alert_id: string;
  deleted: boolean;
}

export interface MonitorFeedbackListResponse {
  feedback: MonitorFeedbackRecord[];
  has_more?: boolean;
}

export class ValyuApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
    public readonly code?: string,
    public readonly hint?: string
  ) {
    const parts = [`Valyu API error (${status})`];
    if (code) parts.push(`[${code}]`);
    parts.push(`: ${detail}`);
    if (hint) parts.push(` Hint: ${hint}`);
    super(parts.join(" "));
    this.name = "ValyuApiError";
  }

  static async fromResponse(res: Response): Promise<ValyuApiError> {
    const raw = await res.text();
    let detail = raw || res.statusText || "Request failed";
    let code: string | undefined;
    let hint: string | undefined;

    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      // Monitor uses RFC 9457 Problem Details (detail, title, code, hint, field_errors).
      // Search / Contents / DeepResearch use { error, message, code }.
      detail =
        (res.status === 429 && typeof parsed.message === "string" && parsed.message) ||
        (typeof parsed.detail === "string" && parsed.detail) ||
        (typeof parsed.error === "string" && parsed.error) ||
        (typeof parsed.message === "string" && parsed.message) ||
        (typeof parsed.title === "string" && parsed.title) ||
        detail;
      if (typeof parsed.code === "string") code = parsed.code;
      if (typeof parsed.hint === "string") hint = parsed.hint;
      if (Array.isArray(parsed.field_errors) && parsed.field_errors.length > 0) {
        detail += ` (${JSON.stringify(parsed.field_errors)})`;
      }
    } catch {
      // Non-JSON error body
    }

    return new ValyuApiError(res.status, detail, code, hint);
  }
}

function compact<T extends object>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

function stripUndefined<T extends object>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export class ValyuClient {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl?: string,
    private readonly integration = "lmstudio-valyu-plugin"
  ) {
    this.baseUrl = (baseUrl || DEFAULT_VALYU_BASE_URL).replace(/\/+$/, "");
  }

  private async request<T>(
    path: string,
    init: {
      method: "GET" | "POST" | "PATCH" | "DELETE";
      body?: unknown;
      timeoutMs?: number;
    }
  ): Promise<T> {
    const headers: Record<string, string> = {
      "x-api-key": this.apiKey,
      "X-Valyu-Integration": this.integration,
    };
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method: init.method,
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });

    // 206 = partial success (some sources or URLs failed, body is still usable)
    if (!res.ok && res.status !== 206) {
      throw await ValyuApiError.fromResponse(res);
    }

    return (await res.json()) as T;
  }

  search(params: SearchParams): Promise<SearchResponse> {
    return this.request<SearchResponse>("/v1/search", {
      method: "POST",
      body: compact({ ...params, is_tool_call: true }),
    });
  }

  contents(params: ContentsParams): Promise<ContentsResponse> {
    return this.request<ContentsResponse>("/v1/contents", {
      method: "POST",
      body: compact(params),
      timeoutMs: 60_000,
    });
  }

  // ---------------------------------------------------------------------------
  // Datasources API (/v1/datasources)
  // ---------------------------------------------------------------------------

  listDatasourceCategories(): Promise<DatasourcesResponse> {
    return this.request<DatasourcesResponse>("/v1/datasources/categories", {
      method: "GET",
    });
  }

  listDatasources(category?: string): Promise<DatasourcesResponse> {
    const qs = category ? `?category=${encodeURIComponent(category)}` : "";
    return this.request<DatasourcesResponse>(`/v1/datasources${qs}`, {
      method: "GET",
    });
  }

  searchDatasources(query: string, limit = 10): Promise<DatasourcesResponse> {
    const qs = `?q=${encodeURIComponent(query)}&limit=${limit}`;
    return this.request<DatasourcesResponse>(`/v1/datasources/search${qs}`, {
      method: "GET",
    });
  }

  // ---------------------------------------------------------------------------
  // DeepResearch API (/v1/deepresearch)
  // ---------------------------------------------------------------------------

  createDeepResearch(params: DeepResearchCreateParams): Promise<DeepResearchCreateResponse> {
    return this.request<DeepResearchCreateResponse>("/v1/deepresearch/tasks", {
      method: "POST",
      body: compact(params),
    });
  }

  getDeepResearchStatus(taskId: string): Promise<DeepResearchStatusResponse> {
    return this.request<DeepResearchStatusResponse>(
      `/v1/deepresearch/tasks/${encodeURIComponent(taskId)}/status`,
      { method: "GET" }
    );
  }

  listDeepResearch(limit = 20): Promise<DeepResearchListItem[]> {
    return this.request<DeepResearchListItem[]>(`/v1/deepresearch/list?limit=${limit}`, {
      method: "GET",
    });
  }

  cancelDeepResearch(taskId: string): Promise<unknown> {
    return this.request<unknown>(
      `/v1/deepresearch/tasks/${encodeURIComponent(taskId)}/cancel`,
      { method: "POST" }
    );
  }

  // ---------------------------------------------------------------------------
  // Monitor API (/v1/monitor)
  // ---------------------------------------------------------------------------

  createMonitor(params: MonitorCreateParams): Promise<MonitorRecord> {
    return this.request<MonitorRecord>("/v1/monitor", {
      method: "POST",
      body: stripUndefined(params),
    });
  }

  listMonitors(opts?: { limit?: number; offset?: number }): Promise<MonitorListResponse> {
    const qs = new URLSearchParams();
    if (opts?.limit !== undefined) qs.set("limit", String(opts.limit));
    if (opts?.offset !== undefined) qs.set("offset", String(opts.offset));
    const q = qs.toString();
    return this.request<MonitorListResponse>(`/v1/monitor${q ? `?${q}` : ""}`, {
      method: "GET",
    });
  }

  getMonitor(monitorId: string): Promise<MonitorRecord> {
    return this.request<MonitorRecord>(`/v1/monitor/${encodeURIComponent(monitorId)}`, {
      method: "GET",
    });
  }

  updateMonitor(monitorId: string, params: MonitorUpdateParams): Promise<MonitorRecord> {
    return this.request<MonitorRecord>(`/v1/monitor/${encodeURIComponent(monitorId)}`, {
      method: "PATCH",
      body: stripUndefined(params),
    });
  }

  deleteMonitor(monitorId: string): Promise<MonitorDeleteResponse> {
    return this.request<MonitorDeleteResponse>(`/v1/monitor/${encodeURIComponent(monitorId)}`, {
      method: "DELETE",
    });
  }

  testMonitorWebhook(monitorId: string): Promise<MonitorWebhookTestResponse> {
    return this.request<MonitorWebhookTestResponse>(
      `/v1/monitor/${encodeURIComponent(monitorId)}/webhook/test`,
      { method: "POST", body: {} }
    );
  }

  rotateMonitorWebhookSecret(monitorId: string): Promise<MonitorRecord> {
    return this.request<MonitorRecord>(
      `/v1/monitor/${encodeURIComponent(monitorId)}/webhook/rotate`,
      { method: "POST", body: {} }
    );
  }

  listMonitorAlerts(opts?: {
    monitor_id?: string;
    status?: MonitorAlertStatus;
    since?: string;
    until?: string;
    limit?: number;
    offset?: number;
  }): Promise<MonitorAlertsListResponse> {
    const qs = new URLSearchParams();
    if (opts?.monitor_id !== undefined) qs.set("monitor_id", opts.monitor_id);
    if (opts?.status !== undefined) qs.set("status", opts.status);
    if (opts?.since !== undefined) qs.set("since", opts.since);
    if (opts?.until !== undefined) qs.set("until", opts.until);
    if (opts?.limit !== undefined) qs.set("limit", String(opts.limit));
    if (opts?.offset !== undefined) qs.set("offset", String(opts.offset));
    const q = qs.toString();
    return this.request<MonitorAlertsListResponse>(`/v1/monitor/alerts${q ? `?${q}` : ""}`, {
      method: "GET",
    });
  }

  getMonitorAlert(alertId: string): Promise<MonitorAlertRecord> {
    return this.request<MonitorAlertRecord>(
      `/v1/monitor/alerts/${encodeURIComponent(alertId)}`,
      { method: "GET" }
    );
  }

  submitMonitorFeedback(
    alertId: string,
    params: { is_match: boolean; feedback?: string | null }
  ): Promise<MonitorFeedbackRecord> {
    return this.request<MonitorFeedbackRecord>(
      `/v1/monitor/alerts/${encodeURIComponent(alertId)}/feedback`,
      { method: "POST", body: stripUndefined(params) }
    );
  }

  getMonitorFeedback(alertId: string): Promise<{ feedback: MonitorFeedbackRecord | null }> {
    return this.request<{ feedback: MonitorFeedbackRecord | null }>(
      `/v1/monitor/alerts/${encodeURIComponent(alertId)}/feedback`,
      { method: "GET" }
    );
  }

  deleteMonitorFeedback(alertId: string): Promise<MonitorFeedbackDeleteResponse> {
    return this.request<MonitorFeedbackDeleteResponse>(
      `/v1/monitor/alerts/${encodeURIComponent(alertId)}/feedback`,
      { method: "DELETE" }
    );
  }

  listMonitorFeedback(
    monitorId: string,
    opts?: { limit?: number }
  ): Promise<MonitorFeedbackListResponse> {
    const qs = new URLSearchParams();
    if (opts?.limit !== undefined) qs.set("limit", String(opts.limit));
    const q = qs.toString();
    return this.request<MonitorFeedbackListResponse>(
      `/v1/monitor/${encodeURIComponent(monitorId)}/feedback${q ? `?${q}` : ""}`,
      { method: "GET" }
    );
  }
}
