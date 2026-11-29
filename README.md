# AI Studio Selection Paste (SiYuan Note Plugin)

Fixes broken KaTeX math formulas (`rendered` code blocks, scrambled fraction/limit text like `=Δx→0limΔx...`, and shattered inline paragraphs) when copying partial text selections from **Google AI Studio** (`aistudio.google.com`), Gemini, ChatGPT, Claude, DeepSeek, and other KaTeX/MathJax web pages directly into **SiYuan Note**.

## Features

- **Select Any Part & Paste Directly**: Select just the paragraphs or proof steps you want and press `Ctrl+V` in SiYuan Note — inline formulas (`$...$`) and display math blocks (`$$...$$`) render natively.
- **Preserves Inline Paragraphs**: Neutralizes Google AI Studio's `<ms-katex><pre class="rendered">` wrapper before HTML5 `<p>` auto-closing can split sentences apart.
- **Clean Code Blocks & Tables**: Strips `<ms-code-block>` toolbar/button noise while preserving code language labels, and escapes `|` inside inline math within Markdown tables (`$|x|$` -> `$\|x\|$`).
- **Fixes CJK Quoted Bold & Google Redirect Links**: Repairs CommonMark CJK bold edge cases (`**“...”**`) and unwraps `google.com/url?q=...` links.

## Installation

1. Locate your SiYuan workspace folder via **Settings -> About -> Workspace Directory**.
2. Extract `package.zip` (or copy the contents of `dist/`) into `{workspace}/data/plugins/siyuan-aistudio-paste/`.
3. Restart SiYuan Note and enable **AI Studio Selection Paste** under **Settings -> Marketplace -> Downloaded -> Plugins**.
