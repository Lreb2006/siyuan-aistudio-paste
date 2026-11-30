# AI Studio & ChatGPT 智能粘贴（SiYuan 插件）

解决从 **Google AI Studio**、**ChatGPT**（以及 Gemini、Claude、DeepSeek、Kimi 等 AI 对话网页）选中复制或点击复制并粘贴到思源笔记时，数学公式变成 `rendered` 代码块、显示为 `\(...\)` / `\[...\]` 原始源码、公式重影（如 `x0x0`、`××`）、行内公式断行、代码块丢换行以及 Mermaid SVG 样式泄露的问题。

## 核心功能

- **局部选区即拷即贴**：无需再手动逐个修改公式，直接选中需要的任意几步推导或点击复制，`Ctrl + C` / `Ctrl + V` 即可在思源中完美渲染为原生行内公式 `$...$` 与公式块 `$$...$$`。
- **ChatGPT 全面兼容（v1.2.0 新增）**：
  - 自动将 ChatGPT 剪贴板 HTML 与纯文本复制按钮中的 `\(...\)` 和 `\[...\]` 还原为原生 `$...$` 与 `$$...$$`，同时严格保护 `<pre>` / ```` ``` ```` 与行内代码里的 LaTeX 源码不被误转换。
  - 自动拆分粘连的连续块级公式（如 `\[...\]\[...\]正文`），并完整保留引用块（`>`）公式前缀与表格单元格（`|`）公式转义。
  - 恢复 ChatGPT CodeMirror 6（`.cm-content` / `.cm-line`）代码块的全部换行与缩进，识别顶栏语言标识（如 `</> C++` -> `cpp`、`python`、`纯文本` -> `text`），清理 `Add to chat` / `Copy code` 按钮噪点。
  - 自动剔除 ChatGPT Mermaid 图表泄露的 `#chatgpt-mermaid-...` `<style>` CSS 代码与链接中的 `utm_source=chatgpt.com` 追踪参数。
- **完整 MathML -> LaTeX 逆向重建引擎**：针对 Google AI Studio 前端安全过滤器剥离 `<annotation encoding="application/x-tex">` 的情况，直接从底层 `<math>` 语义树重建分式 `\frac`、上下标、导数撇号、极限 `\lim`、连乘求和 `\prod`/`\sum`、伸缩括号 `\left(...\right)`、矩阵、分段函数及公式内中文 `\text{...}`。
- **思源 Lute 细节适配**：
  - 自动将纯数字公式（如 `$0$`、`$99$`）包裹为 `${0}$`、`${99}$`，防止被思源当作货币金额漏渲染。
  - 自动修复中文引号加粗（如 `在分子中**“减去一项，再补回一项”**`）及解包 Google 跳转链接 `google.com/url?q=...`。
  - 仅对 AI 对话网页或含网页数学公式的内容生效，不影响思源内部块复制粘贴、图片粘贴、Word/Excel 粘贴及普通网页富文本粘贴。

## 使用说明

1. 在集市安装并启用 **AI Studio & ChatGPT 智能粘贴** 插件。
2. 在 Google AI Studio、ChatGPT 等网页直接框选任意部分内容复制（或点击 ChatGPT 复制按钮），回到思源笔记编辑器按 `Ctrl + V` 即可自动完成公式与排版修复。
3. 可在插件设置面板中按需开关各项细分增强，也可使用命令/快捷键 `⇧⌘V`（Windows 下 `Ctrl + Shift + V` 可在思源快捷键设置中自定义）手动触发智能清洗粘贴。
