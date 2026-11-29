/**
 * High-fidelity MathML-to-LaTeX converter tailored to invert KaTeX's `buildMathML` output
 * (used when platforms like Google AI Studio sanitize/strip `<annotation encoding="application/x-tex">`
 * while retaining `<span class="katex-mathml"><math>...</math></span>`).
 */

const GREEK_MAP: Record<string, string> = {
  α: "\\alpha",
  β: "\\beta",
  γ: "\\gamma",
  δ: "\\delta",
  ϵ: "\\epsilon",
  ε: "\\varepsilon",
  ζ: "\\zeta",
  η: "\\eta",
  θ: "\\theta",
  ϑ: "\\vartheta",
  ι: "\\iota",
  κ: "\\kappa",
  ϰ: "\\varkappa",
  λ: "\\lambda",
  μ: "\\mu",
  ν: "\\nu",
  ξ: "\\xi",
  π: "\\pi",
  ϖ: "\\varpi",
  ρ: "\\rho",
  ϱ: "\\varrho",
  σ: "\\sigma",
  ς: "\\varsigma",
  τ: "\\tau",
  υ: "\\upsilon",
  ϕ: "\\phi",
  φ: "\\varphi",
  χ: "\\chi",
  ψ: "\\psi",
  ω: "\\omega",
  Γ: "\\Gamma",
  Δ: "\\Delta",
  Θ: "\\Theta",
  Λ: "\\Lambda",
  Ξ: "\\Xi",
  Π: "\\Pi",
  Σ: "\\Sigma",
  Υ: "\\Upsilon",
  Φ: "\\Phi",
  Ψ: "\\Psi",
  Ω: "\\Omega",
};

const SPECIAL_SYMBOL_MAP: Record<string, string> = {
  "∞": "\\infty",
  "∂": "\\partial",
  "∇": "\\nabla",
  "∅": "\\emptyset",
  "varnothing": "\\varnothing",
  "ℓ": "\\ell",
  "ℏ": "\\hbar",
  "ℜ": "\\Re",
  "ℑ": "\\Im",
  "ℵ": "\\aleph",
  "∀": "\\forall",
  "∃": "\\exists",
  "∄": "\\nexists",
  "¬": "\\neg",
  "∠": "\\angle",
  "△": "\\triangle",
  "⊥": "\\perp",
  "⊤": "\\top",
  "⊢": "\\vdash",
  "⊨": "\\models",
  "ℕ": "\\mathbb{N}",
  "ℤ": "\\mathbb{Z}",
  "ℚ": "\\mathbb{Q}",
  "ℝ": "\\mathbb{R}",
  "ℂ": "\\mathbb{C}",
  "…": "\\ldots",
  "⋯": "\\cdots",
  "⋮": "\\vdots",
  "⋱": "\\ddots",
  "′": "'",
  "″": "''",
  "‴": "'''",
  "°": "^\\circ",
};

// Binary / relational operators (spaced cleanly in LaTeX)
const SPACED_OPERATOR_MAP: Record<string, string> = {
  "=": "=",
  "+": "+",
  "−": "-",
  "-": "-",
  "×": "\\times",
  "÷": "\\div",
  "⋅": "\\cdot",
  "·": "\\cdot",
  "±": "\\pm",
  "∓": "\\mp",
  "∗": "\\ast",
  "⋆": "\\star",
  "∘": "\\circ",
  "∙": "\\bullet",
  "⊕": "\\oplus",
  "⊖": "\\ominus",
  "⊗": "\\otimes",
  "⊘": "\\oslash",
  "⊙": "\\odot",
  "<": "<",
  ">": ">",
  "≤": "\\le",
  "⩽": "\\leqslant",
  "≥": "\\ge",
  "⩾": "\\geqslant",
  "≠": "\\ne",
  "≈": "\\approx",
  "≡": "\\equiv",
  "∼": "\\sim",
  "≃": "\\simeq",
  "≅": "\\cong",
  "∝": "\\propto",
  "≪": "\\ll",
  "≫": "\\gg",
  "∈": "\\in",
  "∉": "\\notin",
  "∋": "\\ni",
  "⊂": "\\subset",
  "⊆": "\\subseteq",
  "⊊": "\\subsetneq",
  "⊃": "\\supset",
  "⊇": "\\supseteq",
  "⊋": "\\supsetneq",
  "∪": "\\cup",
  "∩": "\\cap",
  "∖": "\\setminus",
  "∧": "\\land",
  "∨": "\\lor",
  "∥": "\\parallel",
  "∦": "\\nparallel",
  "∣": "\\mid",
  "→": "\\to",
  "⟶": "\\longrightarrow",
  "←": "\\leftarrow",
  "⟵": "\\longleftarrow",
  "↔": "\\leftrightarrow",
  "⟷": "\\longleftrightarrow",
  "⇒": "\\Rightarrow",
  "⟹": "\\Longrightarrow",
  "⇐": "\\Leftarrow",
  "⟸": "\\Longleftarrow",
  "⇔": "\\Leftrightarrow",
  "⟺": "\\iff",
  "↦": "\\mapsto",
  "⟼": "\\longmapsto",
  "↑": "\\uparrow",
  "↓": "\\downarrow",
  "∴": "\\therefore",
  "∵": "\\because",
};

const BIG_OPERATORS: Record<string, string> = {
  "∑": "\\sum",
  "∏": "\\prod",
  "∐": "\\coprod",
  "∫": "\\int",
  "∬": "\\iint",
  "∭": "\\iiint",
  "∮": "\\oint",
  "⋃": "\\bigcup",
  "⋂": "\\bigcap",
  "⨁": "\\bigoplus",
  "⨂": "\\bigotimes",
  "⋁": "\\bigvee",
  "⋀": "\\bigwedge",
};

const KNOWN_FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "coth",
  "ln",
  "log",
  "lg",
  "exp",
  "lim",
  "limsup",
  "liminf",
  "sup",
  "inf",
  "max",
  "min",
  "arg",
  "det",
  "dim",
  "gcd",
  "hom",
  "ker",
  "Pr",
  "deg",
  "mod",
]);

const LIMIT_BASE_COMMANDS = new Set([
  "\\lim",
  "\\limsup",
  "\\liminf",
  "\\max",
  "\\min",
  "\\sup",
  "\\inf",
  "\\det",
  "\\gcd",
  "\\Pr",
  "\\sum",
  "\\prod",
  "\\coprod",
  "\\int",
  "\\iint",
  "\\iiint",
  "\\oint",
  "\\bigcup",
  "\\bigcap",
  "\\bigoplus",
  "\\bigotimes",
  "\\bigvee",
  "\\bigwedge",
]);

const DELIM_LEFT_MAP: Record<string, string> = {
  "(": "(",
  "[": "[",
  "{": "\\{",
  "|": "|",
  "∣": "|",
  "‖": "\\|",
  "⟨": "\\langle",
  "⌊": "\\lfloor",
  "⌈": "\\lceil",
};

const DELIM_RIGHT_MAP: Record<string, string> = {
  ")": ")",
  "]": "]",
  "}": "\\}",
  "|": "|",
  "∣": "|",
  "‖": "\\|",
  "⟩": "\\rangle",
  "⌋": "\\rfloor",
  "⌉": "\\rceil",
};

const MATRIX_DELIM_ENV: Record<string, string> = {
  "()": "pmatrix",
  "[]": "bmatrix",
  "{}": "Bmatrix",
  "||": "vmatrix",
  "∣∣": "vmatrix",
  "‖‖": "Vmatrix",
};

function cleanMathText(s: string): string {
  return (s || "").replace(/[\u2061\u2062\u2063\u2064\u200b]/g, "");
}

function isSimpleScriptToken(tex: string): boolean {
  const t = tex.trim();
  return /^[A-Za-z0-9]$/.test(t);
}

function wrapScriptArg(tex: string): string {
  const t = tex.trim();
  if (!t) return "{}";
  return isSimpleScriptToken(t) ? t : `{${t}}`;
}

function joinTokens(parts: string[]): string {
  let out = "";
  let prevToken = "";
  for (const raw of parts) {
    if (!raw) continue;
    if (!out) {
      out = raw;
      prevToken = raw;
      continue;
    }
    const prevEnd = out[out.length - 1];
    const nextStart = raw[0];

    // Prevent `\Delta` + `x` from merging into `\Deltax`, and space after big operators like `\sum_{i=1}^n a_i`
    if (
      (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z0-9]/.test(raw)) ||
      (/^\\(?:lim|limsup|liminf|sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|bigoplus|bigotimes|max|min|sup|inf)(?![A-Za-z])/.test(
        prevToken
      ) &&
        !/^[,;.)\]]/.test(raw))
    ) {
      out += " " + raw;
      prevToken = raw;
      continue;
    }
    // Space around binary/relational operators when appropriate (e.g. `n = 2`, `x + \Delta x`)
    if (
      isSpacedBinaryOrRel(raw) &&
      prevEnd !== "(" &&
      prevEnd !== "[" &&
      prevEnd !== "{" &&
      !out.endsWith("\\left(") &&
      !out.endsWith("\\left[") &&
      !out.endsWith("\\left\\{")
    ) {
      out = out.trimEnd() + " " + raw.trim() + " ";
      prevToken = raw;
      continue;
    }
    if (out.endsWith(" ") && (nextStart === "," || nextStart === ";" || nextStart === ")" || nextStart === "]" || nextStart === "'")) {
      out = out.trimEnd() + raw;
      prevToken = raw;
      continue;
    }
    out += raw;
    prevToken = raw;
  }
  return out.replace(/ {2,}/g, " ").trim();
}

function isSpacedBinaryOrRel(token: string): boolean {
  const t = token.trim();
  return (
    t === "=" ||
    t === "+" ||
    t === "-" ||
    t === "<" ||
    t === ">" ||
    t === "\\times" ||
    t === "\\div" ||
    t === "\\cdot" ||
    t === "\\pm" ||
    t === "\\mp" ||
    t === "\\le" ||
    t === "\\leqslant" ||
    t === "\\ge" ||
    t === "\\geqslant" ||
    t === "\\ne" ||
    t === "\\approx" ||
    t === "\\equiv" ||
    t === "\\sim" ||
    t === "\\simeq" ||
    t === "\\cong" ||
    t === "\\propto" ||
    t === "\\in" ||
    t === "\\notin" ||
    t === "\\subset" ||
    t === "\\subseteq" ||
    t === "\\supset" ||
    t === "\\supseteq" ||
    t === "\\cup" ||
    t === "\\cap" ||
    t === "\\setminus" ||
    t === "\\to" ||
    t === "\\longrightarrow" ||
    t === "\\leftarrow" ||
    t === "\\leftrightarrow" ||
    t === "\\Rightarrow" ||
    t === "\\Leftarrow" ||
    t === "\\Leftrightarrow" ||
    t === "\\iff" ||
    t === "\\mapsto" ||
    t === "\\mid" ||
    t === "\\parallel" ||
    t === "\\land" ||
    t === "\\lor" ||
    t === "\\oplus" ||
    t === "\\otimes"
  );
}

function applyMathVariant(inner: string, variant: string | null): string {
  if (!variant || !inner) return inner;
  // Do not wrap if already a backslash command like \Delta or \sin
  if (/^\\[A-Za-z]+$/.test(inner.trim())) {
    if (variant === "double-struck" || variant === "bold" || variant === "bold-italic") {
      // Allow \mathbf{\Delta} or \boldsymbol{\alpha}
    } else {
      return inner;
    }
  }
  switch (variant) {
    case "double-struck":
      return `\\mathbb{${inner}}`;
    case "script":
      return `\\mathcal{${inner}}`;
    case "fraktur":
    case "bold-fraktur":
      return `\\mathfrak{${inner}}`;
    case "bold":
      return `\\mathbf{${inner}}`;
    case "bold-italic":
      return `\\boldsymbol{${inner}}`;
    case "sans-serif":
      return `\\mathsf{${inner}}`;
    case "monospace":
      return `\\mathtt{${inner}}`;
    case "normal":
      if (/^[A-Za-z]{2,}$/.test(inner)) {
        return KNOWN_FUNCTIONS.has(inner) ? `\\${inner}` : `\\operatorname{${inner}}`;
      }
      return inner;
    default:
      return inner;
  }
}

function convertIdentifierOrSymbolText(raw: string): string {
  let text = cleanMathText(raw);
  if (!text) return "";

  // Handle KaTeX \not combining solidus overlay (\u0338)
  let negated = false;
  if (text.includes("\u0338")) {
    negated = true;
    text = text.replace(/\u0338/g, "");
  }

  let mapped: string;
  if (KNOWN_FUNCTIONS.has(text)) {
    mapped = `\\${text}`;
  } else if (GREEK_MAP[text]) {
    mapped = GREEK_MAP[text];
  } else if (SPECIAL_SYMBOL_MAP[text]) {
    mapped = SPECIAL_SYMBOL_MAP[text];
  } else if (BIG_OPERATORS[text]) {
    mapped = BIG_OPERATORS[text];
  } else if (SPACED_OPERATOR_MAP[text]) {
    mapped = SPACED_OPERATOR_MAP[text];
  } else {
    // Convert multi-char string char-by-char if needed (e.g. Unicode math symbols)
    mapped = Array.from(text)
      .map((ch) => GREEK_MAP[ch] || SPECIAL_SYMBOL_MAP[ch] || ch)
      .join("");
  }

  return negated ? `\\not ${mapped}` : mapped;
}

function extractPrimeSuffix(supEl: Element): string | null {
  const raw = cleanMathText(supEl.textContent || "").trim();
  if (/^[′']+$/.test(raw)) {
    return "'".repeat(raw.length);
  }
  if (raw === "″") return "''";
  if (raw === "‴") return "'''";
  return null;
}

function isStretchyMo(el: Element): boolean {
  if (el.tagName.toLowerCase() !== "mo") return false;
  return el.getAttribute("fence") === "true" || el.getAttribute("stretchy") === "true";
}

function convertMtable(mtable: Element, envName?: string): string {
  const rows = Array.from(mtable.children).filter((c) => c.tagName.toLowerCase() === "mtr");
  const colAlign = (mtable.getAttribute("columnalign") || "").trim();

  // Detect KaTeX aligned environment: pairs of `right left` columns without matrix delimiters
  const isAligned = !envName && /^right(\s+left)?(\s+right\s+left)*$/i.test(colAlign) && colAlign.includes("left");
  const resolvedEnv = envName || (isAligned ? "aligned" : "matrix");

  const rowStrings = rows.map((tr) => {
    const cells = Array.from(tr.children).filter((c) => c.tagName.toLowerCase() === "mtd");
    const renderedCells = cells.map((td) => convertNode(td).trim());
    if (isAligned) {
      // Join pairs like `a` and `= b` as `a &= b`
      return renderedCells
        .filter((cell, idx) => !(cell === "" && idx > 1))
        .join(" & ")
        .replace(/\s+&\s+=/g, " &=")
        .trim();
    }
    return renderedCells.filter((_, idx) => idx < cells.length).join(" & ").trim();
  });

  if (resolvedEnv === "aligned" || resolvedEnv === "cases") {
    return `\\begin{${resolvedEnv}}\n${rowStrings.join(" \\\\\n")}\n\\end{${resolvedEnv}}`;
  }
  return `\\begin{${resolvedEnv}} ${rowStrings.join(" \\\\ ")} \\end{${resolvedEnv}}`;
}

function convertMrowChildren(children: Element[]): string {
  const parts: string[] = [];
  let i = 0;

  while (i < children.length) {
    const cur = children[i];
    const tag = cur.tagName.toLowerCase();

    // Case A: Paired delimiters around <mtable> -> pmatrix / bmatrix / cases / vmatrix
    if (tag === "mo" && i + 1 < children.length && children[i + 1].tagName.toLowerCase() === "mtable") {
      const leftTxt = cleanMathText(cur.textContent || "").trim();
      const mtable = children[i + 1];
      const nextAfter = i + 2 < children.length ? children[i + 2] : null;
      const rightTxt =
        nextAfter && nextAfter.tagName.toLowerCase() === "mo"
          ? cleanMathText(nextAfter.textContent || "").trim()
          : null;

      if (leftTxt === "{" && (rightTxt === null || rightTxt === "")) {
        parts.push(convertMtable(mtable, "cases"));
        i += rightTxt === "" ? 3 : 2;
        continue;
      }
      if (rightTxt !== null) {
        const env = MATRIX_DELIM_ENV[leftTxt + rightTxt];
        if (env) {
          parts.push(convertMtable(mtable, env));
          i += 3;
          continue;
        }
      }
    }

    // Case B: Binomial coefficient (<mo>(</mo> <mfrac linethickness="0px">...</mfrac> <mo>)</mo>)
    if (
      tag === "mo" &&
      cleanMathText(cur.textContent || "").trim() === "(" &&
      i + 2 < children.length &&
      children[i + 1].tagName.toLowerCase() === "mfrac" &&
      /^0(?:px|em|pt)?$/.test(children[i + 1].getAttribute("linethickness") || "") &&
      children[i + 2].tagName.toLowerCase() === "mo" &&
      cleanMathText(children[i + 2].textContent || "").trim() === ")"
    ) {
      const fracChildren = Array.from(children[i + 1].children);
      if (fracChildren.length >= 2) {
        parts.push(`\\binom{${convertNode(fracChildren[0])}}{${convertNode(fracChildren[1])}}`);
        i += 3;
        continue;
      }
    }

    // Case C: Stretchy `\left ... \right` delimiter pair inside <mrow>
    if (isStretchyMo(cur)) {
      const leftRaw = cleanMathText(cur.textContent || "").trim();
      const leftTex = leftRaw === "" ? "." : DELIM_LEFT_MAP[leftRaw];
      if (leftTex) {
        // Find matching closing stretchy <mo> at end or balanced depth
        let depth = 1;
        let matchIdx = -1;
        for (let j = i + 1; j < children.length; j++) {
          if (isStretchyMo(children[j])) {
            const txt = cleanMathText(children[j].textContent || "").trim();
            if (DELIM_LEFT_MAP[txt] && !DELIM_RIGHT_MAP[txt]) {
              depth++;
            } else if (DELIM_RIGHT_MAP[txt] || txt === "") {
              depth--;
              if (depth === 0) {
                matchIdx = j;
                break;
              }
            }
          }
        }
        if (matchIdx > i) {
          const rightRaw = cleanMathText(children[matchIdx].textContent || "").trim();
          const rightTex = rightRaw === "" ? "." : DELIM_RIGHT_MAP[rightRaw] || rightRaw;
          const innerTex = convertMrowChildren(children.slice(i + 1, matchIdx));
          parts.push(`\\left${leftTex} ${innerTex} \\right${rightTex}`);
          i = matchIdx + 1;
          continue;
        }
      }
    }

    // Merge consecutive non-whitespace <mtext> siblings into a single \text{...}
    if (tag === "mtext" && !/^[\s\u00a0\u2009\u2005\u2004\u205f]+$/.test(cur.textContent || "")) {
      let combined = cur.textContent || "";
      let j = i + 1;
      while (
        j < children.length &&
        children[j].tagName.toLowerCase() === "mtext" &&
        !/^[\u2009\u2005\u2004\u205f]+$/.test(children[j].textContent || "")
      ) {
        combined += children[j].textContent || "";
        j++;
      }
      const normalized = combined.replace(/\u00a0/g, " ").replace(/([#$%&_{}])/g, "\\$1");
      parts.push(`\\text{${normalized}}`);
      i = j;
      continue;
    }

    parts.push(convertNode(cur));
    i++;
  }

  return joinTokens(parts);
}

function convertMo(el: Element): string {
  const raw = cleanMathText(el.textContent || "").trim();
  if (!raw) return "";

  if (KNOWN_FUNCTIONS.has(raw)) return `\\${raw}`;
  if (BIG_OPERATORS[raw]) return BIG_OPERATORS[raw];
  if (SPACED_OPERATOR_MAP[raw]) return SPACED_OPERATOR_MAP[raw];
  if (DELIM_LEFT_MAP[raw] && !isStretchyMo(el)) return DELIM_LEFT_MAP[raw];
  if (DELIM_RIGHT_MAP[raw] && !isStretchyMo(el)) return DELIM_RIGHT_MAP[raw];
  if (SPECIAL_SYMBOL_MAP[raw]) return SPECIAL_SYMBOL_MAP[raw];
  if (GREEK_MAP[raw]) return GREEK_MAP[raw];
  if (raw === "," || raw === ";" || raw === ":" || raw === "!" || raw === "?") return raw;

  return convertIdentifierOrSymbolText(raw);
}

function convertMover(baseEl: Element, overEl: Element): string {
  const base = convertNode(baseEl).trim();
  const overRaw = cleanMathText(overEl.textContent || "").trim();
  const overStretchy = overEl.getAttribute("stretchy") === "true" || base.length > 1;

  if (overRaw === "^" || overRaw === "ˆ" || overRaw === "\u0302") {
    return overStretchy ? `\\widehat{${base}}` : `\\hat{${base}}`;
  }
  if (overRaw === "~" || overRaw === "˜" || overRaw === "\u0303") {
    return overStretchy ? `\\widetilde{${base}}` : `\\tilde{${base}}`;
  }
  if (overRaw === "¯" || overRaw === "ˉ" || overRaw === "\u00af" || overRaw === "\u0304" || overRaw === "―") {
    return overStretchy ? `\\overline{${base}}` : `\\bar{${base}}`;
  }
  if (overRaw === "→" || overRaw === "\u20d7") {
    return overStretchy ? `\\overrightarrow{${base}}` : `\\vec{${base}}`;
  }
  if (overRaw === "˙" || overRaw === "\u02d9" || overRaw === "\u0307") {
    return `\\dot{${base}}`;
  }
  if (overRaw === "¨" || overRaw === "\u00a8" || overRaw === "\u0308") {
    return `\\ddot{${base}}`;
  }
  if (overRaw === "ˇ" || overRaw === "\u02c7" || overRaw === "\u030c") {
    return `\\check{${base}}`;
  }
  if (overRaw === "˘" || overRaw === "\u02d8" || overRaw === "\u0306") {
    return `\\breve{${base}}`;
  }
  if (overRaw === "⏞" || overRaw === "\u23de") {
    return `\\overbrace{${base}}`;
  }

  const overTex = convertNode(overEl).trim();
  if (LIMIT_BASE_COMMANDS.has(base) || base.startsWith("\\overbrace{")) {
    return `${base}^${wrapScriptArg(overTex)}`;
  }
  return `\\overset{${overTex}}{${base}}`;
}

function convertMunder(baseEl: Element, underEl: Element): string {
  const base = convertNode(baseEl).trim();
  const underRaw = cleanMathText(underEl.textContent || "").trim();

  if (underRaw === "⏟" || underRaw === "\u23df") {
    return `\\underbrace{${base}}`;
  }
  if (underRaw === "_" || underRaw === "¯" || underRaw === "\u0332" || underRaw === "―") {
    return `\\underline{${base}}`;
  }

  const underTex = convertNode(underEl).trim();
  if (LIMIT_BASE_COMMANDS.has(base) || base.startsWith("\\underbrace{")) {
    return `${base}_${wrapScriptArg(underTex)}`;
  }
  return `\\underset{${underTex}}{${base}}`;
}

function convertNode(node: Element): string {
  const tag = node.tagName.toLowerCase().replace(/^[a-z0-9]+:/, "");
  const children = Array.from(node.children);

  switch (tag) {
    case "math":
    case "mrow":
    case "mpadded":
      return convertMrowChildren(children);

    case "mstyle": {
      const inner = convertMrowChildren(children);
      return applyMathVariant(inner, node.getAttribute("mathvariant"));
    }

    case "semantics": {
      const presentationChildren = children.filter((c) => {
        const t = c.tagName.toLowerCase();
        return t !== "annotation" && t !== "annotation-xml";
      });
      return convertMrowChildren(presentationChildren);
    }

    case "annotation":
    case "annotation-xml":
      return "";

    case "mi":
    case "mn": {
      const raw = convertIdentifierOrSymbolText(node.textContent || "");
      return applyMathVariant(raw, node.getAttribute("mathvariant"));
    }

    case "mo":
      return convertMo(node);

    case "mtext": {
      const raw = node.textContent || "";
      if (!raw) return "";
      if (raw === "\u2009") return "\\, ";
      if (raw === "\u2005" || raw === "\u205f") return "\\: ";
      if (raw === "\u2004") return "\\; ";
      if (/^[\s\u00a0]+$/.test(raw)) return "\\; ";
      const escaped = raw.replace(/\u00a0/g, " ").replace(/([#$%&_{}])/g, "\\$1");
      return `\\text{${escaped}}`;
    }

    case "mspace": {
      const w = node.getAttribute("width") || "";
      const em = parseFloat(w);
      if (!Number.isNaN(em)) {
        if (em < 0) return "\\!";
        if (em >= 1.8) return "\\qquad ";
        if (em >= 0.8) return "\\quad ";
        if (em >= 0.25) return "\\; ";
        if (em >= 0.2) return "\\: ";
        if (em > 0) return "\\, ";
      }
      return "";
    }

    case "mphantom":
      return `\\phantom{${convertMrowChildren(children)}}`;

    case "menclose": {
      const notation = (node.getAttribute("notation") || "").toLowerCase();
      const inner = convertMrowChildren(children);
      if (notation.includes("box")) return `\\boxed{${inner}}`;
      if (notation.includes("strike")) return `\\cancel{${inner}}`;
      if (notation === "top") return `\\overline{${inner}}`;
      if (notation === "bottom") return `\\underline{${inner}}`;
      return inner;
    }

    case "msqrt":
      return `\\sqrt{${convertMrowChildren(children)}}`;

    case "mroot": {
      if (children.length >= 2) {
        return `\\sqrt[${convertNode(children[1]).trim()}]{${convertNode(children[0]).trim()}}`;
      }
      return `\\sqrt{${convertMrowChildren(children)}}`;
    }

    case "mfrac": {
      if (children.length >= 2) {
        const num = convertNode(children[0]).trim();
        const den = convertNode(children[1]).trim();
        const thickness = node.getAttribute("linethickness") || "";
        if (/^0(?:px|em|pt)?$/.test(thickness)) {
          return `\\binom{${num}}{${den}}`;
        }
        return `\\frac{${num}}{${den}}`;
      }
      return convertMrowChildren(children);
    }

    case "msub": {
      if (children.length >= 2) {
        const base = convertNode(children[0]).trim();
        const sub = convertNode(children[1]).trim();
        return `${base}_${wrapScriptArg(sub)}`;
      }
      return convertMrowChildren(children);
    }

    case "msup": {
      if (children.length >= 2) {
        const base = convertNode(children[0]).trim();
        const prime = extractPrimeSuffix(children[1]);
        if (prime) {
          return `${base}${prime}`;
        }
        const sup = convertNode(children[1]).trim();
        if (sup === "^\\circ") {
          return `${base}^\\circ`;
        }
        return `${base}^${wrapScriptArg(sup)}`;
      }
      return convertMrowChildren(children);
    }

    case "msubsup": {
      if (children.length >= 3) {
        const base = convertNode(children[0]).trim();
        const sub = convertNode(children[1]).trim();
        const prime = extractPrimeSuffix(children[2]);
        if (prime) {
          return `${base}${prime}_${wrapScriptArg(sub)}`;
        }
        const sup = convertNode(children[2]).trim();
        return `${base}_${wrapScriptArg(sub)}^${wrapScriptArg(sup)}`;
      }
      return convertMrowChildren(children);
    }

    case "munder": {
      if (children.length >= 2) {
        return convertMunder(children[0], children[1]);
      }
      return convertMrowChildren(children);
    }

    case "mover": {
      if (children.length >= 2) {
        return convertMover(children[0], children[1]);
      }
      return convertMrowChildren(children);
    }

    case "munderover": {
      if (children.length >= 3) {
        const base = convertNode(children[0]).trim();
        const under = convertNode(children[1]).trim();
        const over = convertNode(children[2]).trim();
        const baseRaw = cleanMathText(children[0].textContent || "").trim();
        if (baseRaw === "→" || base === "\\to" || base === "\\rightarrow") {
          return under ? `\\xrightarrow[${under}]{${over}}` : `\\xrightarrow{${over}}`;
        }
        if (baseRaw === "←" || base === "\\leftarrow") {
          return under ? `\\xleftarrow[${under}]{${over}}` : `\\xleftarrow{${over}}`;
        }
        if (LIMIT_BASE_COMMANDS.has(base)) {
          return `${base}_${wrapScriptArg(under)}^${wrapScriptArg(over)}`;
        }
        return `\\overset{${over}}{\\underset{${under}}{${base}}}`;
      }
      return convertMrowChildren(children);
    }

    case "mtable":
      return convertMtable(node);

    case "mtr":
    case "mtd":
      return convertMrowChildren(children);

    default:
      return children.length > 0
        ? convertMrowChildren(children)
        : convertIdentifierOrSymbolText(node.textContent || "");
  }
}

export function mathmlElementToLatex(mathEl: Element): string | null {
  try {
    const tex = convertNode(mathEl).trim();
    return tex || null;
  } catch {
    return null;
  }
}
