# Universal AI Smart Paste (SiYuan Note Plugin)

**Universal AI Smart Paste** (`通用 AI 智能粘贴`, package `siyuan-aistudio-paste`) fixes broken math formulas, collapsed or untyped code blocks, missing SVG/Mermaid diagrams, and messy HTML layout when copying partial selections or full messages from **Google AI Studio**, **ChatGPT**, **DeepSeek**, **Gemini**, **Claude**, **Kimi**, and other KaTeX/MathJax web pages directly into **SiYuan Note**.

## Supported Platforms

- **Google AI Studio** (`aistudio.google.com`) & **Gemini**
- **ChatGPT** (`chatgpt.com` / `chat.openai.com`)
- **DeepSeek** (`chat.deepseek.com`)
- **Claude**, **Kimi**, **Grok**, and general KaTeX / MathJax / LaTeX blogs & docs

## Detailed Features

### 1. Full Math Formula Restoration (Inline & Block)
- **LaTeX `\(...\)` & `\[...\]` Support (ChatGPT / Plain Text)**: Automatically converts both HTML-selection and Copy-button `\(...\)` / `\[...\]` into SiYuan native `$...$` and `$$...$$`, splitting consecutive `\[...\]\[...\]prose` onto separate blocks, preserving `> ` blockquote prefixes, escaping `\|` in table cells, and strictly leaving LaTeX source code inside code blocks untouched.
- **KaTeX / MathML Reconstruction (Google AI Studio)**: Neutralizes `<ms-katex><pre class="rendered">` before HTML5 `DOMParser` splits sentences apart, eliminates `katex-mathml` + `katex-html` double-text duplication (`x0x0`, `××`), and reconstructs LaTeX (`\frac`, `\lim`, `\prod`, `\sum`, `\left(...\right)`, matrices, cases, CJK `\text{...}`) directly from `<math>` MathML even when `<annotation>` is stripped.
- **SiYuan Lute Currency Guard**: Automatically wraps digit-initial inline formulas (`$0$` -> `${0}$`, `$99$` -> `${99}$`) so SiYuan renders them as math rather than currency prices while keeping literal text like `$50`–`$100` untouched.

### 2. Code Block Preservation & 3-Tier Language Detection
- **3-Tier Language Recognition**:
  1. Explicit `language-*` / `hljs` classes, `data-language` attributes, or AI UI header bars (`</> C++` -> `cpp`, `Python`, `JavaScript`, `HTML`, `Markdown`, `LaTeX`, `纯文本` -> `text`).
  2. Synchronizes bare `<pre><code>` HTML blocks with ` ```lang ` fences from the same clipboard's `text/plain`.
  3. High-precision content syntax inference for partial selections (`python`, `javascript`, `typescript`, `html`, `css`, `cpp`, `latex`, `markdown`, `json`, `sql`, `bash`, `go`, `rust`, `java`).
- **ChatGPT CodeMirror 6 & Multi-Line Python Recovery**: Extracts `.cm-line` and nested `<div>` lines cleanly and recovers line breaks/indentation from `text/plain` if ChatGPT collapsed multi-line Python onto one line.
- **DeepSeek `.md-code-block` Support**: Absorbs `.md-code-block-banner` / `.md-code-block-infostring` language headers and action buttons (`复制`, `下载`) without dropping line 1 (such as Prism `<span class="token table-header">` Markdown table headers).
- **Safe Inline Code**: Preserves inline `<code class="rendered">` (e.g. `` `const a = $1` ``, regexes, `` `<br>` ``) cleanly in backticks.

### 3. SVG Vector Graphics, Mermaid Diagrams & Charts
- Converts real `<svg>` illustrations, ChatGPT Mermaid flowcharts (including `<foreignObject>` labels), and data-visualization `<svg>` charts into clean self-contained `data:image/svg+xml;base64,...` images so they render visually instead of disappearing or dumping raw axis numbers/CSS.
- Strips leaked `#chatgpt-mermaid-...{font-family:...}` CSS text blocks if the clipboard omits the `<svg>` wrapper.

### 4. Rich Text, Links & Safe Pass-Through
- Fixes CJK flanking quoted bold (`**“...”**`), preserves `aria-checked="true"` task list checkboxes, removes UI icons/buttons, unwraps `google.com/url?q=...` redirects, and strips `utm_source=chatgpt.com`.
- Leaves internal SiYuan block copies, file/image pastes, Word/Excel HTML, and regular web pages completely untouched.

## Installation & Usage

1. Install **Universal AI Smart Paste** (`通用 AI 智能粘贴`) from SiYuan Marketplace (or extract `package.zip` / copy `dist/` into `{workspace}/data/plugins/siyuan-aistudio-paste/`).
2. Copy any selection or response from Google AI Studio, ChatGPT, DeepSeek, etc., and press `Ctrl+V` in SiYuan Note.
3. Optional hotkey `⇧⌘V` forces smart clean paste manually; configure individual toggles in plugin settings.
