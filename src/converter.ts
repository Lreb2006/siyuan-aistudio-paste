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

const GENERAL_MATH_HTML_RE =
  /class\s*=\s*["'][^"']*\b(?:katex|katex-display|katex-mathml|math-inline|math-block|math-display|MathJax)\b|<annotation\b[^>]*encoding\s*=\s*["']application\/x-tex["']|<\/?(?:[a-z0-9]+:)?math[\s>]|<mjx-container\b|\bdata-(?:tex|latex)\s*=|<script\b[^>]*type\s*=\s*["']math\/tex/i;

const OFFICE_OR_IDE_HTML_RE =
  /xmlns:(?:w|o|v|x)\s*=|urn:schemas-microsoft-com:office|\bmso-[a-z-]+\s*:|wps-office/i;

const ICON_NOISE_TEXTS = new Set([
  "content_copy",
  "copy",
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
  "share",
  "more_vert",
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
    return force && Boolean(plain && plain.trim() !== "");
  }
  if (!force && OFFICE_OR_IDE_HTML_RE.test(html)) {
    return false;
  }
  if (AI_STUDIO_HTML_RE.test(html)) {
    return true;
  }
  if ((settings.alsoFixGeneralKatex || force) && GENERAL_MATH_HTML_RE.test(html)) {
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

function detectCodeLanguage(container: Element, codeEl?: Element | null): string {
  const candidates = [codeEl, container, ...Array.from(container.querySelectorAll("[class]"))].filter(
    Boolean
  ) as Element[];

  for (const el of candidates) {
    const dataLang =
      el.getAttribute("data-language") ||
      el.getAttribute("data-lang") ||
      el.getAttribute("language");
    if (dataLang && /^[a-z0-9_+#.-]{1,24}$/i.test(dataLang.trim()) && dataLang.trim() !== "rendered") {
      return dataLang.trim().toLowerCase();
    }
    const cls = el.getAttribute("class") || "";
    const langMatch = cls.match(/\b(?:language|lang)-([a-z0-9_+#.-]+)\b/i);
    if (langMatch && langMatch[1].toLowerCase() !== "rendered") {
      return langMatch[1].toLowerCase();
    }
  }

  // Check AI Studio / Gemini code block header span
  const header = container.querySelector(
    '.code-block-header, .code-header, .header, [class*="header"], .language, [class*="lang"]'
  );
  if (header) {
    const clone = header.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("button, mat-icon, svg, .material-icons, .google-symbols").forEach((n) => n.remove());
    const rawText = (clone.textContent || "").trim().toLowerCase();
    if (
      rawText &&
      !ICON_NOISE_TEXTS.has(rawText) &&
      /^[a-z0-9_+#.-]{1,24}$/i.test(rawText) &&
      rawText !== "rendered"
    ) {
      return rawText;
    }
  }

  return "";
}

function normalizeCodeBlocks(doc: Document, root: HTMLElement): void {
  const wrappers = Array.from(root.querySelectorAll("ms-code-block, code-block"));
  for (const wrapper of wrappers) {
    if (!wrapper.isConnected) continue;
    const pre = wrapper.querySelector("pre");
    if (!pre || pre.querySelector(".katex, annotation")) continue;

    const code = pre.querySelector("code");
    const lang = detectCodeLanguage(wrapper, code);

    // Strip any embedded buttons/icons inside <pre> before reading textContent
    pre.querySelectorAll("button, mat-icon, .material-icons, .google-symbols").forEach((b) => b.remove());
    const rawCode = (code || pre).textContent || "";

    const cleanPre = doc.createElement("pre");
    const cleanCode = doc.createElement("code");
    if (lang) {
      cleanCode.setAttribute("class", `language-${lang}`);
    }
    cleanCode.textContent = rawCode.replace(/\r\n/g, "\n");
    cleanPre.appendChild(cleanCode);
    wrapper.replaceWith(cleanPre);
  }

  // Also normalize standard <pre> blocks that are real code (not KaTeX)
  for (const pre of Array.from(root.querySelectorAll("pre"))) {
    if (!pre.isConnected) continue;
    if (pre.querySelector(".katex, math, annotation")) continue;
    if ((pre.getAttribute("class") || "").split(/\s+/).includes("rendered")) continue;

    const code = pre.querySelector("code");
    const lang = detectCodeLanguage(pre, code);
    if (code && lang && !code.className.includes(`language-${lang}`)) {
      code.setAttribute("class", `language-${lang}`);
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
  ].join(", ");

  root.querySelectorAll(removeSelectors).forEach((el) => el.remove());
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

  // Filter to outermost math roots only (and skip inside real code blocks)
  const mathRoots = candidates.filter((el) => {
    if (!el.isConnected) return false;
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

function cleanGoogleRedirectLinks(root: HTMLElement): void {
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
        }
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
    case "li":
      return childrenMd();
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
    const plain = (plainText || "").replace(/\r\n/g, "\n");
    return settings.fixCjkBoldQuotes ? fixCjkFlankingBoldInMarkdown(plain) : plain;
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

  // 2. Clean code blocks before removing generic buttons/icons
  normalizeCodeBlocks(doc, root);

  // 3. Remove UI buttons, Material icons, and grounding noise
  removeUIChrome(root);

  // 4. Unwrap Google redirect URLs if enabled
  if (settings.cleanGoogleRedirect) {
    cleanGoogleRedirectLinks(root);
  }

  // 5. Convert literal unrendered **“...”** in DOM text nodes into <strong>
  if (settings.fixCjkBoldQuotes) {
    convertUnrenderedCjkQuotedBoldInDOM(doc, root);
  }

  // 6. Tokenize all KaTeX / MathJax / custom math elements into alphanumeric placeholders
  const mathEntries = tokenizeMathElements(doc, root);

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
      const cleanLatex = entry.latex.replace(/^\s*\n+|\n+\s*$/g, "").trim();
      const blockRe = new RegExp(`(?:[ \\t]*\\n)*[ \\t]*${entry.token}[ \\t]*(?:\\n[ \\t]*)*`, "g");
      markdown = markdown.replace(blockRe, () => `\n\n$$\n${cleanLatex}\n$$\n\n`);
    } else {
      let inlineTex = entry.latex.trim().replace(/\s*\r?\n\s*/g, " ");
      if (entry.inTable) {
        inlineTex = inlineTex.replace(/(?<!\\)\|/g, "\\|");
      }
      // SiYuan's Lute treats `$0$` / `$99$` (starting with a digit) as currency prices rather than inline math;
      // wrapping `{0}` / `{99}` forces Lute to parse `inline-math` while rendering identically in KaTeX.
      if (/^\d/.test(inlineTex)) {
        inlineTex = `{${inlineTex}}`;
      }
      markdown = markdown.split(entry.token).join(`$${inlineTex}$`);
    }
  }

  // 11. Fix CJK bold flanking quotes and normalize blank lines
  if (settings.fixCjkBoldQuotes) {
    markdown = fixCjkFlankingBoldInMarkdown(markdown);
  }
  markdown = collapseBlankLinesOutsideCode(markdown);

  return markdown;
}
