import { Plugin, Setting, showMessage } from "siyuan";
import {
  convertClipboardToMarkdown,
  DEFAULT_SETTINGS,
  type LuteLike,
  type PastePluginSettings,
  shouldTransformClipboard,
} from "./converter";
import "./index.css";

const STORAGE_NAME = "settings.json";
const RAW_CLIPBOARD_TTL_MS = 2500;

interface RawClipboardSnapshot {
  html: string;
  plain: string;
  timestamp: number;
}

export default class AIStudioPastePlugin extends Plugin {
  private settings: PastePluginSettings = { ...DEFAULT_SETTINGS };
  private lastRawClipboard: RawClipboardSnapshot | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.initSettingPanel();

    // Capture raw clipboard HTML BEFORE SiYuan's internal DOMParser/Sanitize runs,
    // preserving <p> structure when <ms-katex> wraps <pre class="rendered">.
    window.addEventListener("paste", this.handleWindowPasteCapture, true);
    this.eventBus.on("paste", this.handleSiYuanPaste);

    this.addCommand({
      langKey: "pasteCleanCommand",
      hotkey: "⇧⌘V",
      editorCallback: async (protyle) => {
        await this.manualCleanPaste(protyle);
      },
    });
  }

  onunload(): void {
    window.removeEventListener("paste", this.handleWindowPasteCapture, true);
    this.eventBus.off("paste", this.handleSiYuanPaste);
  }

  private handleWindowPasteCapture = (event: ClipboardEvent): void => {
    try {
      const cb = event.clipboardData;
      if (!cb) return;
      const html = cb.getData("text/html") || "";
      const plain = cb.getData("text/plain") || "";
      this.lastRawClipboard = {
        html,
        plain,
        timestamp: Date.now(),
      };
    } catch {
      // Never interfere with native paste flow
    }
  };

  private consumeFreshRawHTML(fallbackHTML: string): string {
    const snap = this.lastRawClipboard;
    this.lastRawClipboard = null;
    if (snap && Date.now() - snap.timestamp <= RAW_CLIPBOARD_TTL_MS && snap.html) {
      return snap.html;
    }
    return fallbackHTML;
  }

  private handleSiYuanPaste = (event: CustomEvent<{
    protyle: unknown;
    resolve: (payload?: {
      textPlain?: string;
      textHTML?: string;
      siyuanHTML?: string;
      files?: unknown;
    }) => void;
    textHTML: string;
    textPlain: string;
    siyuanHTML?: string;
    files?: FileList | File[];
    localFiles?: unknown[];
  }>): void => {
    const detail = event.detail;
    if (!detail || typeof detail.resolve !== "function") {
      return;
    }

    // Do not touch local file / image drops or pure image clipboard items
    if (detail.localFiles && detail.localFiles.length > 0) {
      return;
    }
    if (detail.files && detail.files.length > 0 && !(detail.textPlain || "").trim()) {
      return;
    }

    const candidateHTML = this.consumeFreshRawHTML(detail.textHTML || "");
    if (
      !shouldTransformClipboard(
        candidateHTML,
        detail.textPlain || "",
        detail.siyuanHTML,
        this.settings,
        false
      )
    ) {
      return;
    }

    try {
      const lute = this.createFreshLute();
      const markdown = convertClipboardToMarkdown(candidateHTML, detail.textPlain || "", {
        settings: this.settings,
        lute,
      });

      if (!markdown || markdown.trim() === "") {
        return;
      }

      // Must call preventDefault() so SiYuan's synchronous emit check waits for resolve()
      event.preventDefault();
      detail.resolve({
        textPlain: markdown,
        textHTML: "",
        siyuanHTML: "",
      });

      if (this.settings.showToast) {
        showMessage(this.t("convertedToast", "✨ Fixed math & Markdown formatting"), 2200, "info");
      }
    } catch (err) {
      console.error("[siyuan-aistudio-paste] Failed to convert clipboard, falling back to default paste:", err);
    }
  };

  private t(key: string, fallback = ""): string {
    const raw = (this.i18n as Record<string, unknown> | undefined)?.[key];
    return typeof raw === "string" ? raw : fallback;
  }

  private createFreshLute(): LuteLike | null {
    const globalLute = (window as unknown as { Lute?: { New?: () => LuteLike } }).Lute;
    if (globalLute && typeof globalLute.New === "function") {
      return globalLute.New();
    }
    return null;
  }

  private async manualCleanPaste(protyle: unknown): Promise<void> {
    try {
      let html = "";
      let plain = "";
      if (navigator.clipboard && typeof navigator.clipboard.read === "function") {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            if (item.types.includes("text/html")) {
              const blob = await item.getType("text/html");
              html = await blob.text();
            }
            if (item.types.includes("text/plain")) {
              const blob = await item.getType("text/plain");
              plain = await blob.text();
            }
          }
        } catch {
          plain = await navigator.clipboard.readText();
        }
      } else if (navigator.clipboard) {
        plain = await navigator.clipboard.readText();
      }

      const markdown = convertClipboardToMarkdown(html, plain, {
        settings: this.settings,
        lute: this.createFreshLute(),
        force: true,
      });

      if (!markdown) return;

      const p = protyle as {
        lute?: { Md2BlockDOM?: (md: string) => string };
        wysiwyg?: { element?: HTMLElement };
      };
      // Trigger through synthetic ClipboardEvent so SiYuan's full transaction/mathRender pipeline runs
      const target = p?.wysiwyg?.element;
      if (target && typeof DataTransfer !== "undefined" && typeof ClipboardEvent !== "undefined") {
        const dt = new DataTransfer();
        dt.setData("text/plain", markdown);
        const syntheticPaste = new ClipboardEvent("paste", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        target.dispatchEvent(syntheticPaste);
      }
    } catch (err) {
      console.error("[siyuan-aistudio-paste] Manual clean paste failed:", err);
    }
  }

  private async loadSettings(): Promise<void> {
    try {
      const saved = await this.loadData(STORAGE_NAME);
      if (saved && typeof saved === "object") {
        this.settings = { ...DEFAULT_SETTINGS, ...saved };
      }
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
  }

  private async saveSettings(): Promise<void> {
    await this.saveData(STORAGE_NAME, this.settings);
  }

  private initSettingPanel(): void {
    this.setting = new Setting({
      confirmCallback: async () => {
        await this.saveSettings();
      },
    });

    const addToggle = (
      key: keyof PastePluginSettings,
      titleKey: string,
      descKey: string
    ) => {
      this.setting.addItem({
        title: this.t(titleKey, titleKey),
        description: this.t(descKey, ""),
        createActionElement: () => {
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.className = "b3-switch fn__flex-center";
          checkbox.checked = Boolean(this.settings[key]);
          checkbox.addEventListener("change", () => {
            this.settings[key] = checkbox.checked;
            void this.saveSettings();
          });
          return checkbox;
        },
      });
    };

    addToggle("enabled", "settingEnabledTitle", "settingEnabledDesc");
    addToggle("alsoFixGeneralKatex", "settingGeneralKatexTitle", "settingGeneralKatexDesc");
    addToggle("fixCjkBoldQuotes", "settingFixCjkBoldTitle", "settingFixCjkBoldDesc");
    addToggle("cleanGoogleRedirect", "settingCleanRedirectTitle", "settingCleanRedirectDesc");
    addToggle("showToast", "settingShowToastTitle", "settingShowToastDesc");
  }
}
