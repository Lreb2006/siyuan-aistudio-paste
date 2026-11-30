import { mathmlElementToLatex } from "./mathmlToLatex";

export interface PastePluginSettings {
  enabled: boolean;
  alsoFixGeneralKatex: boolean;
  fixCjkBoldQuotes: boolean;
  cleanGoogleRedirect: boolean;
  showToast: boolean;
}

export const DEFAULT_SETTINGS: PastePluginSettings = {
  enabled: true,
  alsoFixGeneralKatex: true,
  fixCjkBoldQuotes: true,
  cleanGoogleRedirect: true,
  showToast: false,
};

export interface LuteLike {
  HTML2Md(html: string): string;
}

export interface ConvertOptions {
  settings?: Partial<PastePluginSettings>;
  domParser?: (html: string) => Document;
  lute?: LuteLike | null;
  force?: boolean;
}

interface MathTokenEntry {
  token: string;
  latex: string;
  isBlock: boolean;
  inTable: boolean;
}

const AI_STUDIO_HTML_RE =
  /<ms-(?:katex|cmark-node|code-block|thought-chunk|prompt-chunk|chat-turn|grounding)\b|<(?:pre|code)\b[^>]*\bclass\s*=\s*["'][^"']*\brendered\b|aistudio\.google\.com|<math-(?:inline|block)\b|<model-response\b|\bdata-math\s*=/i;

const CHATGPT_HTML_RE =
  /chatgpt-mermaid|utm_source=chatgpt|data-message-author-role|class\s*=\s*["'][^"']*\b(?:cm-content|cm-line|cm-editor|md-code-block|md-code-block-banner|ds-markdown)\b|\bdata-start\s*=\s*["']\d+["'][^>]*\bdata-end\s*=\s*["']\d+["']/i;

const GENERAL_MATH_HTML_RE =
  /class\s*=\s*["'][^"']*\b(?:katex|katex-display|katex-mathml|math-inline|math-block|math-display|MathJax)\b|<annotation\b[^>]*encoding\s*=\s*["']application\/x-tex["']|<\/?(?:[a-z0-9]+:)?math[\s>]|<mjx-container\b|\bdata-(?:tex|latex)\s*=|<script\b[^>]*type\s*=\s*["']math\/tex/i;

const LATEX_PAREN_BRACKET_RE =
  /(?<!\\)\\\[[\s\S]+?\\\]|(?<!\\)\\\([^\n]+?\\\)/;

const OFFICE_OR_IDE_HTML_RE =
  /xmlns:(?:w|o|v|x)\s*=|urn:schemas-microsoft-com:office|\bmso-[a-z-]+\s*:|wps-office/i;

const ICON_NOISE_TEXTS = new Set([
  "content_copy",
  "copy",
  "copy code",
  "复制代码",
  "复制",
  "下载",
  "运行",
  "折叠",
  "展开",
  "add to chat",
  "ask chatgpt",
  "询问 chatgpt",
  "copied",
  "check",
  "download",
  "play_arrow",
  "expand_more",
  "expand_less",
  "chevron_right",
  "chevron_left",
  "wrap_text",
  "open_in_new",
  "edit",
  "编辑",
  "share",
  "more_vert",
  "code",
  "图表",
  "diagram",
  "preview",
  "use code with caution.",
  "use code with caution",
]);

const MATH_SELECTOR = [
  "[data-ms-katex]",
  "ms-katex",
  "math-block",
  "math-inline",
  ".katex-display",
  ".math-block",
  ".math-display",
  ".math-inline",
  "[data-math]",
  "[data-tex]",
  "[data-latex]",
  "mjx-container",
  "script[type^='math/tex']",
  ".katex",
  "math",
].join(", ");

const INLINE_FLOW_TAGS = new Set([
  "SPAN",
  "STRONG",
  "B",
  "EM",
  "I",
  "DEL",
  "S",
  "U",
  "SUB",
  "SUP",
  "MARK",
  "CODE",
  "A",
  "KBD",
  "BR",
  "MS-KATEX",
  "MATH-INLINE",
]);

function hasLatexParenOrBracketMathInText(text: string): boolean {
  if (!text) return false;
  const stripped = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/~~~[\s\S]*?~~~/g, "")
    .replace(/`[^`\n]+`/g, "");
  return LATEX_PAREN_BRACKET_RE.test(stripped);
}

function hasLatexParenOrBracketMathInHTML(html: string): boolean {
  if (!html) return false;
  const stripped = html
    .replace(/<pre\b[\s\S]*?<\/pre>/gi, "")
    .replace(/<code\b[\s\S]*?<\/code>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "");
  return LATEX_PAREN_BRACKET_RE.test(stripped);
}

/**
 * Check whether a clipboard payload should be intercepted and converted.
 */
export function shouldTransformClipboard(
  html: string,
  plain: string,
  siyuanHTML: string | undefined,
  rawSettings?: Partial<PastePluginSettings>,
  force = false
): boolean {
  const settings: PastePluginSettings = { ...DEFAULT_SETTINGS, ...rawSettings };
  if (!force && !settings.enabled) {
    return false;
  }
  if (siyuanHTML && siyuanHTML.trim() !== "") {
    return false;
  }
  if (!html || html.trim() === "") {
    if (force && Boolean(plain && plain.trim() !== "")) {
      return true;
    }
    return settings.alsoFixGeneralKatex && hasLatexParenOrBracketMathInText(plain);
  }
  if (!force && OFFICE_OR_IDE_HTML_RE.test(html)) {
    return false;
  }
  if (AI_STUDIO_HTML_RE.test(html) || CHATGPT_HTML_RE.test(html)) {
    return true;
  }
  if (
    (settings.alsoFixGeneralKatex || force) &&
    (GENERAL_MATH_HTML_RE.test(html) || hasLatexParenOrBracketMathInHTML(html))
  ) {
    return true;
  }
  return force;
}

/**
 * Neutralize `<pre>` inside `<ms-katex>` or `<pre class="rendered">` wrapping `.katex`
 * BEFORE HTML5 `DOMParser` runs, preventing `<p>` auto-closing around inline formulas.
 */
export function preSanitizeRawHTML(rawHTML: string): string {
  if (!rawHTML) return "";
  let html = rawHTML
    .replace(/<!--StartFragment-->/gi, "")
    .replace(/<!--EndFragment-->/gi, "");

  // 1. Rewrite <ms-katex ...>...</ms-katex> and any inner <pre> to <span>
  html = html.replace(/<ms-katex\b([^>]*)>([\s\S]*?)<\/ms-katex>/gi, (_match, attrs: string, inner: string) => {
    const safeInner = inner
      .replace(/<pre\b([^>]*)>/gi, '<span data-ms-katex-pre="1"$1>')
      .replace(/<\/pre>/gi, "</span>");
    return `<span data-ms-katex="1"${attrs}>${safeInner}</span>`;
  });

  // 2. Handle partial selection boundaries where <ms-katex> was truncated, leaving <pre class="rendered"> around .katex
  html = html.replace(
    /<pre\b([^>]*\bclass\s*=\s*["'][^"']*\brendered\b[^"']*["'][^>]*)>((?:(?!<\/pre>)[\s\S])*?\bkatex\b(?:(?!<\/pre>)[\s\S])*?)<\/pre>/gi,
    '<span data-ms-katex-pre="1"$1>$2</span>'
  );

  return html;
}

function isDisplayMathElement(el: Element): boolean {
  if (el.closest("td, th, h1, h2, h3, h4, h5, h6, a, dt, summary")) {
    return false;
  }

  const inlineAttr = el.getAttribute("inline");
  if (inlineAttr !== null) {
    return inlineAttr === "false";
  }

  const tagLower = el.tagName.toLowerCase();
  if (tagLower === "math-inline") return false;
  if (tagLower === "math-block") return true;

  if (el.classList.contains("math-inline") || el.classList.contains("inline")) {
    return false;
  }

  if (
    el.classList.contains("katex-display") ||
    el.classList.contains("math-display") ||
    el.classList.contains("math-block") ||
    el.classList.contains("block") ||
    el.classList.contains("display") ||
    el.getAttribute("display") === "block" ||
    (tagLower === "mjx-container" && el.getAttribute("display") === "true")
  ) {
    return true;
  }

  if (tagLower === "script") {
    return /mode\s*=\s*display/i.test(el.getAttribute("type") || "");
  }

  if (el.querySelector('.katex-display, .math-display, .math-block, math[display="block"]')) {
    return true;
  }

  return false;
}

function isEmptyKatexShell(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  const isShell =
    tag === "ms-katex" ||
    el.hasAttribute("data-ms-katex") ||
    el.hasAttribute("data-ms-katex-pre");
  if (!isShell) return false;
  return (el.textContent || "").trim() === "" && !el.querySelector(".katex, math, annotation");
}

function findTrailingEmptyKatexShell(p: HTMLElement): Element | null {
  let cursor: Element | null = p;
  while (cursor && cursor.lastElementChild) {
    const last: Element = cursor.lastElementChild;
    const childList = Array.from(cursor.childNodes);
    const trailingNodes = childList.slice(childList.indexOf(last) + 1);
    if (trailingNodes.some((n) => (n.textContent || "").trim() !== "")) {
      return null;
    }
    if (isEmptyKatexShell(last)) {
      return last;
    }
    cursor = last;
  }
  return null;
}

/**
 * Fallback repair when HTML already passed through SiYuan's `DOMParser` before plugin interception,
 * which splits `<p>...<ms-katex><pre class="rendered">...</pre></ms-katex>...</p>` into sibling nodes.
 */
export function repairSplitInlineMathParagraphs(root: HTMLElement): void {
  const paragraphs = Array.from(root.querySelectorAll("p"));
  for (const p of paragraphs) {
    if (!p.isConnected) continue;

    let guard = 0;
    while (guard++ < 32) {
      const emptyShell = findTrailingEmptyKatexShell(p);
      if (!emptyShell) break;

      // Find next meaningful sibling after <p>
      let sibling = p.nextSibling;
      while (sibling && sibling.nodeType === 3 && (sibling.textContent || "") === "") {
        sibling = sibling.nextSibling;
      }
      if (!sibling || sibling.nodeType !== 1) break;

      const sibEl = sibling as HTMLElement;
      const sibTag = sibEl.tagName.toLowerCase();
      const hasKatex = Boolean(sibEl.querySelector(".katex, math, annotation"));
      const isBrokenMathPre =
        hasKatex &&
        (sibTag === "pre" ||
          sibTag === "ms-katex" ||
          sibEl.hasAttribute("data-ms-katex") ||
          sibEl.hasAttribute("data-ms-katex-pre"));

      if (!isBrokenMathPre || isDisplayMathElement(sibEl)) {
        break;
      }

      // Extract the inner .katex (avoiding duplicate <strong> wrapper created by HTML5 adoption agency)
      const katexNode =
        sibEl.querySelector(".katex-display, .katex, math") || sibEl;
      emptyShell.appendChild(katexNode);
      sibEl.remove();

      // Absorb following inline nodes (and empty trailing <p></p> created by orphaned </p>) back into <p>
      while (p.nextSibling) {
        const next = p.nextSibling;
        if (next.nodeType === 3) {
          p.appendChild(next);
          continue;
        }
        if (next.nodeType === 1) {
          const nextEl = next as HTMLElement;
          if (INLINE_FLOW_TAGS.has(nextEl.tagName)) {
            p.appendChild(nextEl);
            continue;
          }
          if (nextEl.tagName === "P" && (nextEl.textContent || "").trim() === "" && nextEl.children.length === 0) {
            nextEl.remove();
            continue;
          }
        }
        break;
      }
    }
  }
}

const KNOWN_CODE_LANGUAGES = new Set([
  "python",
  "javascript",
  "typescript",
  "html",
  "xml",
  "css",
  "scss",
  "less",
  "json",
  "yaml",
  "toml",
  "sql",
  "bash",
  "shell",
  "powershell",
  "cpp",
  "c",
  "csharp",
  "fsharp",
  "java",
  "go",
  "rust",
  "ruby",
  "php",
  "swift",
  "kotlin",
  "scala",
  "r",
  "matlab",
  "lua",
  "perl",
  "dart",
  "latex",
  "markdown",
  "mermaid",
  "dockerfile",
  "makefile",
  "nginx",
  "graphql",
  "diff",
  "ini",
  "text",
  "vue",
  "jsx",
  "tsx",
  "svelte",
  "asm",
  "haskell",
  "elixir",
  "clojure",
  "zig",
  "groovy",
  "objectivec",
  "solidity",
  "protobuf",
  "prisma",
  "cmake",
  "batch",
  "cmd",
]);

const LANGUAGE_ALIASES: Record<string, string> = {
  "c++": "cpp",
  cxx: "cpp",
  cc: "cpp",
  hpp: "cpp",
  "c#": "csharp",
  cs: "csharp",
  "f#": "fsharp",
  "纯文本": "text",
  "plain text": "text",
  plaintext: "text",
  txt: "text",
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  zsh: "bash",
  shell: "bash",
  tex: "latex",
  katex: "latex",
  yml: "yaml",
  md: "markdown",
  ps1: "powershell",
  pwsh: "powershell",
  rb: "ruby",
  rs: "rust",
  kt: "kotlin",
  golang: "go",
  htm: "html",
};

function normalizeLanguageName(raw: string): string {
  const cleaned = raw.replace(/^<\/>\s*/, "").trim().toLowerCase();
  if (!cleaned || cleaned === "rendered" || ICON_NOISE_TEXTS.has(cleaned)) {
    return "";
  }
  const mapped = LANGUAGE_ALIASES[cleaned] ?? cleaned;
  if (/^[a-z0-9_+#.-]{1,24}$/i.test(mapped) && mapped !== "rendered") {
    return mapped;
  }
  return "";
}

function normalizeKnownLanguageName(raw: string): string {
  const normalized = normalizeLanguageName(raw);
  return normalized && KNOWN_CODE_LANGUAGES.has(normalized) ? normalized : "";
}

function detectLanguageInHeaderElement(header: Element): string {
  const clone = header.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("mat-icon, svg, .material-icons, .google-symbols").forEach((n) => n.remove());

  const leafCandidates = [
    ...Array.from(clone.querySelectorAll("*")).filter((el) => el.children.length === 0),
    clone,
  ];
  for (const cand of leafCandidates) {
    const lang = normalizeKnownLanguageName(cand.textContent || "");
    if (lang) return lang;
  }
  for (const line of (clone.textContent || "").split(/\r?\n/)) {
    const lang = normalizeKnownLanguageName(line);
    if (lang) return lang;
  }
  return "";
}

function detectCodeLanguage(container: Element, codeEl?: Element | null): string {
  const candidates = [codeEl, container, ...Array.from(container.querySelectorAll("[class]"))].filter(
    Boolean
  ) as Element[];

  for (const el of candidates) {
    const dataLang =
      el.getAttribute("data-language") ||
      el.getAttribute("data-lang") ||
      el.getAttribute("language");
    if (dataLang) {
      const normalized = normalizeLanguageName(dataLang);
      if (normalized) return normalized;
    }
    const cls = el.getAttribute("class") || "";
    const langMatch = cls.match(/\b(?:language|lang)-([a-z0-9_+#.-]+)\b/i);
    if (langMatch) {
      const normalized = normalizeLanguageName(langMatch[1]);
      if (normalized) return normalized;
    }
    if (/\bhljs\b/i.test(cls)) {
      for (const tok of cls.split(/\s+/)) {
        if (!tok || tok.toLowerCase() === "hljs") continue;
        const normalized = normalizeKnownLanguageName(tok);
        if (normalized) return normalized;
      }
    }
  }

  // Check AI Studio / Gemini / ChatGPT / DeepSeek code block header span or leading bar
  const headerSelectors = [
    "mat-expansion-panel-header",
    "header",
    ".md-code-block-infostring",
    ".md-code-block-banner",
    ".md-code-block-banner-wrap",
    ".code-block-header",
    ".code-header",
    ".header",
    '[class*="header"]',
    ".language",
    '[class*="lang"]',
  ];
  for (const header of Array.from(container.querySelectorAll(headerSelectors.join(", ")))) {
    const lang = detectLanguageInHeaderElement(header);
    if (lang) return lang;
  }

  const codeBodyEl = container.querySelector("code, .cm-editor, .cm-content");
  for (const child of Array.from(container.children)) {
    if (codeBodyEl && (child === codeBodyEl || child.contains(codeBodyEl))) {
      break;
    }
    const lang = detectLanguageInHeaderElement(child);
    if (lang) return lang;
  }

  return "";
}

interface PlainTextCodeBlock {
  lang: string;
  norm: string;
  used: boolean;
}

function extractPlainTextCodeBlocks(plainText: string): PlainTextCodeBlock[] {
  if (!plainText) return [];
  const blocks: PlainTextCodeBlock[] = [];
  const fenceRe = /(?:^|\n)[ \t]*```([a-z0-9_+#.-]+)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```(?=[ \t]*(?:\r?\n|$))/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(plainText)) !== null) {
    const lang = match[1] ? normalizeLanguageName(match[1]) : "";
    const norm = (match[2] || "").replace(/\s+/g, " ").trim();
    if (lang && norm) {
      blocks.push({ lang, norm, used: false });
    }
  }
  return blocks;
}

function matchPlainTextCodeLanguage(rawCode: string, plainBlocks: PlainTextCodeBlock[]): string {
  if (plainBlocks.length === 0) return "";
  const norm = rawCode.replace(/\s+/g, " ").trim();
  if (!norm) return "";

  for (const block of plainBlocks) {
    if (!block.used && block.norm === norm) {
      block.used = true;
      return block.lang;
    }
  }
  if (norm.length >= 24) {
    for (const block of plainBlocks) {
      if (!block.used && (block.norm.includes(norm) || norm.includes(block.norm))) {
        block.used = true;
        return block.lang;
      }
    }
  }
  return "";
}

function inferCodeLanguageFromContent(rawCode: string): string {
  const code = rawCode.trim();
  if (!code) return "";

  if (/^\|[^\n|]+\|[^\n]*\r?\n\|[ \t:|-]+\|/m.test(code)) {
    return "markdown";
  }

  if (/\\begin\{(?:aligned|align\*?|equation\*?|cases|pmatrix|bmatrix|Bmatrix|vmatrix|matrix|gather\*?|split)\}/.test(code)) {
    return "latex";
  }

  if (
    /^<!doctype\s+html\b/i.test(code) ||
    /^<(?:html|head|body|div|span|section|article|main|header|footer|table|form|ul|ol|nav|p|script|style)\b[^>]*>[\s\S]*<\/[a-z][a-z0-9-]*>\s*$/i.test(
      code
    )
  ) {
    return "html";
  }

  if (
    /(?:^|\n)[ \t]*(?:def\s+\w+\s*\([^)]*\)\s*(?:->\s*[^:\n]+)?:\s*(?:#.*)?$|from\s+[a-zA-Z_][\w.]*\s+import\s+|import\s+(?:numpy|pandas|torch|re|os|sys|json|math|typing|pathlib|asyncio|datetime|collections)\b|for\s+\w+(?:\s*,\s*\w+)*\s+in\s+(?:range|enumerate|zip)\s*\(|if\s+__name__\s*==\s*["']__main__["']\s*:)/m.test(
      code
    ) ||
    (/\.(?:zero_grad|backward|step)\(\)/.test(code) && /\bfor\b/.test(code)) ||
    (/(?:^|\n)[ \t]*print\s*\(/m.test(code) && /(?:^|\n)[ \t]*(?:def|for|import)\b|\*\*/m.test(code))
  ) {
    return "python";
  }

  if (
    /(?:^|\n)[ \t]*(?:export\s+)?(?:interface|type)\s+[A-Z]\w*/m.test(code) ||
    (/\b(?:const|let|function)\b/.test(code) &&
      /:\s*(?:string|number|boolean|unknown|void|never|Record<|Promise<|Array<)/.test(code))
  ) {
    return "typescript";
  }

  if (
    /(?:^|\n)[ \t]*(?:export\s+)?(?:async\s+)?function\s+\w+\s*\(|(?:^|\n)[ \t]*(?:const|let|var)\s+\w+\s*=[\s\S]*(?:=>|\{|\()|\bconsole\.(?:log|error|warn)\(/m.test(
      code
    )
  ) {
    return "javascript";
  }

  if (
    /(?:^|\n)[ \t]*#include\s*[<"]|\b(?:std::|cout\s*<<|printf\s*\(|int\s+main\s*\()|(?:^|\n)[ \t]*(?:int|void|double|float|bool|long|unsigned|U64|uint\d+_t)\s+\w+\s*\([^)]*\)\s*\{/m.test(
      code
    )
  ) {
    return "cpp";
  }

  if ((code.startsWith("{") && code.endsWith("}")) || (code.startsWith("[") && code.endsWith("]"))) {
    if (code.includes(":")) {
      try {
        JSON.parse(code);
        return "json";
      } catch {
        // Not valid JSON
      }
    }
  }

  if (
    /^\s*(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b[\s\S]*\b(?:FROM|VALUES|WHERE|TABLE|SET)\b/i.test(
      code
    )
  ) {
    return "sql";
  }

  if (/^#!\/(?:usr\/bin\/env\s+)?(?:ba|z)?sh\b/.test(code)) {
    return "bash";
  }

  if (/^\s*package\s+\w+/m.test(code) && /\bfunc\s+/.test(code)) {
    return "go";
  }

  if (/(?:^|\n)[ \t]*(?:pub\s+)?fn\s+\w+\s*\(/.test(code) && /\b(?:let\s+mut|impl\s+|->\s*)/.test(code)) {
    return "rust";
  }

  if (/(?:^|\n)[ \t]*(?:public|private|protected)\s+class\s+\w+/.test(code)) {
    return "java";
  }

  if (/^[ \t]*(?:[.#@][\w-]+|[a-z]+)[^{]*\{\s*[a-z-]+\s*:\s*[^;]+;/im.test(code) && !/<[a-z]/i.test(code)) {
    return "css";
  }

  return "";
}

const CODE_LINE_BLOCK_TAGS = new Set(["DIV", "P", "LI", "TR"]);

function extractLinesFromCodeElement(el: Element): string {
  const hasNestedLineBlocks = (node: Element): boolean =>
    Array.from(node.children).some((c) => CODE_LINE_BLOCK_TAGS.has(c.tagName) || hasNestedLineBlocks(c));

  const collect = (node: Node): string => {
    if (node.nodeType === 3) {
      return (node.nodeValue || "").replace(/\r\n/g, "\n").replace(/\u00A0/g, " ");
    }
    if (node.nodeType !== 1) return "";
    const elem = node as HTMLElement;
    const tag = elem.tagName;
    if (tag === "BR") return "\n";

    if (CODE_LINE_BLOCK_TAGS.has(tag)) {
      if (hasNestedLineBlocks(elem)) {
        const parts: string[] = [];
        let inlineBuf = "";
        const flushInline = () => {
          if (inlineBuf !== "") {
            parts.push(inlineBuf);
            inlineBuf = "";
          }
        };
        for (const child of Array.from(elem.childNodes)) {
          if (child.nodeType === 1 && CODE_LINE_BLOCK_TAGS.has((child as Element).tagName)) {
            flushInline();
            parts.push(collect(child));
          } else {
            inlineBuf += collect(child);
          }
        }
        flushInline();
        return parts.join("\n");
      }

      // Single leaf line container: a lone <br> inside an empty line represents a blank line ""
      const brs = Array.from(elem.querySelectorAll("br"));
      if (brs.length === 1 && (elem.textContent || "").trim() === "") {
        return "";
      }
      return Array.from(elem.childNodes).map(collect).join("");
    }

    return Array.from(elem.childNodes).map(collect).join("");
  };

  if (hasNestedLineBlocks(el)) {
    const parts: string[] = [];
    let inlineBuf = "";
    const flushInline = () => {
      if (inlineBuf !== "") {
        parts.push(inlineBuf);
        inlineBuf = "";
      }
    };
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1 && CODE_LINE_BLOCK_TAGS.has((child as Element).tagName)) {
        flushInline();
        parts.push(collect(child));
      } else {
        inlineBuf += collect(child);
      }
    }
    flushInline();
    return parts.join("\n").replace(/\n+$/, "");
  }

  return Array.from(el.childNodes).map(collect).join("");
}

function extractCodeBlockText(codeRoot: Element): string {
  const clone = codeRoot.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("button, mat-icon, svg, .material-icons, .google-symbols").forEach((n) => n.remove());

  const cmLines = Array.from(clone.querySelectorAll(".cm-line"));
  if (cmLines.length > 0) {
    const lines = cmLines.map((lineEl) => {
      lineEl.querySelectorAll("br").forEach((br) => br.remove());
      return (lineEl.textContent || "").replace(/\r\n/g, "\n").replace(/\u00A0/g, " ");
    });
    return lines.join("\n").replace(/\n+$/, "");
  }

  return extractLinesFromCodeElement(clone);
}

function recoverCollapsedCodeFromPlainText(rawCode: string, plainText: string): string {
  if (rawCode.includes("\n") || rawCode.trim().length < 16 || !plainText || !plainText.includes("\n")) {
    return rawCode;
  }

  const sig = rawCode.replace(/\s+/g, "");
  if (sig.length < 16) return rawCode;

  const origIdx: number[] = [];
  let compactPlain = "";
  for (let i = 0; i < plainText.length; i++) {
    const ch = plainText[i];
    if (!/\s/.test(ch)) {
      compactPlain += ch;
      origIdx.push(i);
    }
  }

  const pos = compactPlain.indexOf(sig);
  if (pos === -1) return rawCode;

  let start = origIdx[pos];
  const end = origIdx[pos + sig.length - 1] + 1;
  const lineStart = plainText.lastIndexOf("\n", start - 1) + 1;
  if (/^[ \t]*$/.test(plainText.slice(lineStart, start))) {
    start = lineStart;
  }

  let candidate = plainText.slice(start, end).replace(/\r\n/g, "\n");
  if (!candidate.includes("\n")) return rawCode;

  // Dedent any uniform extra blockquote/list indentation captured on multi-line blocks
  const lines = candidate.split("\n");
  const nonEmptyIndents = lines
    .filter((l) => l.trim() !== "")
    .map((l) => (l.match(/^[ \t]*/) || [""])[0].length);
  const minIndent = nonEmptyIndents.length > 0 ? Math.min(...nonEmptyIndents) : 0;
  if (minIndent > 0) {
    candidate = lines.map((l) => l.slice(minIndent)).join("\n");
  }

  return candidate.replace(/\n+$/, "");
}

function buildCleanPre(doc: Document, lang: string, rawCode: string): HTMLPreElement {
  const cleanPre = doc.createElement("pre");
  const cleanCode = doc.createElement("code");
  if (lang) {
    cleanCode.setAttribute("class", `language-${lang}`);
  }
  cleanCode.textContent = rawCode.replace(/\r\n/g, "\n");
  cleanPre.appendChild(cleanCode);
  return cleanPre;
}

function resolveCodeLanguage(
  explicitLang: string,
  rawCode: string,
  plainBlocks: PlainTextCodeBlock[]
): string {
  return (
    explicitLang ||
    matchPlainTextCodeLanguage(rawCode, plainBlocks) ||
    inferCodeLanguageFromContent(rawCode)
  );
}

function consumePrecedingCodeHeader(pre: Element): string {
  let prev: Element | null = pre.previousElementSibling;
  while (prev && (prev.textContent || "").trim() === "" && !prev.querySelector("img, svg, pre, code")) {
    prev = prev.previousElementSibling;
  }
  if (!prev) return "";
  if (/^H[1-6]$/.test(prev.tagName)) return "";
  if (prev.querySelector("pre, code, table, ul, ol, blockquote, img, svg[width]")) return "";
  if ((prev.textContent || "").trim().length > 80) return "";

  const clone = prev.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("button, mat-icon, svg, .material-icons, .google-symbols").forEach((n) => n.remove());

  const tokens = (clone.textContent || "")
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .filter((s) => s !== "" && !ICON_NOISE_TEXTS.has(s.toLowerCase()));

  if (tokens.length === 1) {
    const lang = normalizeKnownLanguageName(tokens[0]);
    if (lang) {
      prev.remove();
      return lang;
    }
  }
  return "";
}

function normalizeCodeBlocks(doc: Document, root: HTMLElement, plainText = ""): void {
  const plainBlocks = extractPlainTextCodeBlocks(plainText);

  const wrappers = Array.from(root.querySelectorAll("ms-code-block, code-block, .md-code-block")).filter(
    (w) => !w.parentElement?.closest("ms-code-block, code-block, .md-code-block")
  );
  for (const wrapper of wrappers) {
    if (!wrapper.isConnected) continue;
    const pre = wrapper.querySelector("pre");
    if (!pre) {
      // Mermaid / visual diagram blocks rendered as <img> / <svg> inside <ms-code-block>:
      // strip header bar noise (e.g. "图表", "Diagram") while keeping the graphic itself
      wrapper
        .querySelectorAll(
          '.code-block-header, .code-header, .header, [class*="header"], .md-code-block-banner, .md-code-block-banner-wrap, mat-expansion-panel-header, header'
        )
        .forEach((h) => h.remove());
      continue;
    }
    if (pre.querySelector(".katex, annotation")) continue;

    const code = pre.querySelector("code");
    const cmContent = pre.querySelector(".cm-content");
    let rawCode = extractCodeBlockText(cmContent || code || pre);
    rawCode = recoverCollapsedCodeFromPlainText(rawCode, plainText);
    const lang = resolveCodeLanguage(detectCodeLanguage(wrapper, code), rawCode, plainBlocks);

    wrapper.replaceWith(buildCleanPre(doc, lang, rawCode));
  }

  // Normalize standard <pre> blocks that are real code (not KaTeX), including ChatGPT CodeMirror 6 & DeepSeek <pre>
  for (const pre of Array.from(root.querySelectorAll("pre"))) {
    if (!pre.isConnected) continue;
    if (pre.querySelector(".katex, math, annotation")) continue;
    if ((pre.getAttribute("class") || "").split(/\s+/).includes("rendered")) continue;

    const code = pre.querySelector("code");
    const cmContent = pre.querySelector(".cm-content");
    const explicitLang = detectCodeLanguage(pre, code) || consumePrecedingCodeHeader(pre);

    let codeBody: Element = cmContent || code || pre;
    if (codeBody === pre) {
      // Strip only explicit UI header/action elements (NEVER [class*="header"], which matches Prism token table-header!)
      const clone = pre.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(
        "mat-expansion-panel-header, header, .code-block-header, .code-header, .md-code-block-banner, .md-code-block-banner-wrap, .md-code-block-action, button, mat-icon, svg, .material-icons, .google-symbols"
      ).forEach((el) => el.remove());
      codeBody = clone;
    }

    let rawCode = extractCodeBlockText(codeBody);
    rawCode = recoverCollapsedCodeFromPlainText(rawCode, plainText);
    const lang = resolveCodeLanguage(explicitLang, rawCode, plainBlocks);
    pre.replaceWith(buildCleanPre(doc, lang, rawCode));
  }

  // Handle partial ChatGPT selections starting inside .cm-editor / .cm-content without an outer <pre>
  for (const cm of Array.from(root.querySelectorAll(".cm-editor, .cm-content"))) {
    if (!cm.isConnected || cm.closest("pre")) continue;
    if (cm.classList.contains("cm-content") && cm.closest(".cm-editor")) continue;

    let rawCode = extractCodeBlockText(cm);
    rawCode = recoverCollapsedCodeFromPlainText(rawCode, plainText);
    const lang = resolveCodeLanguage(detectCodeLanguage(cm.parentElement || cm, cm), rawCode, plainBlocks);
    cm.replaceWith(buildCleanPre(doc, lang, rawCode));
  }
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

function parseSvgNumericSize(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.endsWith("%")) return null;
  const m = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)/);
  return m ? Number(m[1]) : null;
}

function isGraphicSvg(svg: Element): boolean {
  if (svg.closest("button, mat-icon, .material-icons, .google-symbols, .katex, math, a, .md-code-block-action")) {
    return false;
  }
  const id = svg.getAttribute("id") || "";
  const cls = svg.getAttribute("class") || "";
  if (/mermaid/i.test(id) || /mermaid/i.test(cls) || svg.getAttribute("role") === "graphics-document") {
    return true;
  }
  if (svg.querySelector("foreignObject")) {
    return true;
  }

  const w = parseSvgNumericSize(svg.getAttribute("width"));
  const h = parseSvgNumericSize(svg.getAttribute("height"));
  const vb = (svg.getAttribute("viewBox") || svg.getAttribute("viewbox") || "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vbW = vb.length === 4 && Number.isFinite(vb[2]) ? vb[2] : null;
  const vbH = vb.length === 4 && Number.isFinite(vb[3]) ? vb[3] : null;

  if ((w && w > 48) || (h && h > 48) || (vbW && vbW > 48) || (vbH && vbH > 48)) {
    return true;
  }

  const shapeCount = svg.querySelectorAll("path, circle, rect, polygon, polyline, ellipse, line, text").length;
  const explicitTiny = (w !== null && w <= 32) || (h !== null && h <= 32);
  return shapeCount >= 3 && !explicitTiny;
}

function serializeSvgToDataUri(svg: Element): string | null {
  const clone = svg.cloneNode(true) as Element;
  clone.querySelectorAll("script").forEach((s) => s.remove());
  for (const el of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.name)) {
        el.removeAttribute(attr.name);
      }
    }
  }

  if (!clone.getAttribute("xmlns")) {
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }

  const vbRaw = clone.getAttribute("viewBox") || clone.getAttribute("viewbox") || "";
  const vb = vbRaw.trim().split(/[\s,]+/).map(Number);
  const vbW = vb.length === 4 && vb[2] > 0 ? vb[2] : null;
  const vbH = vb.length === 4 && vb[3] > 0 ? vb[3] : null;
  if (vbRaw && !clone.getAttribute("viewBox")) {
    clone.removeAttribute("viewbox");
    clone.setAttribute("viewBox", vbRaw);
  }

  if (!parseSvgNumericSize(clone.getAttribute("width"))) {
    clone.setAttribute("width", String(vbW || 640));
  }
  if (!parseSvgNumericSize(clone.getAttribute("height"))) {
    clone.setAttribute("height", String(vbH || 360));
  }

  for (const fo of Array.from(clone.querySelectorAll("foreignObject"))) {
    for (const child of Array.from(fo.children)) {
      if (!child.getAttribute("xmlns")) {
        child.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      }
    }
  }

  const SerializerCtor =
    clone.ownerDocument?.defaultView?.XMLSerializer ||
    (typeof XMLSerializer !== "undefined" ? XMLSerializer : null);
  let xml = SerializerCtor ? new SerializerCtor().serializeToString(clone) : clone.outerHTML;
  if (!xml) return null;

  if (/\bxlink:/.test(xml) && !/\bxmlns:xlink=/.test(xml)) {
    xml = xml.replace("<svg", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  }
  // Remove duplicate xmlns attributes that JSDOM XMLSerializer can emit alongside setAttribute("xmlns", ...)
  xml = xml.replace(/<([a-zA-Z0-9:-]+)(\s[^>]*?)>/g, (_m, tagName: string, attrs: string) => {
    const seen = new Set<string>();
    const deduped = attrs.replace(/\s+(xmlns(?::[a-zA-Z0-9_-]+)?\s*=\s*"[^"]*")/g, (full, kv: string) => {
      const key = kv.split("=")[0].trim();
      if (seen.has(key)) return "";
      seen.add(key);
      return full;
    });
    return `<${tagName}${deduped}>`;
  });
  xml = xml
    .replace(/\bviewbox=/g, "viewBox=")
    .replace(/<(br|hr)\b([^>/]*?)>/gi, (_m, tag: string, attrs: string) => `<${tag}${attrs}/>`);

  return `data:image/svg+xml;base64,${encodeUtf8ToBase64(xml)}`;
}

function convertGraphicSvgsToImages(doc: Document, root: HTMLElement): void {
  const svgs = Array.from(root.querySelectorAll("svg")).filter((svg) => !svg.parentElement?.closest("svg"));
  for (const svg of svgs) {
    if (!svg.isConnected || !isGraphicSvg(svg)) continue;
    const dataUri = serializeSvgToDataUri(svg);
    if (!dataUri) continue;

    const idAndClass = `${svg.getAttribute("id") || ""} ${svg.getAttribute("class") || ""}`;
    const alt = /mermaid/i.test(idAndClass) ? "Mermaid Diagram" : "SVG Graphic";
    const img = doc.createElement("img");
    img.setAttribute("src", dataUri);
    img.setAttribute("alt", alt);

    const parent = svg.parentElement;
    if (parent && parent.tagName !== "P" && !parent.closest("td, th")) {
      const p = doc.createElement("p");
      p.appendChild(img);
      svg.replaceWith(p);
    } else {
      svg.replaceWith(img);
    }
  }
}

const LEAKED_MERMAID_CSS_RE =
  /#(?:chatgpt-)?mermaid-[a-z0-9_-]+\s*\{[\s\S]*?(?:font-family|stroke-dasharray|stroke-width|fill|@keyframes)/i;
const LEAKED_MERMAID_MD_LINE_RE =
  /(?:^|\n)#(?:chatgpt-)?mermaid-[a-z0-9_\\-]+\s*\\?\{[^\n]*(?:font-family|stroke-dasharray|stroke-width|fill|@keyframes)[^\n]*(?:\n|$)/gi;

function stripLeakedMermaidCssInMarkdown(markdown: string): string {
  const codeBlocks: string[] = [];
  let safe = markdown.replace(/```[\s\S]*?```/g, (block) => {
    const key = `SYMERMCODE${codeBlocks.length}END`;
    codeBlocks.push(block);
    return key;
  });

  safe = safe.replace(LEAKED_MERMAID_MD_LINE_RE, "\n\n");

  for (let i = 0; i < codeBlocks.length; i++) {
    safe = safe.split(`SYMERMCODE${i}END`).join(codeBlocks[i]);
  }
  return safe;
}

function normalizeTaskListCheckboxes(root: HTMLElement): void {
  for (const input of Array.from(root.querySelectorAll('input[type="checkbox"]'))) {
    const ariaChecked = input.getAttribute("aria-checked") === "true";
    const ancestorChecked = Boolean(
      input.closest('[aria-checked="true"], .checked, .mat-mdc-checkbox-checked')
    );
    if ((input as HTMLInputElement).checked || ariaChecked || ancestorChecked) {
      input.setAttribute("checked", "");
    }
  }
}

function removeUIChrome(root: HTMLElement): void {
  const removeSelectors = [
    "button",
    "mat-icon",
    ".material-icons",
    ".google-symbols",
    '[class*="material-symbols"]',
    ".action-button",
    ".copy-button",
    ".code-block-decoration",
    ".footnote-backref",
    "script:not([type^='math/tex'])",
    "style",
    "noscript",
    "ms-grounding-sources",
    'svg[id^="chatgpt-mermaid"]',
    "svg style",
    "svg defs",
  ].join(", ");

  root.querySelectorAll(removeSelectors).forEach((el) => el.remove());

  for (const el of Array.from(root.querySelectorAll("p, div, span"))) {
    if (!el.isConnected || el.closest("pre, code")) continue;
    const text = (el.textContent || "").trim();
    if (text && LEAKED_MERMAID_CSS_RE.test(text) && text.startsWith("#")) {
      el.remove();
    }
  }

  for (const svg of Array.from(root.querySelectorAll("svg"))) {
    if ((svg.textContent || "").trim() === "") {
      svg.remove();
    }
  }
}

function extractLatexFromElement(el: Element): string | null {
  // 1. Direct data attributes (used by Gemini, Notion, Wikipedia, MathJax, etc.)
  for (const attr of ["data-math", "data-tex", "data-latex", "alttext"]) {
    const direct = el.getAttribute(attr);
    if (direct && direct.trim() !== "") {
      return direct;
    }
  }
  const attrChild = el.querySelector("[data-math], [data-tex], [data-latex], math[alttext]");
  if (attrChild) {
    for (const attr of ["data-math", "data-tex", "data-latex", "alttext"]) {
      const val = attrChild.getAttribute(attr);
      if (val && val.trim() !== "") {
        return val;
      }
    }
  }

  // 2. Standard KaTeX / MathML <annotation encoding="application/x-tex">
  const texAnnotation =
    el.querySelector('annotation[encoding="application/x-tex"]') ||
    el.querySelector('annotation[encoding*="tex"]') ||
    el.querySelector("annotation");
  if (texAnnotation && texAnnotation.textContent && texAnnotation.textContent.trim() !== "") {
    return texAnnotation.textContent;
  }

  // 3. MathJax v2 <script type="math/tex">
  if (el.tagName.toLowerCase() === "script" && /^math\/tex/i.test(el.getAttribute("type") || "")) {
    if (el.textContent && el.textContent.trim() !== "") {
      return el.textContent;
    }
  }
  const innerScript = el.querySelector("script[type^='math/tex']");
  if (innerScript && innerScript.textContent && innerScript.textContent.trim() !== "") {
    return innerScript.textContent;
  }

  // 4. Semantic MathML <math> reconstruction (Google AI Studio strips <annotation> via Angular sanitizer!)
  const mathEl = el.tagName.toLowerCase() === "math" ? el : el.querySelector("math");
  if (mathEl) {
    const reconstructed = mathmlElementToLatex(mathEl);
    if (reconstructed && reconstructed.trim() !== "") {
      return reconstructed;
    }
  }

  return null;
}

function tokenizeMathElements(doc: Document, root: HTMLElement): MathTokenEntry[] {
  const entries: MathTokenEntry[] = [];

  // Also catch any remaining <pre class="rendered"> / <code class="rendered"> wrapping math
  const candidates = Array.from(
    root.querySelectorAll(`${MATH_SELECTOR}, [data-ms-katex-pre], pre.rendered, code.rendered`)
  );

  // Filter to outermost math roots only (and skip inside real code blocks or non-math <code>/<pre>)
  const mathRoots = candidates.filter((el) => {
    if (!el.isConnected) return false;
    const tagLower = el.tagName.toLowerCase();
    if (
      (tagLower === "code" || tagLower === "pre") &&
      !el.hasAttribute("data-ms-katex") &&
      !el.hasAttribute("data-ms-katex-pre") &&
      !el.querySelector(".katex, .katex-html, math, annotation, [data-math], [data-tex], [data-latex]")
    ) {
      return false;
    }
    const preAncestor = el.closest("pre");
    if (preAncestor && preAncestor !== el && !preAncestor.classList.contains("rendered") && !preAncestor.querySelector(".katex, annotation")) {
      return false;
    }
    let parent = el.parentElement;
    while (parent && parent !== root) {
      if (candidates.includes(parent)) {
        return false;
      }
      parent = parent.parentElement;
    }
    return true;
  });

  for (const el of mathRoots) {
    if (!el.isConnected) continue;
    const latex = extractLatexFromElement(el);

    if (latex === null) {
      // Partial selection inside .katex-html without <annotation> or <math>:
      // Read ONLY .katex-html (never concatenate .katex-mathml + .katex-html which causes x0x0 duplication!)
      const visualOnly = el.querySelector(".katex-html");
      if (
        !visualOnly &&
        !el.classList.contains("katex") &&
        el.tagName.toLowerCase() !== "ms-katex" &&
        !el.hasAttribute("data-ms-katex") &&
        !el.hasAttribute("data-ms-katex-pre")
      ) {
        continue;
      }
      const fallbackText = ((visualOnly || el).textContent || "").trim();
      const span = doc.createElement("span");
      span.textContent = fallbackText;
      el.replaceWith(span);
      continue;
    }

    const isBlock = isDisplayMathElement(el);
    const inTable = Boolean(el.closest("td, th"));
    const token = `SYMATHTK${entries.length}END`;
    entries.push({ token, latex, isBlock, inTable });

    if (isBlock) {
      const pToken = doc.createElement("p");
      pToken.textContent = token;

      const parent = el.parentElement;
      if (
        parent &&
        parent !== root &&
        parent.tagName === "P" &&
        Array.from(parent.childNodes).every(
          (n) => n === el || (n.nodeType === 3 && (n.textContent || "").trim() === "")
        )
      ) {
        parent.replaceWith(pToken);
      } else {
        el.replaceWith(pToken);
      }
    } else {
      el.replaceWith(doc.createTextNode(token));
    }
  }

  return entries;
}

const INLINE_ONLY_MATH_ANCESTOR_SELECTOR = "td, th, h1, h2, h3, h4, h5, h6, a, dt, summary";
const LEAF_BLOCK_SELECTOR = "p, div, li, blockquote, td, th";
const NESTED_BLOCK_SELECTOR = "p, div, ul, ol, li, pre, table, blockquote, h1, h2, h3, h4, h5, h6";

function tokenizeLatexDelimitersInDOM(
  doc: Document,
  root: HTMLElement,
  entries: MathTokenEntry[]
): void {
  // Normalize <br> and split <span> nodes inside leaf blocks containing \(...\) / \[...\]
  for (const el of Array.from(root.querySelectorAll(LEAF_BLOCK_SELECTOR))) {
    if (!el.isConnected || el.closest("pre, code, script, style, annotation, math")) continue;
    if (el.querySelector(NESTED_BLOCK_SELECTOR)) continue;
    const text = el.textContent || "";
    if (!LATEX_PAREN_BRACKET_RE.test(text)) continue;

    let mutated = false;
    if (/(?<!\\)\\\[[\s\S]+?\\\]/.test(text)) {
      const brs = Array.from(el.querySelectorAll("br"));
      if (brs.length > 0) {
        for (const br of brs) {
          br.replaceWith(doc.createTextNode("\n"));
        }
        mutated = true;
      }
    }

    const spans = Array.from(el.querySelectorAll("span"));
    if (spans.length > 0) {
      const hasSemanticInside = spans.some((s) =>
        Boolean(s.querySelector("code, strong, b, em, i, a, kbd, sub, sup, del, s, mark, img, svg"))
      );
      if (!hasSemanticInside) {
        const hasSingleNodeMatch = Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && LATEX_PAREN_BRACKET_RE.test(n.nodeValue || "")
        );
        if (!hasSingleNodeMatch) {
          for (const span of spans.reverse()) {
            if (!span.isConnected) continue;
            span.replaceWith(...Array.from(span.childNodes));
          }
          mutated = true;
        }
      }
    }

    if (mutated) {
      el.normalize();
    }
  }

  const delimRe = /((?<!\\)\\\[([\s\S]+?)\\\])|((?<!\\)\\\(([^\n]+?)\\\))/g;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const parentEl = current.parentElement;
    if (
      parentEl &&
      !parentEl.closest("pre, code, script, style, annotation, math") &&
      LATEX_PAREN_BRACKET_RE.test(current.nodeValue || "")
    ) {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue || "";
    const parentEl = textNode.parentElement;
    if (!parentEl) continue;

    const inTable = Boolean(parentEl.closest("td, th"));
    const inInlineOnly = Boolean(parentEl.closest(INLINE_ONLY_MATH_ANCESTOR_SELECTOR));

    delimRe.lastIndex = 0;
    const frag = doc.createDocumentFragment();
    let lastIndex = 0;
    let changed = false;
    let match: RegExpExecArray | null;

    while ((match = delimRe.exec(value)) !== null) {
      const isDisplayDelim = Boolean(match[1]);
      const rawLatex = isDisplayDelim ? match[2] : match[4];
      if (!rawLatex || rawLatex.trim() === "") continue;

      if (match.index > lastIndex) {
        frag.appendChild(doc.createTextNode(value.slice(lastIndex, match.index)));
      }

      const token = `SYMATHTK${entries.length}END`;
      entries.push({
        token,
        latex: rawLatex,
        isBlock: isDisplayDelim && !inInlineOnly,
        inTable,
      });
      frag.appendChild(doc.createTextNode(token));
      lastIndex = match.index + match[0].length;
      changed = true;
    }

    if (!changed) continue;
    if (lastIndex < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(lastIndex)));
    }
    textNode.replaceWith(frag);
  }
}

function cleanRedirectAndTrackingLinks(root: HTMLElement): void {
  for (const a of Array.from(root.querySelectorAll("a[href]"))) {
    const href = a.getAttribute("href") || "";
    try {
      const url = new URL(href, "https://aistudio.google.com");
      if (
        (url.hostname === "www.google.com" || url.hostname === "google.com") &&
        url.pathname === "/url"
      ) {
        const real = url.searchParams.get("q") || url.searchParams.get("url");
        if (real) {
          a.setAttribute("href", real);
          continue;
        }
      }
      const utmSource = url.searchParams.get("utm_source");
      if (utmSource && utmSource.toLowerCase().includes("chatgpt")) {
        url.searchParams.delete("utm_source");
        a.setAttribute("href", url.toString());
      }
    } catch {
      // Ignore malformed URLs
    }
  }
}

function convertUnrenderedCjkQuotedBoldInDOM(doc: Document, root: HTMLElement): void {
  const cjkQuotedBoldRe = /\*\*([“‘「『（《【][^*\n]+?[”’」』）》】])\*\*/g;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const parentEl = current.parentElement;
    if (
      parentEl &&
      !parentEl.closest("pre, code, script, style, annotation, math") &&
      cjkQuotedBoldRe.test(current.nodeValue || "")
    ) {
      textNodes.push(current as Text);
    }
    cjkQuotedBoldRe.lastIndex = 0;
    current = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue || "";
    cjkQuotedBoldRe.lastIndex = 0;
    const frag = doc.createDocumentFragment();
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = cjkQuotedBoldRe.exec(value)) !== null) {
      if (match.index > lastIndex) {
        frag.appendChild(doc.createTextNode(value.slice(lastIndex, match.index)));
      }
      const strong = doc.createElement("strong");
      strong.textContent = match[1];
      frag.appendChild(strong);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(lastIndex)));
    }
    textNode.replaceWith(frag);
  }
}

function hoistInlineBoundaryWhitespace(doc: Document, root: HTMLElement): void {
  const inlineElements = Array.from(root.querySelectorAll("strong, b, em, i, del, s"));
  for (const el of inlineElements) {
    if (!el.isConnected || el.closest("pre, code")) continue;

    // Leading whitespace on first text child
    const first = el.firstChild;
    if (first && first.nodeType === 3 && first.nodeValue) {
      const leadMatch = first.nodeValue.match(/^([ \t]+)(.+)$/s);
      if (leadMatch) {
        first.nodeValue = leadMatch[2];
        el.before(doc.createTextNode(leadMatch[1]));
      }
    }

    // Trailing whitespace on last text child
    const last = el.lastChild;
    if (last && last.nodeType === 3 && last.nodeValue) {
      const trailMatch = last.nodeValue.match(/^(.+?)([ \t]+)$/s);
      if (trailMatch) {
        last.nodeValue = trailMatch[1];
        el.after(doc.createTextNode(trailMatch[2]));
      }
    }
  }
}

function unwrapCustomElementsAndStyles(root: HTMLElement): void {
  const customSelector = [
    "ms-cmark-node",
    "ms-prompt-chunk",
    "ms-chat-turn",
    "ms-thought-chunk",
    "model-response",
    "message-content",
    "[data-ms-katex]",
    "[data-ms-katex-pre]",
    "ms-katex",
  ].join(", ");

  // Unwrap from deepest to shallowest
  const customEls = Array.from(root.querySelectorAll(customSelector)).reverse();
  for (const el of customEls) {
    if (!el.isConnected) continue;
    el.replaceWith(...Array.from(el.childNodes));
  }

  // Strip inline styles & redundant attributes so HTML2Md stays pure Markdown
  for (const el of Array.from(root.querySelectorAll("[style]"))) {
    el.removeAttribute("style");
  }
}

/**
 * Pure-DOM fallback HTML-to-Markdown serializer in case `window.Lute` is unavailable.
 */
function fallbackDOMToMarkdown(node: Node): string {
  if (node.nodeType === 3) {
    return node.nodeValue || "";
  }
  if (node.nodeType !== 1) {
    return "";
  }
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const childrenMd = () => Array.from(el.childNodes).map(fallbackDOMToMarkdown).join("");

  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const level = Number(tag[1]);
      return `\n\n${"#".repeat(level)} ${childrenMd().trim()}\n\n`;
    }
    case "p":
      return `\n\n${childrenMd().trim()}\n\n`;
    case "br":
      return "\n";
    case "hr":
      return "\n\n---\n\n";
    case "strong":
    case "b": {
      const inner = childrenMd().trim();
      return inner ? `**${inner}**` : "";
    }
    case "em":
    case "i": {
      const inner = childrenMd().trim();
      return inner ? `*${inner}*` : "";
    }
    case "del":
    case "s": {
      const inner = childrenMd().trim();
      return inner ? `~~${inner}~~` : "";
    }
    case "code": {
      if (el.parentElement?.tagName.toLowerCase() === "pre") {
        return el.textContent || "";
      }
      return `\`${(el.textContent || "").trim()}\``;
    }
    case "pre": {
      const codeEl = el.querySelector("code");
      const lang = detectCodeLanguage(el, codeEl);
      const code = (codeEl || el).textContent || "";
      return `\n\n\`\`\`${lang}\n${code.replace(/\n+$/, "")}\n\`\`\`\n\n`;
    }
    case "blockquote": {
      const inner = childrenMd()
        .trim()
        .split("\n")
        .map((line) => (line.trim() ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n${inner}\n\n`;
    }
    case "ul": {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === "li")
        .map((li) => `- ${fallbackDOMToMarkdown(li).trim().replace(/\n+/g, "\n  ")}`)
        .join("\n");
      return `\n\n${items}\n\n`;
    }
    case "ol": {
      const start = Number(el.getAttribute("start") || "1");
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === "li")
        .map((li, idx) => `${start + idx}. ${fallbackDOMToMarkdown(li).trim().replace(/\n+/g, "\n   ")}`)
        .join("\n");
      return `\n\n${items}\n\n`;
    }
    case "input": {
      if ((el.getAttribute("type") || "").toLowerCase() === "checkbox") {
        const isChecked = el.hasAttribute("checked") || (el as HTMLInputElement).checked;
        return isChecked ? "[X] " : "[ ] ";
      }
      return "";
    }
    case "li":
      return childrenMd().replace(/^(\[[Xx ]\])\s+/, "$1 ");
    case "a": {
      const href = el.getAttribute("href") || "";
      const text = childrenMd().trim();
      return href ? `[${text || href}](${href})` : text;
    }
    case "img": {
      const src = el.getAttribute("src") || "";
      const alt = el.getAttribute("alt") || "";
      return src ? `![${alt}](${src})` : "";
    }
    case "table": {
      const rows = Array.from(el.querySelectorAll("tr"));
      if (rows.length === 0) return "";
      const matrix = rows.map((tr) =>
        Array.from(tr.querySelectorAll("th, td")).map((cell) =>
          fallbackDOMToMarkdown(cell).trim().replace(/\s*\n\s*/g, " ")
        )
      );
      const colCount = Math.max(...matrix.map((r) => r.length), 0);
      if (colCount === 0) return "";
      const padRow = (r: string[]) => {
        const copy = [...r];
        while (copy.length < colCount) copy.push("");
        return `| ${copy.join(" | ")} |`;
      };
      const header = padRow(matrix[0]);
      const divider = `| ${Array(colCount).fill("---").join(" | ")} |`;
      const body = matrix.slice(1).map(padRow).join("\n");
      return `\n\n${[header, divider, body].filter(Boolean).join("\n")}\n\n`;
    }
    default:
      return childrenMd();
  }
}

function fixCjkFlankingBoldInMarkdown(markdown: string): string {
  // Protect fenced code blocks, inline code, and math expressions so we only touch prose
  const protectedChunks: string[] = [];
  const protect = (segment: string) => {
    const key = `SYPROTTK${protectedChunks.length}END`;
    protectedChunks.push(segment);
    return key;
  };

  let safe = markdown
    .replace(/```[\s\S]*?```/g, protect)
    .replace(/\$\$[\s\S]*?\$\$/g, protect)
    .replace(/\$[^\n$]+?\$/g, protect)
    .replace(/`[^`\n]+`/g, protect);

  // Normalize non-breaking spaces in prose and strip Lute's ZWSP around bold markers
  safe = safe
    .replace(/\u00A0/g, " ")
    .replace(/\u200b+(\*\*)/g, "$1")
    .replace(/(\*\*)\u200b+/g, "$1");

  // Fix CommonMark flanking rules when ** wraps CJK opening/closing quotes or brackets:
  // e.g. 在分子中**“减去一项，再补回一项”**， -> 在分子中 **“减去一项，再补回一项”**，
  safe = safe.replace(
    /([^\s*([“‘「『（《【])(\*\*[“‘「『（《【][^*\n]+?[”’」』）》】]\*\*)/g,
    "$1 $2"
  );
  safe = safe.replace(
    /(\*\*[“‘「『（《【][^*\n]+?[”’」』）》】]\*\*)(?=[^\s*)\]}”’」』）》】，。：；！？、,.!?:;])/g,
    "$1 "
  );

  // Restore protected segments in reverse order
  for (let i = protectedChunks.length - 1; i >= 0; i--) {
    safe = safe.split(`SYPROTTK${i}END`).join(protectedChunks[i]);
  }
  return safe;
}

function collapseBlankLinesOutsideCode(markdown: string): string {
  const codeBlocks: string[] = [];
  let text = markdown.replace(/```[\s\S]*?```/g, (block) => {
    const key = `SYCODEFENCE${codeBlocks.length}END`;
    codeBlocks.push(block);
    return key;
  });

  text = text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  for (let i = 0; i < codeBlocks.length; i++) {
    text = text.split(`SYCODEFENCE${i}END`).join(codeBlocks[i]);
  }
  return text;
}

function formatInlineLatexForSiYuan(latex: string, inTable: boolean): string {
  let inlineTex = latex.trim().replace(/\s*\r?\n\s*/g, " ");
  if (inTable) {
    inlineTex = inlineTex.replace(/(?<!\\)\|/g, "\\|");
  }
  // SiYuan's Lute treats `$0$` / `$99$` (starting with a digit) as currency prices rather than inline math;
  // wrapping `{0}` / `{99}` forces Lute to parse `inline-math` while rendering identically in KaTeX.
  if (/^\d/.test(inlineTex)) {
    inlineTex = `{${inlineTex}}`;
  }
  return `$${inlineTex}$`;
}

function cleanDisplayLatexLines(latex: string): string {
  const lines = latex.replace(/\r\n/g, "\n").split("\n");
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  const cleanLines =
    nonEmpty.length > 0 && nonEmpty.every((l) => /^[ \t]*>/.test(l))
      ? lines.map((l) => l.replace(/^[ \t]*>[ \t]?/, ""))
      : lines;
  return cleanLines.join("\n").replace(/^\s*\n+|\n+\s*$/g, "").trim();
}

function restoreBlockMathToken(markdown: string, token: string, latex: string): string {
  const cleanLatex = cleanDisplayLatexLines(latex);
  const lineTokenRe = new RegExp(`(^|\\n)([ \\t]*(?:>[ \\t]*)*)([^\\n]*?)${token}([^\\n]*)`);
  let result = markdown;
  let guard = 0;

  while (result.includes(token) && guard++ < 256) {
    let matched = false;
    result = result.replace(
      lineTokenRe,
      (_full, lead: string, prefix: string, before: string, after: string) => {
        matched = true;
        const parts: string[] = [];
        if (before.trim() !== "") {
          parts.push(`${prefix}${before.trimEnd()}`);
        }
        const mathLines = cleanLatex
          .split("\n")
          .map((line) => `${prefix}${line}`)
          .join("\n");
        parts.push(`${prefix}$$\n${mathLines}\n${prefix}$$`);
        if (after.trim() !== "") {
          parts.push(`${prefix}${after.trimStart()}`);
        }
        const separator = prefix.trim() ? `\n${prefix.trimEnd()}\n` : "\n\n";
        return `${lead}${parts.join(separator)}`;
      }
    );
    if (!matched) break;
  }

  return result;
}

function convertPlainMarkdownLatexDelimiters(markdown: string): string {
  const protectedChunks: string[] = [];
  const protect = (segment: string) => {
    const key = `SYPLTK${protectedChunks.length}END`;
    protectedChunks.push(segment);
    return key;
  };

  let safe = markdown
    .replace(/```[\s\S]*?```/g, protect)
    .replace(/~~~[\s\S]*?~~~/g, protect)
    .replace(/\$\$[\s\S]*?\$\$/g, protect)
    .replace(/\$[^\n$]+?\$/g, protect)
    .replace(/`[^`\n]+`/g, protect);

  const blockEntries: { token: string; latex: string }[] = [];
  safe = safe.replace(/(?<!\\)\\\[([\s\S]+?)\\\]/g, (match, inner: string, offset: number, full: string) => {
    if (!inner || inner.trim() === "") return match;
    if (!inner.includes("\n")) {
      const lineStart = full.lastIndexOf("\n", offset - 1) + 1;
      const lineEnd = full.indexOf("\n", offset + match.length);
      const line = full.slice(lineStart, lineEnd === -1 ? full.length : lineEnd);
      if (/^\s*\|/.test(line)) {
        return formatInlineLatexForSiYuan(inner, true);
      }
    }
    const token = `SYPLBLK${blockEntries.length}END`;
    blockEntries.push({ token, latex: inner });
    return token;
  });

  safe = safe
    .split("\n")
    .map((line) => {
      const inTable = /^\s*\|/.test(line);
      return line.replace(/(?<!\\)\\\(([^\n]+?)\\\)/g, (match, inner: string) => {
        if (!inner || inner.trim() === "") return match;
        return formatInlineLatexForSiYuan(inner, inTable);
      });
    })
    .join("\n");

  for (const entry of blockEntries) {
    safe = restoreBlockMathToken(safe, entry.token, entry.latex);
  }

  for (let i = protectedChunks.length - 1; i >= 0; i--) {
    safe = safe.split(`SYPLTK${i}END`).join(protectedChunks[i]);
  }
  return safe;
}

/**
 * Convert clipboard HTML (and fallback plain text) into clean, SiYuan-ready Markdown.
 */
export function convertClipboardToMarkdown(
  rawHTML: string,
  plainText: string,
  options: ConvertOptions = {}
): string {
  const settings: PastePluginSettings = { ...DEFAULT_SETTINGS, ...options.settings };

  if (!rawHTML || rawHTML.trim() === "") {
    let plain = (plainText || "").replace(/\r\n/g, "\n");
    if (settings.alsoFixGeneralKatex || options.force) {
      plain = convertPlainMarkdownLatexDelimiters(plain);
    }
    if (settings.fixCjkBoldQuotes) {
      plain = fixCjkFlankingBoldInMarkdown(plain);
    }
    return collapseBlankLinesOutsideCode(plain);
  }

  const preSanitized = preSanitizeRawHTML(rawHTML);
  const parseHTML =
    options.domParser ||
    ((html: string) => new DOMParser().parseFromString(html, "text/html"));

  const doc = parseHTML(preSanitized);
  const root = doc.body;
  if (!root) {
    return plainText || "";
  }

  // 1. Repair paragraphs if input HTML was already split by an earlier DOMParser pass
  repairSplitInlineMathParagraphs(root);

  // 1b. Convert real vector SVGs, Mermaid flowcharts, and charts into embedded SVG images before chrome cleanup
  convertGraphicSvgsToImages(doc, root);

  // 2. Clean code blocks (using explicit attrs/headers, plainText fences, and syntax inference) before removing chrome
  normalizeCodeBlocks(doc, root, plainText);

  // 2b. Preserve aria-checked / CSS-checked task list checkboxes before stripping chrome
  normalizeTaskListCheckboxes(root);

  // 3. Remove UI buttons, Material icons, Mermaid SVG CSS noise, and grounding noise
  removeUIChrome(root);

  // 4. Unwrap Google redirect URLs and ChatGPT tracking parameters if enabled
  if (settings.cleanGoogleRedirect) {
    cleanRedirectAndTrackingLinks(root);
  }

  // 5. Convert literal unrendered **“...”** in DOM text nodes into <strong>
  if (settings.fixCjkBoldQuotes) {
    convertUnrenderedCjkQuotedBoldInDOM(doc, root);
  }

  // 6. Tokenize all KaTeX / MathJax / custom math elements & ChatGPT \(...\)/\[...\] delimiters
  const mathEntries = tokenizeMathElements(doc, root);
  tokenizeLatexDelimitersInDOM(doc, root, mathEntries);

  // 7. Hoist leading/trailing whitespace out of <strong>/<em>/<del> so **...** never breaks
  hoistInlineBoundaryWhitespace(doc, root);

  // 8. Unwrap custom web component tags & inline styles
  unwrapCustomElementsAndStyles(root);

  // 9. Convert cleaned HTML to Markdown via Lute (or pure-DOM fallback)
  let lute = options.lute;
  if (lute === undefined) {
    const win = typeof window !== "undefined" ? (window as unknown as { Lute?: { New(): LuteLike } }) : undefined;
    if (win?.Lute?.New) {
      lute = win.Lute.New();
    }
  }

  let markdown = lute ? lute.HTML2Md(root.innerHTML) : fallbackDOMToMarkdown(root);

  // 10. Restore math tokens with exact raw LaTeX (use function replacement so $$ is never collapsed to $)
  for (const entry of mathEntries) {
    if (entry.isBlock) {
      markdown = restoreBlockMathToken(markdown, entry.token, entry.latex);
    } else {
      markdown = markdown.split(entry.token).join(formatInlineLatexForSiYuan(entry.latex, entry.inTable));
    }
  }

  if (hasLatexParenOrBracketMathInText(markdown)) {
    markdown = convertPlainMarkdownLatexDelimiters(markdown);
  }

  // 11. Strip any leaked Mermaid CSS paragraphs, fix CJK bold flanking quotes, and normalize blank lines
  markdown = stripLeakedMermaidCssInMarkdown(markdown);
  if (settings.fixCjkBoldQuotes) {
    markdown = fixCjkFlankingBoldInMarkdown(markdown);
  }
  markdown = collapseBlankLinesOutsideCode(markdown);

  return markdown;
}
