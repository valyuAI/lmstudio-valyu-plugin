# Changelog

## 1.0.3 - 2026-12-16

### Added
- `valyu_datasources` tool to search and list available Valyu dataset IDs and categories.
- `valyu_deepresearch` tool supporting `create` (with source/date/country filters and PDF output), `status`, `list`, and `cancel`, replacing the deprecated Answer API.
- Valyu Monitor tools (`valyu_monitor_list`, `valyu_monitor_create`, `valyu_monitor_control`, `valyu_monitor_alerts`, `valyu_monitor_feedback`) with `paused_reason`, daily credit pricing, and clinical trial and patent details on alerts.
- Credit cost guidance in tool descriptions for DeepResearch modes and Monitor sources.
- Per-call `response_length` overrides on `valyu_search` and `valyu_contents`.
- Masked API key input (`isProtected: true`) in plugin settings.
- Unit tests (`npm test`) and GitHub Actions CI workflow.

### Changed
- Migrated base URL from `api.valyu.network` to `https://api.valyu.ai` and search from `POST /v1/deepsearch` to `POST /v1/search` (`valyu_search`).
- Kept small-model-friendly integer character limits for `valyu_search` (`short`: 1,000, `medium`: 2,500, `large`: 10,000, `max`: unlimited) while using full-page presets for `valyu_contents`.

### Removed
- Removed deprecated `POST /v1/answer` ("Summary Mode") ahead of its December 17, 2026 sunset.

## 1.0.2
- Initial LM Studio Hub release with `valyu_deepsearch` and `valyu_contents`.
