# AI Studio & ChatGPT Paste (SiYuan Note Plugin)

Fixes broken KaTeX/MathML math formulas (`rendered` code blocks, scrambled fraction/limit text like `=Δx→0limΔx...`, and shattered inline paragraphs) and ChatGPT paste issues (`\(...\)` / `\[...\]` LaTeX delimiters, consecutive display blocks, CodeMirror `.cm-line` newline collapse, and leaked Mermaid `<style>` CSS) when copying selections or messages from **Google AI Studio**, **ChatGPT**, Gemini, Claude, DeepSeek, and other AI chat web pages directly into **SiYuan Note**.

## Features

- **Select Any Part & Paste Directly**: Select just the paragraphs or proof steps you want and press `Ctrl+V` in SiYuan Note — inline formulas (`$...$`) and display math blocks (`$$...$$`) render natively.
- **Full ChatGPT Support (v1.2.0)**:
  - Converts ChatGPT `\(...\)` and `\[...\]` delimiters (both HTML selections and plain-text Copy button) into native `$...$` and `$$...$$`, splitting consecutive `\[...\]\[...\]` blocks onto separate paragraphs while preserving `> ` prefixes inside blockquotes and `\|` escaping inside table cells.
  - Preserves line breaks inside CodeMirror 6 (`.cm-content` / `.cm-line`) code blocks and detects code block language labels (`C++` -> `cpp`, `python`, `text`, etc.) while stripping `Add to chat` / `Copy code` UI chrome.
  - Strips leaked `svg[id^="chatgpt-mermaid"]` `<style>` CSS blocks and `utm_source=chatgpt.com` tracking parameters.
- **Preserves Inline Paragraphs**: Neutralizes Google AI Studio's `<ms-katex><pre class="rendered">` wrapper before HTML5 `<p>` auto-closing can split sentences apart, and reconstructs LaTeX directly from `<math>` MathML when `<annotation>` is stripped.
- **Fixes CJK Quoted Bold & Google Redirect Links**: Repairs CommonMark CJK bold edge cases (`**“...”**`) and unwraps `google.com/url?q=...` links.

## Installation

1. Locate your SiYuan workspace folder via **Settings -> About -> Workspace Directory**.
2. Extract `package.zip` (or copy the contents of `dist/`) into `{workspace}/data/plugins/siyuan-aistudio-paste/`.
3. Restart SiYuan Note and enable **AI Studio & ChatGPT Paste** under **Settings -> Marketplace -> Downloaded -> Plugins**.
