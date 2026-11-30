import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import ts from "typescript";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Load installed SiYuan 3.8.6 Lute engine if present for end-to-end verification
const siyuanLutePath =
  "C:/Users/Lreb2006/AppData/Local/Programs/SiYuan/resources/stage/protyle/js/lute/lute.min.js";
let realLuteFactory = null;
if (fs.existsSync(siyuanLutePath)) {
  globalThis.window = globalThis;
  require(siyuanLutePath);
  realLuteFactory = () => globalThis.Lute.New();
}

// Compile mathmlToLatex.ts + converter.ts using TypeScript compiler API
const mathmlSource = fs.readFileSync(path.join(rootDir, "src", "mathmlToLatex.ts"), "utf8");
const mathmlTranspiled = ts.transpileModule(mathmlSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
});
const mathmlUrl =
  "data:text/javascript;base64," + Buffer.from(mathmlTranspiled.outputText).toString("base64");

const converterSource = fs
  .readFileSync(path.join(rootDir, "src", "converter.ts"), "utf8")
  .replace('from "./mathmlToLatex"', `from "${mathmlUrl}"`);
const transpiled = ts.transpileModule(converterSource, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.ESNext,
  },
});
const converterUrl =
  "data:text/javascript;base64," + Buffer.from(transpiled.outputText).toString("base64");
const { convertClipboardToMarkdown, shouldTransformClipboard } = await import(converterUrl);

const domParser = (html) => new JSDOM(html).window.document;

function makeAIStudioKatexHTML(latex, visualGarbage, isDisplay = false, inlineAttr = null) {
  const displayOpen = isDisplay ? '<span class="katex-display">' : "";
  const displayClose = isDisplay ? "</span>" : "";
  const mathDisplay = isDisplay ? ' display="block"' : "";
  const attr = inlineAttr !== null ? ` inline="${inlineAttr}"` : "";
  return `<ms-katex${attr}><pre class="rendered">${displayOpen}<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"${mathDisplay}><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">${latex}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">${visualGarbage}</span></span>${displayClose}</pre></ms-katex>`;
}

test("1. Exact reproduction of user screenshot: AI Studio Derivative Product Rule partial selection", () => {
  const aiStudioSelectionHTML = [
    `<ms-cmark-node><p><strong>第一步：写出乘积函数的导数定义</strong></p></ms-cmark-node>`,
    makeAIStudioKatexHTML(
      "[f(x)g(x)]' = \\lim_{\\Delta x \\to 0} \\frac{f(x + \\Delta x)g(x + \\Delta x) - f(x)g(x)}{\\Delta x}",
      "[f(x)g(x)]'=Δx→0limΔxf(x+Δx)g(x+Δx)-f(x)g(x)",
      true
    ),
    `<ms-cmark-node><p><strong>第二步：在分子中减去并加上中间项 ${makeAIStudioKatexHTML(
      "f(x)g(x + \\Delta x)",
      "f(x)g(x+Δx)",
      false,
      "true"
    )}</strong></p></ms-cmark-node>`,
    makeAIStudioKatexHTML(
      "= \\lim_{\\Delta x \\to 0} \\frac{f(x + \\Delta x)g(x + \\Delta x) - f(x)g(x + \\Delta x) + f(x)g(x + \\Delta x) - f(x)g(x)}{\\Delta x}",
      "=Δx→0limΔxf(x+Δx)g(x+Δx)-f(x)g(x+Δx)+f(x)g(x+Δx)-f(x)g(x)",
      true
    ),
    `<ms-cmark-node><p><strong>第三步：分组提取公因式</strong></p></ms-cmark-node>`,
    `<ms-cmark-node><p>前两项提取公因式 ${makeAIStudioKatexHTML(
      "g(x + \\Delta x)",
      "g(x+Δx)",
      false,
      "true"
    )}，后两项提取公因式 ${makeAIStudioKatexHTML("f(x)", "f(x)", false, "true")}：</p></ms-cmark-node>`,
    makeAIStudioKatexHTML(
      "= \\lim_{\\Delta x \\to 0} \\frac{[f(x + \\Delta x) - f(x)] \\cdot g(x + \\Delta x) + f(x) \\cdot [g(x + \\Delta x) - g(x)]}{\\Delta x}",
      "=Δx→0limΔx[f(x+Δx)-f(x)]·g(x+Δx)+f(x)·[g(x+Δx)-g(x)]",
      true
    ),
    `<ms-cmark-node><p><strong>第四步：拆分成两个极限之和</strong></p></ms-cmark-node>`,
    makeAIStudioKatexHTML(
      "= \\lim_{\\Delta x \\to 0} \\left[ \\frac{f(x + \\Delta x) - f(x)}{\\Delta x} \\cdot g(x + \\Delta x) \\right] + \\lim_{\\Delta x \\to 0} \\left[ f(x) \\cdot \\frac{g(x + \\Delta x) - g(x)}{\\Delta x} \\right]",
      "=Δx→0lim[Δxf(x+Δx)-f(x)·g(x+Δx)]+Δx→0lim[f(x)·Δxg(x+Δx)-g(x)]",
      true
    ),
  ].join("\n");

  assert.equal(shouldTransformClipboard(aiStudioSelectionHTML, "", ""), true);

  const md = convertClipboardToMarkdown(aiStudioSelectionHTML, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  // Must NOT contain any ```rendered code blocks or visual garbage
  assert.ok(!md.includes("```rendered"), `Unexpected rendered code fence in:\n${md}`);
  assert.ok(!md.includes("Δx→0lim"), `Unexpected visual katex-html text in:\n${md}`);

  // Inline formulas stay inline inside bold and inside sentences!
  assert.ok(md.includes("**第二步：在分子中减去并加上中间项 $f(x)g(x + \\Delta x)$**"), `Got:\n${md}`);
  assert.ok(md.includes("前两项提取公因式 $g(x + \\Delta x)$，后两项提取公因式 $f(x)$："), `Got:\n${md}`);

  // Display formulas become $$ ... $$ math blocks!
  assert.ok(
    md.includes("$$\n[f(x)g(x)]' = \\lim_{\\Delta x \\to 0} \\frac{f(x + \\Delta x)g(x + \\Delta x) - f(x)g(x)}{\\Delta x}\n$$"),
    `Got:\n${md}`
  );

  // Verify SiYuan's real Lute Md2BlockDOM turns this into 4 NodeMathBlock + 3 inline-math + 0 NodeCodeBlock!
  if (realLuteFactory) {
    const blockDOM = realLuteFactory().Md2BlockDOM(md);
    assert.ok(!blockDOM.includes('data-type="NodeCodeBlock"'), `Should have zero code blocks:\n${blockDOM}`);
    const mathBlocks = blockDOM.match(/data-type="NodeMathBlock"/g) || [];
    const inlineMaths = blockDOM.match(/inline-math/g) || [];
    assert.equal(mathBlocks.length, 4, "Should produce 4 display NodeMathBlocks");
    assert.equal(inlineMaths.length, 3, "Should produce 3 inline-math spans");
  }
});

test("2. Fallback stitcher repairs HTML already shattered by SiYuan DOMParser when raw capture unavailable", () => {
  // Simulate HTML5 DOMParser shattering <p> around <pre class="rendered"> BEFORE plugin receives textHTML
  const raw = `<p>前两项提取公因式 ${makeAIStudioKatexHTML(
    "g(x + \\Delta x)",
    "g(x+Δx)"
  )}，后两项提取公因式 ${makeAIStudioKatexHTML("f(x)", "f(x)")}：</p>`;
  const alreadyParsedOnce = new JSDOM(raw).window.document.body.innerHTML;

  // Confirm JSDOM really shattered <p> around <pre>
  assert.ok(alreadyParsedOnce.includes("<p>前两项提取公因式 <ms-katex></ms-katex></p>"));

  const md = convertClipboardToMarkdown(alreadyParsedOnce, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.equal(md, "前两项提取公因式 $g(x + \\Delta x)$，后两项提取公因式 $f(x)$：");
});

test("3. Single inline formula selected alone stays inline $...$, never promoted to $$...$$", () => {
  const html = makeAIStudioKatexHTML("f'(x)g(x) + f(x)g'(x)", "f'(x)g(x)+f(x)g'(x)", false, "true");
  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });
  assert.equal(md, "$f'(x)g(x) + f(x)g'(x)$");
});

test("4. CJK quoted bold **“减去一项，再补回一项”** is repaired and renders as strong in SiYuan", () => {
  const html = `<ms-cmark-node><p>证明的核心技巧是在分子中**“减去一项，再补回一项”**，从而凑出 ${makeAIStudioKatexHTML(
    "f(x)",
    "f(x)",
    false,
    "true"
  )} 的导数定义。</p></ms-cmark-node>`;
  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.equal(md, "证明的核心技巧是在分子中 **“减去一项，再补回一项”**，从而凑出 $f(x)$ 的导数定义。");
  if (realLuteFactory) {
    const dom = realLuteFactory().Md2BlockDOM(md);
    assert.ok(dom.includes('<span data-type="strong">“减去一项，再补回一项”</span>'), `Got:\n${dom}`);
  }
});

test("5. Tables containing $|x|$ pipes inside inline math do not break Markdown table columns", () => {
  const html = `<ms-cmark-node><table><thead><tr><th>函数</th><th>性质</th></tr></thead><tbody><tr><td>${makeAIStudioKatexHTML(
    "|x| + |y|",
    "|x|+|y|",
    false,
    "true"
  )}</td><td>非负</td></tr></tbody></table></ms-cmark-node>`;

  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.ok(md.includes("$\\|x\\| + \\|y\\|$"), `Pipes inside table math must be escaped:\n${md}`);
  if (realLuteFactory) {
    const dom = realLuteFactory().Md2BlockDOM(md);
    assert.ok(dom.includes('data-type="inline-math"'), `Table math should render as inline-math:\n${dom}`);
    assert.ok(dom.includes("<td>非负</td>"), `Second column must remain intact:\n${dom}`);
  }
});

test("6. Multi-line aligned / matrix LaTeX preserves \\\\ row breaks & entities (<, >, &)", () => {
  const html = makeAIStudioKatexHTML(
    "\\begin{aligned}\na &= b &lt; c \\\\\n&> d\n\\end{aligned}",
    "a=b<c>d",
    true
  );
  // Note: inside HTML <annotation>, &lt; and &amp; are HTML entities decoded by DOMParser
  const htmlEncoded = html.replace("&=", "&amp;=").replace("&>", "&amp;&gt;");
  const md = convertClipboardToMarkdown(htmlEncoded, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.equal(md, "$$\n\\begin{aligned}\na &= b < c \\\\\n&> d\n\\end{aligned}\n$$");
});

test("7. AI Studio <ms-code-block> keeps language & code intact while stripping header buttons/icons", () => {
  const html = `<ms-cmark-node><p>示例代码如下：</p><ms-code-block><div class="code-block-header"><span class="language">python</span><button><mat-icon>content_copy</mat-icon></button></div><pre><code>def deriv(f, x, dx=1e-6):\n    return (f(x + dx) - f(x)) / dx\n</code></pre><div class="footer"><button>Use code with caution.</button></div></ms-code-block></ms-cmark-node>`;

  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.ok(!md.includes("content_copy"), `Should strip icon text:\n${md}`);
  assert.ok(!md.includes("Use code with caution"), `Should strip caution button:\n${md}`);
  assert.ok(md.includes("```python\ndef deriv(f, x, dx=1e-6):"), `Should preserve python fence:\n${md}`);
});

test("8. Google redirect URLs are unwrapped and normal non-AI/non-math pastes are untouched", () => {
  const html = `<ms-cmark-node><p>参考 <a href="https://www.google.com/url?q=https%3A%2F%2Fkatex.org%2Fdocs%2Fsupported.html&sa=D">KaTeX 文档</a></p></ms-cmark-node>`;
  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });
  assert.equal(md, "参考 [KaTeX 文档](https://katex.org/docs/supported.html)");

  // Internal SiYuan paste, plain text, Office HTML, and normal non-math HTML must NOT be intercepted
  assert.equal(shouldTransformClipboard("<p>Hello <b>world</b></p>", "Hello world", "<div data-node-id='1'></div>"), false);
  assert.equal(shouldTransformClipboard("<p>Hello <b>world</b></p>", "Hello world", ""), false);
  assert.equal(shouldTransformClipboard('<p class="MsoNormal" style="mso-margin-top-alt:auto">Word</p>', "Word", ""), false);
});

test("9. End-to-end CJS bundle (dist/index.js) loads in SiYuan runtime and resolves paste event", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  globalThis.window = Object.assign(dom.window, { Lute: globalThis.Lute });
  globalThis.document = dom.window.document;
  globalThis.DOMParser = dom.window.DOMParser;

  const listeners = new Map();
  const mockSiyuan = {
    Plugin: class MockPlugin {
      constructor() {
        this.i18n = {};
        this.eventBus = {
          on(type, cb) {
            listeners.set(type, cb);
          },
          off(type) {
            listeners.delete(type);
          },
        };
      }
      addCommand() {}
      async loadData() {
        return {};
      }
      async saveData() {}
    },
    Setting: class MockSetting {
      addItem() {}
    },
    showMessage() {},
  };

  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "siyuan") return mockSiyuan;
    return origLoad.call(this, request, parent, isMain);
  };

  try {
    const PluginClass = require(path.join(rootDir, "dist", "index.js"));
    assert.equal(typeof PluginClass, "function");
    assert.equal(PluginClass.default, PluginClass);

    const plugin = new PluginClass();
    await plugin.onload();
    assert.ok(listeners.has("paste"), "Plugin must subscribe to eventBus paste");

    const sampleHTML = `<ms-cmark-node><p>公式 ${makeAIStudioKatexHTML("x^2 + y^2 = r^2", "x2+y2=r2", false, "true")} 成立。</p></ms-cmark-node>`;
    let prevented = false;
    let resolvedPayload = null;

    listeners.get("paste")({
      preventDefault() {
        prevented = true;
      },
      detail: {
        protyle: {},
        textHTML: sampleHTML,
        textPlain: "公式 x2+y2=r2 成立。",
        siyuanHTML: "",
        resolve(payload) {
          resolvedPayload = payload;
        },
      },
    });

    assert.equal(prevented, true, "event.preventDefault() must be called so SiYuan waits for resolve()");
    assert.deepEqual(resolvedPayload, {
      textPlain: "公式 $x^2 + y^2 = r^2$ 成立。",
      textHTML: "",
      siyuanHTML: "",
    });

    plugin.onunload();
    assert.equal(listeners.has("paste"), false, "Plugin must clean up eventBus listener on unload");
  } finally {
    Module._load = origLoad;
  }
});

test("10. Real Google AI Studio DOM (KaTeX with <annotation> stripped by Angular sanitizer — fixes x0x0 bug!)", async () => {
  const katex = (await import("katex")).default;

  // Exact simulation of Google AI Studio: katex.renderToString() with <annotation> stripped by sanitizer!
  const renderAIStudioSanitized = (tex, displayMode = false) => {
    const rawKatex = katex
      .renderToString(tex, { displayMode, throwOnError: false })
      .replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/gi, "");
    const inlineAttr = displayMode ? ' inline="false"' : ' inline="true"';
    return `<ms-katex${inlineAttr}><pre class="rendered">${rawKatex}</pre></ms-katex>`;
  };

  // Exact reproduction of the user's second screenshot ("总结与易错点提醒" with x0x0, 00, ××, n=2n=2, 9999)
  const screenshot2HTML = `
    <ms-cmark-node>
      <h3>总结与易错点提醒</h3>
      <ol>
        <li>
          <strong>通法记忆</strong>：凡是求连乘函数在某点 ${renderAIStudioSanitized("x_0")} 的导数，若其中<strong>唯一一项</strong>在 ${renderAIStudioSanitized("x_0")} 处为 ${renderAIStudioSanitized("0")}，则最终结果就等于：<strong>“为 ${renderAIStudioSanitized("0")} 那一项在 ${renderAIStudioSanitized("x_0")} 处的导数”</strong> ${renderAIStudioSanitized("\\times")} <strong>“其余所有项直接代入 ${renderAIStudioSanitized("x_0")} 的乘积”</strong>。
        </li>
        <li>
          <strong>注意符号</strong>：从 ${renderAIStudioSanitized("n = 2")} 到 ${renderAIStudioSanitized("n = 100")} 一共有 ${renderAIStudioSanitized("99")} <strong>个负数</strong>相乘，奇数个负号结果是<strong>负号</strong>，千万别算漏了负号！
        </li>
      </ol>
    </ms-cmark-node>
  `;

  const md = convertClipboardToMarkdown(screenshot2HTML, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.ok(!md.includes("x0x0"), `Must NOT duplicate x0x0:\n${md}`);
  assert.ok(!/处为 00|为 00/.test(md), `Must NOT duplicate 00:\n${md}`);
  assert.ok(!md.includes("××"), `Must NOT duplicate ××:\n${md}`);
  assert.ok(!md.includes("n=2n=2"), `Must NOT duplicate n=2n=2:\n${md}`);
  assert.ok(!md.includes("9999"), `Must NOT duplicate 9999:\n${md}`);

  assert.ok(md.includes("$x_0$"), `Should restore $x_0$:\n${md}`);
  assert.ok(md.includes("${0}$"), `Should wrap digit-initial inline math $\{0\}$ for SiYuan Lute:\n${md}`);
  assert.ok(md.includes("$\\times$"), `Should restore $\\times$:\n${md}`);
  assert.ok(md.includes("$n = 2$"), `Should restore $n = 2$:\n${md}`);
  assert.ok(md.includes("$n = 100$"), `Should restore $n = 100$:\n${md}`);
  assert.ok(md.includes("${99}$"), `Should wrap digit-initial inline math $\{99\}$ for SiYuan Lute:\n${md}`);

  if (realLuteFactory) {
    const blockDOM = realLuteFactory().Md2BlockDOM(md);
    const inlineMaths = blockDOM.match(/data-type="[^"]*inline-math[^"]*"/g) || [];
    assert.equal(inlineMaths.length, 10, `All 10 inline formulas should become SiYuan inline-math nodes:\n${md}\n${blockDOM}`);
  }

  // Also verify complex display equations from Screenshot 1 when <annotation> is stripped!
  const derivDisplay = renderAIStudioSanitized(
    "[f(x)g(x)]' = \\lim_{\\Delta x \\to 0} \\frac{f(x + \\Delta x)g(x + \\Delta x) - f(x)g(x)}{\\Delta x}",
    true
  );
  const derivMd = convertClipboardToMarkdown(derivDisplay, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });
  assert.ok(derivMd.startsWith("$$\n") && derivMd.endsWith("\n$$"), `Should be block math:\n${derivMd}`);
  assert.ok(derivMd.includes("\\lim_{\\Delta x \\to 0}"), `Should reconstruct \\lim_{\\Delta x \\to 0}:\n${derivMd}`);
  assert.ok(derivMd.includes("\\frac{"), `Should reconstruct \\frac:\n${derivMd}`);
  assert.ok(derivMd.includes("[f(x)g(x)]'"), `Should reconstruct prime:\n${derivMd}`);

  // Verify matrices, roots, sums, integrals, cases without <annotation>
  const advancedFormulas = [
    ["\\sqrt{x^2 + 1}", "\\sqrt{x^2 + 1}"],
    ["\\sqrt[3]{x + 1}", "\\sqrt[3]{x + 1}"],
    ["\\sum_{i=1}^{n} a_i^2", "\\sum_{i = 1}^n a_i^2"],
    ["\\int_0^{\\infty} e^{-x} dx", "\\int_0^{\\infty}"],
    ["\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "\\begin{pmatrix}"],
    ["\\begin{cases} x, & x \\ge 0 \\\\ -x, & x < 0 \\end{cases}", "\\begin{cases}"],
  ];
  for (const [inputTex, expectedSubstr] of advancedFormulas) {
    const out = convertClipboardToMarkdown(renderAIStudioSanitized(inputTex, true), "", {
      domParser,
      lute: realLuteFactory ? realLuteFactory() : null,
    });
    assert.ok(out.includes(expectedSubstr), `Input ${inputTex} -> Expected ${expectedSubstr} in:\n${out}`);
  }

  // Exact reproduction of the user's "解法二：导数定义法" screenshot (products, trig, \left(...\right), bold math, CJK \text)
  const screenshot3HTML = `
    <ms-cmark-node>
      <h3>解法二：导数定义法（考试中也很常用）</h3>
      <p>因为 ${renderAIStudioSanitized("f(1) = 0")}，直接套用一点处的导数定义：</p>
      ${renderAIStudioSanitized(
        "f'(1) = \\lim_{x \\to 1} \\frac{f(x) - f(1)}{x - 1} = \\lim_{x \\to 1} \\frac{\\tan \\frac{\\pi x}{4} - 1}{x - 1} \\cdot \\prod_{n=2}^{100} \\left( \\tan \\frac{\\pi x^n}{4} - n \\right)",
        true
      )}
      <p>拆成两部分求极限：</p>
      <ul>
        <li>前一部分（洛必达法则或导数定义）：${renderAIStudioSanitized(
          "\\lim_{x \\to 1} \\frac{\\tan \\frac{\\pi x}{4} - 1}{x - 1} = \\lim_{x \\to 1} \\frac{\\frac{\\pi}{4} \\sec^2 \\frac{\\pi x}{4}}{1} = \\frac{\\pi}{2}"
        )}</li>
        <li>后一部分（非零因子直接代入 ${renderAIStudioSanitized("x = 1")}）：${renderAIStudioSanitized(
          "\\prod_{n=2}^{100} (1 - n) = -99!"
        )}</li>
      </ul>
      <p>两者相乘，同样得到最终答案：</p>
      ${renderAIStudioSanitized(
        "-\\frac{\\mathbf{99!}\\,\\pi}{\\mathbf{2}} \\quad \\text{（或写成 } -\\frac{\\pi}{2} \\cdot 99! \\text{）}",
        true
      )}
    </ms-cmark-node>
  `;

  const md3 = convertClipboardToMarkdown(screenshot3HTML, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.ok(md3.includes("$f(1) = 0$"), `Got:\n${md3}`);
  assert.ok(md3.includes("\\prod_{n = 2}^{100} \\left("), `Should preserve \\left( ... \\right):\n${md3}`);
  assert.ok(md3.includes("\\sec^2"), `Should preserve \\sec^2:\n${md3}`);
  assert.ok(md3.includes("\\text{（或写成 }"), `Should preserve CJK \\text:\n${md3}`);
  assert.ok(md3.includes("\\mathbf{99}"), `Should preserve \\mathbf:\n${md3}`);

  if (realLuteFactory) {
    const dom3 = realLuteFactory().Md2BlockDOM(md3);
    const mathBlocks3 = dom3.match(/data-type="NodeMathBlock"/g) || [];
    const inlineMaths3 = dom3.match(/data-type="[^"]*inline-math[^"]*"/g) || [];
    assert.equal(mathBlocks3.length, 2, `Should produce 2 display NodeMathBlocks:\n${md3}`);
    assert.equal(inlineMaths3.length, 4, `Should produce 4 inline-math spans:\n${md3}`);
  }
});

test("11. ChatGPT HTML selection: \\(...\\)/\\[...\\], smashed consecutive blocks, blockquotes, tables, & protected LaTeX code", async () => {
  const katex = (await import("katex")).default;

  const chatgptHTML = `
    <div data-message-author-role="assistant">
      <p data-start="10" data-end="180">\\[ 10=1\\times 2^3+0\\times 2^2+1\\times 2^1+0\\times 2^0 \\]一般地，设整数共有 <code>w</code> 位，第 <code>i</code> 位的值为 \\(b_i\\)，每个 \\(b_i\\) 只能是 0 或 1。</p>
      <p>\\[ x\\mathbin{\\hat{}}0=x \\]\\[ x\\mathbin{\\hat{}}x=0 \\]\\[ (x\\mathbin{\\hat{}}y)\\mathbin{\\hat{}}y=x \\]最后一个性质可以逐位理解。</p>
      <blockquote>
        <p><strong>注意：</strong> 当学习率 \\(\\eta\\) 过大时，优化过程可能发散；为了保证收敛，需要合理选择步长：<br>\\[<br>\\eta&gt;0<br>\\]</p>
      </blockquote>
      <table>
        <thead><tr><th>参数</th><th>取值</th></tr></thead>
        <tbody>
          <tr><td>学习率</td><td>\\(\\eta=10^{-4}\\)</td></tr>
          <tr><td>范数</td><td>\\(|x|+|y|\\)</td></tr>
          <tr><td>盒子</td><td>\\[ \\boxed{\\text{KV Cache} = 2 \\cdot L \\cdot n_{kv} \\cdot d_h \\cdot S \\cdot \\text{bytes}} \\]</td></tr>
        </tbody>
      </table>
      <p>编号公式：\\[ E=mc^2\\tag{1} \\]</p>
      <pre><code class="language-latex">\\begin{aligned}\na &amp;= b \\\\\nc &amp;= d\n\\end{aligned}\n\\(not_math\\)</code></pre>
    </div>
  `;

  assert.equal(shouldTransformClipboard(chatgptHTML, "", ""), true);

  const md = convertClipboardToMarkdown(chatgptHTML, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  // 1) Smashed consecutive display blocks split cleanly onto separate paragraphs
  assert.ok(
    md.includes("$$\n10=1\\times 2^3+0\\times 2^2+1\\times 2^1+0\\times 2^0\n$$\n\n一般地，设整数共有 `w` 位，第 `i` 位的值为 $b_i$，每个 $b_i$ 只能是 0 或 1。"),
    `Got:\n${md}`
  );
  assert.ok(
    md.includes("$$\nx\\mathbin{\\hat{}}0=x\n$$\n\n$$\nx\\mathbin{\\hat{}}x=0\n$$\n\n$$\n(x\\mathbin{\\hat{}}y)\\mathbin{\\hat{}}y=x\n$$\n\n最后一个性质可以逐位理解。"),
    `Got:\n${md}`
  );

  // 2) Blockquote keeps > prefix on every line of the display math block
  assert.ok(md.includes("> **注意：** 当学习率 $\\eta$ 过大时"), `Got:\n${md}`);
  assert.ok(md.includes("> $$\n> \\eta>0\n> $$"), `Blockquote math must keep > prefix:\n${md}`);

  // 3) Table cell inline math stays inline with | escaped
  assert.ok(md.includes("$\\eta=10^{-4}$"), `Got:\n${md}`);
  assert.ok(md.includes("$\\|x\\|+\\|y\\|$"), `Table pipes must be escaped:\n${md}`);
  assert.ok(!md.includes("\\["), `No unconverted \\[ should remain outside code:\n${md.replace(/```[\s\S]*?```/g, "")}`);

  // 4) Protected LaTeX code block must NOT be converted to $$...$$
  assert.ok(
    md.includes("```latex\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\n\\(not_math\\)\n```"),
    `Code block with LaTeX source must stay untouched:\n${md}`
  );

  // 5) Real SiYuan Lute + KaTeX verification
  if (realLuteFactory) {
    const dom = realLuteFactory().Md2BlockDOM(md);
    const mathBlocks = dom.match(/data-type="NodeMathBlock"/g) || [];
    const codeBlocks = dom.match(/data-type="NodeCodeBlock"/g) || [];
    assert.equal(mathBlocks.length, 6, `Expected 6 NodeMathBlocks (4 top + 1 blockquote + 1 tagged):\n${md}`);
    assert.equal(codeBlocks.length, 1, `Expected 1 preserved LaTeX NodeCodeBlock:\n${md}`);
  }

  for (const tex of [
    "10=1\\times 2^3+0\\times 2^2+1\\times 2^1+0\\times 2^0",
    "x\\mathbin{\\hat{}}0=x",
    "\\boxed{\\text{KV Cache} = 2 \\cdot L \\cdot n_{kv} \\cdot d_h \\cdot S \\cdot \\text{bytes}}",
    "E=mc^2\\tag{1}",
    "\\eta>0",
  ]) {
    const rendered = katex.renderToString(tex, { displayMode: true, throwOnError: true });
    assert.ok(rendered.includes("katex"), `KaTeX should render ${tex}`);
  }
});

test("12. ChatGPT CodeMirror 6 (.cm-content/.cm-line), header languages, Mermaid SVG <style> cleanup, & utm_source", () => {
  const html = `
    <div data-message-author-role="assistant">
      <pre>
        <div class="flex items-center justify-between">
          <div>python</div>
          <button>Add to chat</button>
          <button>Copy code</button>
        </div>
        <div class="cm-editor">
          <div class="cm-content">
            <div class="cm-line">import numpy as np</div>
            <div class="cm-line">def softmax(x):</div>
            <div class="cm-line">    return np.exp(x) / np.sum(np.exp(x))</div>
          </div>
        </div>
      </pre>
      <pre>
        <div><div>&lt;/&gt; C++</div><button>复制代码</button></div>
        <div class="cm-content">
          <div class="cm-line">int lowbit(int x) {</div>
          <div class="cm-line">    return x &amp; -x;</div>
          <div class="cm-line">}</div>
        </div>
      </pre>
      <pre>
        <div><div>纯文本</div><button>Copy code</button></div>
        <div class="cm-content">
          <div class="cm-line">位编号   3  2  1  0</div>
          <div class="cm-line">这一位的值 1  0  1  0</div>
        </div>
      </pre>
      <svg id="chatgpt-mermaid-_r_1ud_"><style>#chatgpt-mermaid-_r_1ud_{font-family:sans-serif;}</style><g></g></svg>
      <p>参考 <a href="https://example.com/paper?id=1&amp;utm_source=chatgpt.com">Paper</a></p>
    </div>
  `;

  assert.equal(shouldTransformClipboard(html, "", ""), true);

  const md = convertClipboardToMarkdown(html, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  assert.ok(
    md.includes("```python\nimport numpy as np\ndef softmax(x):\n    return np.exp(x) / np.sum(np.exp(x))\n```"),
    `CodeMirror Python lines must not collapse:\n${md}`
  );
  assert.ok(
    md.includes("```cpp\nint lowbit(int x) {\n    return x & -x;\n}\n```"),
    `C++ header should normalize to cpp:\n${md}`
  );
  assert.ok(
    md.includes("```text\n位编号   3  2  1  0\n这一位的值 1  0  1  0\n```"),
    `纯文本 header should normalize to text:\n${md}`
  );
  assert.ok(!md.includes("Add to chat") && !md.includes("Copy code") && !md.includes("复制代码"), `No button noise:\n${md}`);
  assert.ok(!md.includes("chatgpt-mermaid") && !md.includes("font-family"), `Mermaid SVG <style> CSS must be stripped:\n${md}`);
  assert.ok(md.includes("[Paper](https://example.com/paper?id=1)"), `utm_source=chatgpt.com must be stripped:\n${md}`);
});

test("13. ChatGPT plain-text Copy button (rawHTML empty) converts \\(...\\)/\\[...\\] while protecting fenced/inline code", () => {
  const plainWithMath = [
    "已知 \\(f(x)=x^2+2x+1\\)，并且有",
    "",
    "\\[",
    "E = mc^2",
    "\\]",
    "",
    "> 注意：当 \\(\\eta\\) 很大时",
    "> \\[",
    "> \\eta > 0",
    "> \\]",
    "",
    "| 参数 | 值 |",
    "| --- | --- |",
    "| 范数 | \\(|x| + |y|\\) |",
    "| 步长 | \\(\\eta = 10^{-4}\\) |",
    "",
    "```latex",
    "\\(keep_in_code\\)",
    "\\[",
    "a = b",
    "\\]",
    "```",
    "",
    "行内源码 `\\[keep_inline\\]` 也不能改。",
  ].join("\n");

  assert.equal(shouldTransformClipboard("", plainWithMath, ""), true);
  assert.equal(shouldTransformClipboard("", "plain text without any math", ""), false);
  assert.equal(shouldTransformClipboard("", "```\n\\(only_in_code\\)\n```", ""), false);
  assert.equal(shouldTransformClipboard("", "only `\\[in_inline_code\\]` here", ""), false);

  const md = convertClipboardToMarkdown("", plainWithMath);
  assert.ok(md.includes("已知 $f(x)=x^2+2x+1$，并且有"), `Got:\n${md}`);
  assert.ok(md.includes("$$\nE = mc^2\n$$"), `Got:\n${md}`);
  assert.ok(md.includes("> 注意：当 $\\eta$ 很大时\n> $$\n> \\eta > 0\n> $$"), `Got:\n${md}`);
  assert.ok(md.includes("| 范数 | $\\|x\\| + \\|y\\|$ |"), `Got:\n${md}`);
  assert.ok(md.includes("| 步长 | $\\eta = 10^{-4}$ |"), `Got:\n${md}`);
  assert.ok(md.includes("```latex\n\\(keep_in_code\\)\n\\[\na = b\n\\]\n```"), `Got:\n${md}`);
  assert.ok(md.includes("行内源码 `\\[keep_inline\\]` 也不能改。"), `Got:\n${md}`);

  if (realLuteFactory) {
    const dom = realLuteFactory().Md2BlockDOM(md);
    const mathBlocks = dom.match(/data-type="NodeMathBlock"/g) || [];
    const codeBlocks = dom.match(/data-type="NodeCodeBlock"/g) || [];
    assert.equal(mathBlocks.length, 2, `Plain copy should produce 2 NodeMathBlocks:\n${md}`);
    assert.equal(codeBlocks.length, 1, `Plain copy should preserve 1 LaTeX NodeCodeBlock:\n${md}`);
  }
});

test("14. AI Studio regression: code.rendered inline code (const a = $1, <br>), task list checked boxes, code language detection, & Mermaid header", () => {
  const aiStudioHTML = `
    <ms-cmark-node>
      <p>这是一段包含<strong>加粗文本</strong>和行内代码(<code class="rendered">const a = $1</code>) 的混合段落。</p>
      <table>
        <thead><tr><th>左对齐</th><th>居中对齐</th><th>右对齐</th></tr></thead>
        <tbody>
          <tr><td>正则表达式</td><td><code class="rendered">/\\$\\$[\\s\\S]*?\\$\\$/g</code></td><td>包含管道符 a | b</td></tr>
          <tr><td>思源文档</td><td><code class="rendered">lute.Md2BlockDOM()</code></td><td>预算：$1,200</td></tr>
        </tbody>
      </table>
      <ol>
        <li><p>无序子项：</p>
          <pre><code>// 列表内的代码块测试
const fixPaste = (html) =&gt; html.replace(/\\u00A0/g, ' ');</code></pre>
        </li>
        <li><p>任务列表：</p>
          <ul>
            <li><input type="checkbox" aria-checked="true" disabled=""> 已完成：识别行内节点并还原为 <code class="rendered">$...$</code></li>
            <li><input type="checkbox" disabled=""> 待开发：修复表格单元格内的 <code class="rendered">|</code> 与 <code class="rendered">&lt;br&gt;</code> 换行丢失问题</li>
          </ul>
        </li>
      </ol>
      <ms-code-block>
        <mat-expansion-panel-header>
          <button><mat-icon>code</mat-icon><span>Python</span></button>
          <button><mat-icon>content_copy</mat-icon></button>
        </mat-expansion-panel-header>
        <pre><code>import re

def clean_markdown(text: str) -&gt; str:
    return text</code></pre>
      </ms-code-block>
      <ms-code-block>
        <div class="header"><span>图表</span></div>
        <img src="data:image/png;base64,abc" alt="flow">
      </ms-code-block>
      <details>
        <summary>折叠块</summary>
        <ul><li>折叠块内部的内容：包含一段 <code class="rendered">inline code</code>。</li></ul>
      </details>
    </ms-cmark-node>
  `;

  assert.equal(shouldTransformClipboard(aiStudioHTML, "", ""), true);

  const md = convertClipboardToMarkdown(aiStudioHTML, "", {
    domParser,
    lute: realLuteFactory ? realLuteFactory() : null,
  });

  // Inline <code class="rendered"> must stay wrapped in backticks (not flattened to <span>!)
  assert.ok(md.includes("`const a = $1`"), `Inline code $1 must stay code:\n${md}`);
  assert.ok(md.includes("lute.Md2BlockDOM()"), `Got:\n${md}`);
  assert.ok(md.includes("`inline code`"), `Details inline code must stay code:\n${md}`);
  assert.ok(md.includes("`<br>`"), `Inline code <br> must stay \`<br>\` without breaking line:\n${md}`);
  assert.ok(!md.includes("<br>\n换行丢失问题"), `<br> must not create literal newline:\n${md}`);

  // Checked checkbox preserved via aria-checked="true"
  assert.ok(/\[[Xx]\] 已完成/.test(md), `Checked task item must be [X] or [x]:\n${md}`);

  // Automatic code language detection for AI Studio <mat-expansion-panel-header> and bare <pre>
  assert.ok(md.includes("```python\nimport re"), `AI Studio mat-expansion-panel-header Python must detect python:\n${md}`);
  assert.ok(/```javascript\n[ \t]*\/\/ 列表内的代码块测试/.test(md), `Bare JS pre must infer javascript:\n${md}`);

  // Mermaid <ms-code-block> header "图表" stripped, image preserved
  assert.ok(!/(?:^|\n)图表(?:\n|$)/.test(md), `Mermaid header '图表' should be stripped:\n${md}`);
  assert.ok(md.includes("![flow](data:image/png;base64,abc)"), `Mermaid image should be preserved:\n${md}`);
});

test("15. ChatGPT Copy-button dual HTML+plainText syncs languages, infers languages on HTML-only, and joins split-<span> math", () => {
  const html = `
    <div data-message-author-role="assistant">
      <p>设函数 <span>\\(</span><span>f(x)=x^2+2x+1</span><span>\\)</span>，其导数为 \\(f'(x)=2x+2\\)。</p>
      <pre><code>import numpy as np

def softmax(x):
    return np.exp(x) / np.sum(np.exp(x))</code></pre>
      <pre><code>const data = { title: "test", enabled: true };
function handlePaste(event) {
    console.log(data, event);
}</code></pre>
      <pre><code>&lt;div class="container"&gt;
    &lt;strong&gt;加粗&lt;/strong&gt;
&lt;/div&gt;</code></pre>
      <pre><code>\\begin{aligned}
f(x)&amp;=x^2+2x+1\\\\
f'(x)&amp;=2x+2
\\end{aligned}</code></pre>
      <pre><code>第一行
    缩进四个空格</code></pre>
    </div>
  `;

  const plainWithFences = [
    "设函数 \\(f(x)=x^2+2x+1\\)",
    "",
    "```python",
    "import numpy as np",
    "",
    "def softmax(x):",
    "    return np.exp(x) / np.sum(np.exp(x))",
    "```",
    "",
    "```javascript",
    "const data = { title: \"test\", enabled: true };",
    "function handlePaste(event) {",
    "    console.log(data, event);",
    "}",
    "```",
    "",
    "```html",
    "<div class=\"container\">",
    "    <strong>加粗</strong>",
    "</div>",
    "```",
    "",
    "```latex",
    "\\begin{aligned}",
    "f(x)&=x^2+2x+1\\\\",
    "f'(x)&=2x+2",
    "\\end{aligned}",
    "```",
    "",
    "```",
    "第一行",
    "    缩进四个空格",
    "```",
  ].join("\n");

  const lute = realLuteFactory ? realLuteFactory() : null;

  // Case A: Both HTML and fenced plainText available
  const mdSynced = convertClipboardToMarkdown(html, plainWithFences, { domParser, lute });
  assert.ok(mdSynced.includes("设函数 $f(x)=x^2+2x+1$，其导数为 $f'(x)=2x+2$。"), `Split-span math:\n${mdSynced}`);
  assert.ok(mdSynced.includes("```python\nimport numpy as np"), `Synced python:\n${mdSynced}`);
  assert.ok(mdSynced.includes("```javascript\nconst data ="), `Synced javascript:\n${mdSynced}`);
  assert.ok(mdSynced.includes("```html\n<div class=\"container\">"), `Synced html:\n${mdSynced}`);
  assert.ok(mdSynced.includes("```latex\n\\begin{aligned}"), `Synced latex:\n${mdSynced}`);
  assert.ok(mdSynced.includes("```\n第一行"), `Unlabeled block must stay unlabeled:\n${mdSynced}`);

  // Case B: Empty plainText (browser selection inside <pre><code> without plain fences) — content inference!
  const mdInferred = convertClipboardToMarkdown(html, "", { domParser, lute });
  assert.ok(mdInferred.includes("```python\nimport numpy as np"), `Inferred python:\n${mdInferred}`);
  assert.ok(mdInferred.includes("```javascript\nconst data ="), `Inferred javascript:\n${mdInferred}`);
  assert.ok(mdInferred.includes("```html\n<div class=\"container\">"), `Inferred html:\n${mdInferred}`);
  assert.ok(mdInferred.includes("```latex\n\\begin{aligned}"), `Inferred latex:\n${mdInferred}`);
  assert.ok(mdInferred.includes("```\n第一行"), `Plain Chinese text block must not get bogus language:\n${mdInferred}`);

  if (lute) {
    const dom = lute.Md2BlockDOM(mdInferred);
    const inlineMaths = dom.match(/data-type="[^"]*inline-math[^"]*"/g) || [];
    const codeBlocks = dom.match(/data-type="NodeCodeBlock"/g) || [];
    assert.equal(inlineMaths.length, 2, `Should render both inline formulas:\n${mdInferred}`);
    assert.equal(codeBlocks.length, 5, `LaTeX code block must stay NodeCodeBlock:\n${mdInferred}`);
  }
});

test("16. ChatGPT Mermaid SVG, Vector SVG, & Chart SVG render as embedded SVG images while small icon SVGs & leaked CSS are stripped", () => {
  const html = `
    <div data-message-author-role="assistant">
      <h3>9. Mermaid 流程图</h3>
      <svg id="chatgpt-mermaid-_r_jc_" viewBox="0 0 420 120">
        <style>#chatgpt-mermaid-_r_jc_{font-family:sans-serif;}</style>
        <foreignObject x="10" y="10" width="120" height="40">
          <div><p>剪贴板 HTML<br>解析</p></div>
        </foreignObject>
        <rect x="160" y="10" width="100" height="40" fill="#eee"/>
        <text x="170" y="35">思源插入</text>
      </svg>
      <h3>10. SVG 矢量图形</h3>
      <svg width="200" height="120" viewBox="0 0 200 120">
        <circle cx="60" cy="60" r="40" fill="#3b82f6"/>
        <rect x="120" y="30" width="50" height="50" fill="#10b981"/>
      </svg>
      <h3>11. 数据可视化组件</h3>
      <svg width="400" height="220" viewBox="0 0 400 220">
        <text x="20" y="20">训练损失</text>
        <text x="120" y="20">验证损失</text>
        <polyline points="40,180 140,120 240,70 340,40" fill="none" stroke="#2563eb"/>
      </svg>
      <p><button><svg width="16" height="16"><path d="M0 0h16v16z"/></svg>Copy</button></p>
      <p>#chatgpt-mermaid-_r_fallback_{font-family:-apple-system-body,sans-serif;fill:rgb(13,13,13);}</p>
    </div>
  `;

  const lute = realLuteFactory ? realLuteFactory() : null;
  const md = convertClipboardToMarkdown(html, "", { domParser, lute });

  const dataUriMatches = md.match(/!\[(?:Mermaid Diagram|SVG Graphic)\]\(data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)\)/g) || [];
  assert.equal(dataUriMatches.length, 3, `All 3 graphic SVGs (Mermaid, Vector, Chart) must become embedded SVG images:\n${md}`);

  // Decode Mermaid SVG and verify xmlns, viewBox, XHTML foreignObject, self-closed <br/>, and Unicode text
  const firstB64 = /!\[Mermaid Diagram\]\(data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)\)/.exec(md)?.[1];
  assert.ok(firstB64, `Mermaid SVG must be present:\n${md}`);
  const decodedMermaid = Buffer.from(firstB64, "base64").toString("utf8");
  assert.ok(decodedMermaid.includes('xmlns="http://www.w3.org/2000/svg"'), decodedMermaid);
  assert.equal((decodedMermaid.match(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g) || []).length, 1, decodedMermaid);
  assert.ok(decodedMermaid.includes('viewBox="0 0 420 120"'), decodedMermaid);
  assert.ok(decodedMermaid.includes('width="420"') && decodedMermaid.includes('height="120"'), decodedMermaid);
  assert.ok(decodedMermaid.includes('xmlns="http://www.w3.org/1999/xhtml"'), decodedMermaid);
  assert.equal((decodedMermaid.match(/xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g) || []).length, 1, decodedMermaid);
  assert.ok(/<br\s*\/>/.test(decodedMermaid), `XML inside foreignObject must self-close <br/>:\n${decodedMermaid}`);
  assert.ok(decodedMermaid.includes("剪贴板 HTML"), decodedMermaid);

  // Neither CSS leak nor bare chart axis/label text dump should appear in Markdown
  assert.ok(!md.includes("font-family"), `Leaked Mermaid CSS must be stripped:\n${md}`);
  assert.ok(!md.includes("_r_fallback_"), `Fallback leaked CSS paragraph must be stripped:\n${md}`);
  assert.ok(!/\n训练损失/.test(md), `Chart SVG text must stay inside SVG image, not dumped as text:\n${md}`);
});

test("17. ChatGPT collapsed Python code blocks recover all newlines/indentation via recursive <div> AND plainText fallback", () => {
  // Case A: Nested <div> CodeMirror structure with classes stripped
  const nestedDivHTML = `
    <div data-message-author-role="assistant">
      <pre><div><div><div>import numpy as np</div><div><br></div><div>def softmax(x):</div><div>    return np.exp(x) / np.sum(np.exp(x))</div></div></div></pre>
    </div>
  `;
  const lute = realLuteFactory ? realLuteFactory() : null;
  const mdNested = convertClipboardToMarkdown(nestedDivHTML, "", { domParser, lute });
  assert.ok(
    mdNested.includes("```python\nimport numpy as np\n\ndef softmax(x):\n    return np.exp(x) / np.sum(np.exp(x))\n```"),
    `Recursive div lines must preserve blank line and indentation:\n${mdNested}`
  );

  // Case B & C: Single-line collapsed <pre><code> paired with multi-line plainText (exact bug3 cases)
  const collapsedHTML = `
    <div data-message-author-role="assistant">
      <pre><code>import numpy as npdef softmax(x):    """计算 Softmax 概率分布"""    exp_x = np.exp(x - np.max(x))    return exp_x / np.sum(exp_x)x = np.array([1.0, 2.0, 3.0])print(softmax(x))</code></pre>
      <p>对应的 Python 实现：</p>
      <pre><code>for epoch in range(10):    optimizer.zero_grad()    loss = model(x)    loss.backward()    optimizer.step()</code></pre>
    </div>
  `;
  const plainText = [
    "import numpy as np",
    "",
    "def softmax(x):",
    '    """计算 Softmax 概率分布"""',
    "    exp_x = np.exp(x - np.max(x))",
    "    return exp_x / np.sum(exp_x)",
    "",
    "x = np.array([1.0, 2.0, 3.0])",
    "print(softmax(x))",
    "",
    "对应的 Python 实现：",
    "",
    "for epoch in range(10):",
    "    optimizer.zero_grad()",
    "    loss = model(x)",
    "    loss.backward()",
    "    optimizer.step()",
  ].join("\n");

  const mdRecovered = convertClipboardToMarkdown(collapsedHTML, plainText, { domParser, lute });
  assert.ok(
    mdRecovered.includes('```python\nimport numpy as np\n\ndef softmax(x):\n    """计算 Softmax 概率分布"""\n    exp_x = np.exp(x - np.max(x))\n    return exp_x / np.sum(exp_x)\n\nx = np.array([1.0, 2.0, 3.0])\nprint(softmax(x))\n```'),
    `Collapsed softmax Python must recover exact newlines:\n${mdRecovered}`
  );
  assert.ok(
    mdRecovered.includes("```python\nfor epoch in range(10):\n    optimizer.zero_grad()\n    loss = model(x)\n    loss.backward()\n    optimizer.step()\n```"),
    `Collapsed training loop must recover newlines & python language:\n${mdRecovered}`
  );
});

test("18. DeepSeek code blocks: preserves table-header line 1, detects python/markdown, & removes banner/header paragraphs", () => {
  const deepseekHTML = `
    <div class="ds-markdown">
      <h2>代码块测试</h2>
      <div class="md-code-block">
        <div class="md-code-block-banner-wrap">
          <div class="md-code-block-banner">
            <div class="md-code-block-infostring">python</div>
            <div class="md-code-block-action"><button>复制</button><button>下载</button></div>
          </div>
        </div>
        <pre><span class="token keyword">def</span> f(x):
    <span class="token keyword">return</span> x ** 2  <span class="token comment"># $不是公式$, **不是粗体**</span>

print(f(3))</pre>
      </div>
      <div class="md-code-block">
        <div class="md-code-block-banner-wrap">
          <div class="md-code-block-banner">
            <div class="md-code-block-infostring">markdown</div>
            <div class="md-code-block-action"><button>复制</button><button>下载</button></div>
          </div>
        </div>
        <pre><span class="token table"><span class="token table-header-row"><span class="token table-header important">| 表格 | 在代码块中 |</span></span>
<span class="token table-line">|---|---|</span>
| $x$ | 不应渲染为公式 |</span></pre>
      </div>
      <div class="header-sibling-case">
        <div><span>python</span><button>复制</button><button>下载</button></div>
        <pre><span>x = 42</span>\n<span>print(x)</span></pre>
      </div>
    </div>
  `;

  // Must intercept DeepSeek HTML even with zero math formulas inside prose!
  assert.equal(shouldTransformClipboard(deepseekHTML, "", ""), true);

  const lute = realLuteFactory ? realLuteFactory() : null;
  const md = convertClipboardToMarkdown(deepseekHTML, "", { domParser, lute });

  assert.ok(
    md.includes("```python\ndef f(x):\n    return x ** 2  # $不是公式$, **不是粗体**\n\nprint(f(3))\n```"),
    `DeepSeek python code block must work:\n${md}`
  );
  assert.ok(
    md.includes("```markdown\n| 表格 | 在代码块中 |\n|---|---|\n| $x$ | 不应渲染为公式 |\n```"),
    `DeepSeek markdown code block MUST keep line 1 '| 表格 | 在代码块中 |' and detect markdown:\n${md}`
  );
  assert.ok(md.includes("```python\nx = 42\nprint(x)\n```"), `Sibling header python must work:\n${md}`);
  assert.ok(!/\npython\n|\nmarkdown\n/.test(md), `No stray 'python' or 'markdown' paragraphs should leak:\n${md}`);
  assert.ok(!md.includes("复制") && !md.includes("下载"), `No UI button text should leak:\n${md}`);
});


