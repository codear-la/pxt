/// <reference path="../localtypings/pxtarget.d.ts" />
/// <reference path="apptarget.ts" />

namespace pxt.customLanguages {

    export interface NormalizedCustomLanguage {
        id: string;
        label: string;
        shortLabel: string;
        extension: string;
        mainFileName: string;
        monacoLanguage: string;
        icon: string;
        ts2lang: string;
        lang2ts?: string;
        readOnly?: boolean;
        displayMode: "dropdown" | "tab";
        downloadExtension: string;
        downloadMimeType: string;
    }

    export interface TranslationContext {
        languageId: string;
        config: NormalizedCustomLanguage;
        projectName?: string;
    }

    export type TsToLangFn = (tsCode: string, ctx?: TranslationContext) => string | Promise<string>;
    export type LangToTsFn = (langCode: string, ctx?: TranslationContext) => string | Promise<string>;

    export interface CustomLanguageTranslator {
        tsToLang: TsToLangFn;
        langToTs?: LangToTsFn;
    }

    const translatorRegistry: pxt.Map<CustomLanguageTranslator> = {};
    let activeProjectViewGetter: (() => any) | undefined;

    function normalizeExtension(ext: string | undefined, fallbackId: string): string {
        const raw = (ext || fallbackId || "").trim().replace(/^\.+/, "");
        return raw || fallbackId;
    }

    /**
     * Normalizes a single custom language configuration entry from `pxtarget.json`.
     */
    export function normalizeLanguageConfig(id: string, cfg?: pxt.CustomLanguageConfig): NormalizedCustomLanguage {
        const cleanId = (id || "").trim().toLowerCase();
        const c = cfg || {};
        const ext = normalizeExtension(c.extension, cleanId);
        const label = c.label || cleanId.toUpperCase();
        const shortLabel = c.shortLabel || label;
        const ts2lang = (c.ts2lang || `ts2${cleanId}`).replace(/\.(ts|js)$/i, "");
        const lang2ts = c.lang2ts ? c.lang2ts.replace(/\.(ts|js)$/i, "") : undefined;
        return {
            id: cleanId,
            label,
            shortLabel,
            extension: ext,
            mainFileName: `main.${ext}`,
            monacoLanguage: c.monacoLanguage || ext,
            icon: c.icon || `xicon ${cleanId}`,
            ts2lang,
            lang2ts,
            readOnly: c.readOnly,
            displayMode: c.displayMode === "tab" ? "tab" : "dropdown",
            downloadExtension: normalizeExtension(c.downloadExtension, ext),
            downloadMimeType: c.downloadMimeType || "text/plain;charset=utf-8"
        };
    }

    /**
     * Returns `true` when `pxt.appTarget.languages` defines at least one custom language.
     */
    export function hasCustomLanguages(): boolean {
        const langs = pxt.appTarget?.languages;
        return !!(langs && typeof langs === "object" && Object.keys(langs).length > 0);
    }

    /**
     * Returns all normalized custom languages configured in `pxt.appTarget.languages`.
     */
    export function getCustomLanguages(): NormalizedCustomLanguage[] {
        const langs = pxt.appTarget?.languages;
        if (!langs || typeof langs !== "object") return [];
        const list: NormalizedCustomLanguage[] = [];
        for (const key of Object.keys(langs)) {
            if (!key) continue;
            list.push(normalizeLanguageConfig(key, langs[key]));
        }
        return list;
    }

    /**
     * Looks up a normalized custom language by its language ID (case-insensitive).
     */
    export function getCustomLanguage(id: string): NormalizedCustomLanguage | undefined {
        if (!id) return undefined;
        const lower = id.trim().toLowerCase();
        const all = getCustomLanguages();
        for (let i = 0; i < all.length; i++) {
            if (all[i].id === lower) return all[i];
        }
        return undefined;
    }

    /**
     * Looks up a normalized custom language by file extension (without or with leading dot).
     */
    export function getCustomLanguageByExtension(ext: string): NormalizedCustomLanguage | undefined {
        if (!ext) return undefined;
        const clean = ext.trim().replace(/^\.+/, "").toLowerCase();
        if (!clean || clean === "ts" || clean === "py" || clean === "blocks") return undefined;
        const all = getCustomLanguages();
        for (let i = 0; i < all.length; i++) {
            if (all[i].extension.toLowerCase() === clean) return all[i];
        }
        return undefined;
    }

    /**
     * Looks up a custom language matching a file name (such as `"main.cpp"` or `"helper.cpp"`).
     */
    export function getCustomLanguageForFileName(fileName: string): NormalizedCustomLanguage | undefined {
        if (!fileName || typeof fileName !== "string") return undefined;
        const dotIdx = fileName.lastIndexOf(".");
        if (dotIdx < 0) return undefined;
        return getCustomLanguageByExtension(fileName.slice(dotIdx + 1));
    }

    /**
     * Registers a forward (`tsToLang`) and optional reverse (`langToTs`) translator for a custom language ID.
     */
    export function registerLanguageTranslator(id: string, translator: CustomLanguageTranslator): void {
        if (!id || !translator || typeof translator.tsToLang !== "function") return;
        translatorRegistry[id.trim().toLowerCase()] = translator;
    }

    /**
     * Clears registered translators (intended for isolated unit tests).
     */
    export function clearLanguageTranslators(): void {
        for (const k of Object.keys(translatorRegistry)) {
            delete translatorRegistry[k];
        }
    }

    function lookupGlobalFunction(symbolName: string | undefined): ((code: string, ctx?: TranslationContext) => string | Promise<string>) | undefined {
        if (!symbolName) return undefined;
        const pxtLangs = (pxt as any).languages;
        if (pxtLangs && typeof pxtLangs[symbolName] === "function") {
            return pxtLangs[symbolName].bind(pxtLangs);
        }
        const g: any = typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : undefined);
        if (g && typeof g[symbolName] === "function") {
            return g[symbolName].bind(g);
        }
        return undefined;
    }

    /**
     * Resolves the registered or global convention-based translator (`ts2<lang>` / `<lang>2ts`) for `id`.
     */
    export function resolveLanguageTranslator(id: string): CustomLanguageTranslator | undefined {
        if (!id) return undefined;
        const lower = id.trim().toLowerCase();
        const cfg = getCustomLanguage(lower);
        const explicit = translatorRegistry[lower];

        const tsToLang = explicit?.tsToLang
            || lookupGlobalFunction(cfg?.ts2lang)
            || lookupGlobalFunction(`ts2${lower}`);

        if (!tsToLang) return undefined;

        const langToTs = explicit?.langToTs
            || lookupGlobalFunction(cfg?.lang2ts)
            || lookupGlobalFunction(`${lower}2ts`);

        return { tsToLang, langToTs };
    }

    /**
     * Returns `true` if a reverse translator (`<lang>2ts`) is available for `id`.
     */
    export function canTranslateToTs(id: string): boolean {
        const tr = resolveLanguageTranslator(id);
        return !!(tr && typeof tr.langToTs === "function");
    }

    /**
     * Determines whether `id` should open in read-only mode in Monaco.
     * Read-only by default unless `<lang>2ts` is available and `readOnly` is not explicitly `true`.
     */
    export function isLanguageReadOnly(id: string): boolean {
        const cfg = getCustomLanguage(id);
        if (cfg?.readOnly === true) return true;
        if (!canTranslateToTs(id)) return true;
        return cfg?.readOnly !== undefined ? !!cfg.readOnly : false;
    }

    /**
     * Translates TypeScript source code into the target custom language `id`.
     */
    export async function translateTsToLanguageAsync(id: string, tsCode: string, projectName?: string): Promise<string> {
        const cfg = getCustomLanguage(id);
        if (!cfg) return "";
        const tr = resolveLanguageTranslator(cfg.id);
        if (!tr) {
            return `// Missing translator '${cfg.ts2lang}' for language '${cfg.id}'\n`;
        }
        const ctx: TranslationContext = { languageId: cfg.id, config: cfg, projectName };
        try {
            const out = await Promise.resolve(tr.tsToLang(tsCode || "", ctx));
            return typeof out === "string" ? out : String(out ?? "");
        } catch (err) {
            const msg = err && (err as any).message ? (err as any).message : String(err);
            pxt.error(`Failed translating TypeScript to ${cfg.id}: ${msg}`);
            return `// Error translating TypeScript to ${cfg.label}:\n// ${msg}\n`;
        }
    }

    /**
     * Translates custom language source code back into TypeScript when `<lang>2ts` is provided.
     */
    export async function translateLanguageToTsAsync(id: string, langCode: string, projectName?: string): Promise<string> {
        const cfg = getCustomLanguage(id);
        if (!cfg) throw new Error(`Unknown custom language '${id}'`);
        const tr = resolveLanguageTranslator(cfg.id);
        if (!tr || typeof tr.langToTs !== "function") {
            throw new Error(`Reverse translator '${cfg.lang2ts || (cfg.id + "2ts")}' is not registered for '${cfg.id}'`);
        }
        const ctx: TranslationContext = { languageId: cfg.id, config: cfg, projectName };
        const out = await Promise.resolve(tr.langToTs(langCode || "", ctx));
        return typeof out === "string" ? out : String(out ?? "");
    }

    /**
     * Internal hook used by `webapp` to bind the active `ProjectView` instance for download helpers.
     */
    export function bindProjectViewGetter(getter: () => any): void {
        activeProjectViewGetter = getter;
    }

    /**
     * Generates and downloads the current project's code in the specified custom language `id`
     * (using `downloadExtension` and `downloadMimeType` from `pxtarget.json`).
     */
    export async function downloadCustomLanguageCodeAsync(id: string, fallbackName = "project"): Promise<void> {
        const cfg = getCustomLanguage(id);
        if (!cfg) return;

        const pv = activeProjectViewGetter ? activeProjectViewGetter() : undefined;
        let code = "";
        if (pv && typeof pv.getCustomLanguageCodeAsync === "function") {
            code = await pv.getCustomLanguageCodeAsync(cfg.id);
        } else {
            code = await translateTsToLanguageAsync(cfg.id, "");
        }

        const rawName: string = pv?.state?.header?.name || fallbackName;
        const cleanName = rawName.replace(/[^a-zA-Z0-9_-]/g, "_") || fallbackName;
        pxt.BrowserUtils.browserDownloadText(code, `${cleanName}.${cfg.downloadExtension}`, {
            contentType: cfg.downloadMimeType
        });
    }
}
