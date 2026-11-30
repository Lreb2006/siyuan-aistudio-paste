# 通用 AI 智能粘贴（Universal AI Smart Paste）

专为 **思源笔记** 打造的通用 AI 智能粘贴插件（插件 ID：`siyuan-aistudio-paste`），全面适配 **Google AI Studio、ChatGPT、DeepSeek、Gemini、Claude、Kimi** 等主流 AI 对话网页。无论是鼠标**局部划选复制**还是点击网页**“复制”按钮**，回到思源按 `Ctrl + V` 即可自动完成公式还原、代码块语言与换行恢复、矢量图表渲染与排版清洗。

## 支持平台

- **Google AI Studio**（`aistudio.google.com`）与 **Gemini**
- **ChatGPT**（`chatgpt.com` / `chat.openai.com`）
- **DeepSeek**（`chat.deepseek.com`）
- **Claude、Kimi、Grok** 及其他包含 KaTeX / MathJax / LaTeX 公式的技术网页

---

## 详细功能说明

### 一、全场景数学公式智能还原（行内 + 块级）
- **ChatGPT `\(...\)` 与 `\[...\]` 语法自动转换（HTML + 纯文本双支持）**：
  - 自动将 ChatGPT 划选 HTML 与消息复制按钮中的 `\(...\)` / `\[...\]`（含跨 `<span>` 拆分公式）转为思源原生 `$...$` 与 `$$...$$`。
  - **粘连公式智能拆分**：自动拆开 `\[...\]\[...\]正文` 等粘连段落，独立成块。
  - **引用块与表格兼容**：完整保留引用块内每行的 `> ` 前缀，并自动转义表格内公式的竖线（如 `$|x|$` -> `$\|x\|$`），防止撑裂表格列。
  - **严格保护源码**：`<pre>`、```` ``` ```` 代码块及行内反引号内的 LaTeX 源码（如 `\begin{aligned}...\end{aligned}`）保持原样，绝不误转换。
- **Google AI Studio KaTeX / MathML 逆向重建与防断行**：
  - 在 HTML 解析前预先解包 `<ms-katex><pre class="rendered">`，彻底解决行内公式把一句话撕成多段或出现 `rendered` 代码块的问题。
  - 当网页剥离 `<annotation encoding="application/x-tex">` 时，内置 `mathmlToLatex` 引擎直接从 `<math>` 语义树重建分式 `\frac`、上下标、极限 `\lim`、连乘求和 `\prod`/`\sum`、伸缩括号 `\left(...\right)`、矩阵、分段函数与公式内中文 `\text{...}`，杜绝 `x0x0`、`00`、`××` 公式重影。
- **纯数字公式防误判**：自动将 `$0$`、`$99$` 等纯数字公式包裹为 `${0}$`、`${99}$` 以避开思源 Lute 的货币识别规则，同时不影响正文中 `$50`–`$100` 等正常价格文本。

### 二、代码块自动识别语言 & 换行恢复
- **三层代码块语言自动识别**：
  1. **显式标识与网页顶栏提取**：识别 `language-*` / `hljs` 类名、`data-language`，以及 AI Studio `<mat-expansion-panel-header>`、ChatGPT（如 `</> C++` -> `cpp`、`Python`、`JavaScript`、`HTML`、`LaTeX`、`纯文本` -> `text`）与 DeepSeek `.md-code-block-infostring` 顶栏语言标签（并清理 `Add to chat`、`Copy code`、`复制`、`下载` 等按钮噪点）。
  2. **剪贴板纯文本围栏同步**：当网页 HTML 中的 `<pre><code>` 不带语言类名时，自动匹配同次剪贴板 `text/plain` 中的 ```` ```python ```` 等围栏标记补全语言。
  3. **语法特征智能推断**：在仅局部选中代码、缺少顶栏与围栏时，自动根据语法特征识别 `python`、`javascript`、`typescript`、`html`、`css`、`cpp`、`latex`、`markdown`、`json`、`sql`、`bash`、`go`、`rust`、`java` 等（普通无高亮文本块保持空白语言标签）。
- **ChatGPT CodeMirror 6 / Python 多行换行恢复**：解析 `.cm-line` 与嵌套 `<div>` 行结构，并在 HTML 换行被压扁为单行时自动从剪贴板纯文本精准还原多行缩进与空行。
- **DeepSeek 代码块专项修复**：完整识别 `.md-code-block` 容器与邻接语言顶栏（避免语言名变成多余段落），同时保护 Markdown 代码块首行 `<span class="token table-header">` 不被误删。
- **行内代码严格保留**：保护 `<code class="rendered">`（如 `` `const a = $1` ``、正则表达式、`` `<br>` ``、`inline code`）保持反引号行内代码形式。

### 三、Mermaid 流程图、SVG 矢量图与可视化图表保留
- **原生 SVG 图形/图表嵌入渲染**：自动识别网页中的 Mermaid 流程图（含 `<foreignObject>` 中文节点标签）、SVG 矢量图与数据可视化图表，将其打包为带完整尺寸与 `viewBox` 的内嵌矢量图像（`data:image/svg+xml;base64,...`），避免变成空白或散落出坐标轴纯数字文本，同时忽略按钮小图标 SVG。
- **泄露 CSS 清理兜底**：当剪贴板丢失 `<svg>` 标签仅残留 `#chatgpt-mermaid-...{font-family:...}` CSS 文本时自动剔除，防止大段样式源码刷屏。

### 四、富文本排版增强与安全边界
- **中文引号加粗修复**：自动修复 `在分子中**“减去一项，再补回一项”**` 等因紧邻中文字符而失效的 CommonMark 粗体语法。
- **任务列表与链接清洗**：保留 `aria-checked="true"` 任务列表勾选状态；自动解包 `google.com/url?q=...` 重定向链接，移除链接中的 `utm_source=chatgpt.com` 追踪参数。
- **零侵入边界控制**：仅对 AI 对话网页及含公式/代码特征的内容生效，**完全不影响**思源内部块复制粘贴、本地图片/文件粘贴、Word/Excel 文档粘贴及普通网页富文本粘贴。

---

## 使用说明

1. 在思源集市安装并启用 **通用 AI 智能粘贴**（或在插件面板随时开关各项细节功能）。
2. 在 Google AI Studio、ChatGPT、DeepSeek 等网页框选任意部分内容或点击消息复制按钮，切回思源笔记按 `Ctrl + V` 即可自动修复。
3. 如需强制对任意剪贴板内容执行智能清洗，可使用内置命令 / 快捷键 `⇧⌘V`（可在思源快捷键设置中自定义）。
