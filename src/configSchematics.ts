import { createConfigSchematics } from "@lmstudio/sdk";

export const configSchematics = createConfigSchematics()
  .field(
    "valyuApiKey",
    "string",
    {
      displayName: "Valyu API Key",
      hint: "Your Valyu API key for Search, Contents, DeepResearch, and Monitor. Get one at platform.valyu.ai",
      isProtected: true,
    },
    process.env.VALYU_API_KEY || ""
  )
  .field(
    "searchType",
    "select",
    {
      displayName: "Default Search Type",
      hint: "Default search scope: All (web + datasets), Web only, News only, Academic papers, or Financial data. (default: All)",
      options: [
        { value: "general", displayName: "All (Web + Datasets)" },
        { value: "web", displayName: "Web Only" },
        { value: "news", displayName: "News Only" },
        { value: "academic", displayName: "Academic" },
        { value: "financial", displayName: "Financial" },
      ],
    },
    "general"
  )
  .field(
    "maxResults",
    "numeric",
    {
      displayName: "Max Search Results",
      hint: "Maximum number of search results to return: for smaller models, use 3-5; for larger models with bigger context windows, use 10-20. (default: 5)",
      slider: {
        min: 1,
        max: 20,
        step: 1,
      },
      int: true,
    },
    5
  )
  .field(
    "responseLength",
    "select",
    {
      displayName: "Response Length",
      hint: "Control content length per result: 'short' (1,000 chars, best for smaller models), 'medium' (2,500 chars), 'large' (10,000 chars), 'max' (full content). (default: short)",
      options: [
        { value: "short", displayName: "Short" },
        { value: "medium", displayName: "Medium" },
        { value: "large", displayName: "Large" },
        { value: "max", displayName: "Max" },
      ],
    },
    "short"
  )
  .field(
    "fastMode",
    "boolean",
    {
      displayName: "Fast Mode",
      hint: "Enable fast mode for lower latency and shorter, less detailed search results. (default: false)",
    },
    false
  )
  .build();
