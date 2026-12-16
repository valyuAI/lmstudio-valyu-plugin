<div align="center">
  <img src="assets/lmstudioXvalyu.png" alt="LM Studio x Valyu" width="100%"/>
</div>

# Valyu Plugin for LM Studio

An LM Studio plugin that connects your local assistant to [Valyu](https://valyu.ai/) for live search across the web, news, academic papers, patents, clinical trials, and financial datasets—plus full-page extraction, DeepResearch, and standing Monitors.

## Installation

The plugin is available on the [LM Studio Hub](https://lmstudio.ai/valyu/valyu):

- Click **Run in LM Studio**
- Create an API key at [platform.valyu.ai](https://platform.valyu.ai/) and paste it into the plugin settings

## Tools Included

- **`valyu_search`** — Search the live web, news, academic literature, patents, and financial datasets (`POST /v1/search`)
- **`valyu_contents`** — Extract full text or focused summaries from specific URLs (`POST /v1/contents`)
- **`valyu_datasources`** — Look up available Valyu dataset IDs and categories for targeted search
- **`valyu_deepresearch`** — Start, list, cancel, or check DeepResearch tasks (`instant` mode for quick cited answers, or deeper modes with optional PDF output)
- **`valyu_monitor`** — Create, list, pause/resume, update, or delete standing Monitors, inspect matched alerts, and submit match feedback

## How to Use

With the plugin enabled, ask your assistant things like:

- "Use `valyu_search` to find recent papers on solid-state battery electrolytes or Apple's latest earnings."
- "Use `valyu_contents` to pull the full text from https://example.com."
- "Use `valyu_deepresearch` to give me a cited answer on EU AI Act compliance timelines."
- "Create a Valyu Monitor watching arXiv and PubMed for in vivo CRISPR base editing."

## Recommended Models

Use a recent model that supports tool calling, such as:

- **Qwen 4** or **Qwen 3.8**
- **Gemma 4**
- **Granite 4.2**
- **Muse Glimmer**
- **Inkling 2 Mini**

## Known Issues

- **gpt-oss and smaller LLMs**: Smaller models can struggle with tool calling or processing larger results, sometimes looping on tool calls. If you run into this, use a larger tool-capable model or lower **Max Search Results** / **Response Length** in the plugin settings.

## License

ISC
