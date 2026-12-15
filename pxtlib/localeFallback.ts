/// <reference path="util.ts" />

namespace ts.pxtc.Util {

    const DEFAULT_BASE_LANGUAGES: pxt.Map<Language> = {
        "es": { englishName: "Spanish", localizedName: "Español" },
        "pt": { englishName: "Portuguese", localizedName: "Português" },
        "zh": { englishName: "Chinese", localizedName: "中文" },
        "sv": { englishName: "Swedish", localizedName: "Svenska" },
        "ga": { englishName: "Irish", localizedName: "Gaeilge" },
        "gu": { englishName: "Gujarati", localizedName: "ગુજરાતી" },
        "hy": { englishName: "Armenian", localizedName: "Հայերէն" },
        "ml": { englishName: "Malayalam", localizedName: "മലയാളം" },
        "nn": { englishName: "Norwegian Nynorsk", localizedName: "Norsk nynorsk" },
        "pa": { englishName: "Punjabi", localizedName: "ਪੰਜਾਬੀ" },
        "si": { englishName: "Sinhala", localizedName: "සිංහල" },
        "ur": { englishName: "Urdu", localizedName: "اردو" },
        "en-US": { englishName: "English (United States)", localizedName: "English (United States)" },
        "en-GB": { englishName: "English (United Kingdom)", localizedName: "English (United Kingdom)" },
        "es-AR": { englishName: "Spanish (Argentina)", localizedName: "Español (Argentina)" },
        "es-419": { englishName: "Spanish (Latin America)", localizedName: "Español (Latinoamérica)" },
    };

    let baseLanguagesInitialized = false;
    let registeringThemeLocales = false;

    function stripRegionLabel(name: string): string {
        return name ? name.replace(/\s*\([^)]+\)\s*$/, "").trim() : name;
    }

    /**
     * Populates standard ISO base language entries that only existed as regional variants
     * in `allLanguages` (such as `es`, `pt`, `zh`, `sv`).
     */
    export function ensureBaseLanguagesInitialized(): void {
        if (baseLanguagesInitialized || !allLanguages) return;
        baseLanguagesInitialized = true;

        for (const code of Object.keys(DEFAULT_BASE_LANGUAGES)) {
            if (!allLanguages[code]) {
                allLanguages[code] = DEFAULT_BASE_LANGUAGES[code];
            }
        }

        const existingKeys = Object.keys(allLanguages);
        for (const key of existingKeys) {
            const base = extractBaseLanguage(key);
            if (base && base !== key && !allLanguages[base]) {
                const entry = allLanguages[key];
                if (entry) {
                    allLanguages[base] = {
                        englishName: stripRegionLabel(entry.englishName) || base,
                        localizedName: stripRegionLabel(entry.localizedName) || base,
                    };
                }
            }
        }
    }

    /**
     * Extracts the lowercase primary BCP-47 language subtag (e.g. `"es"` from `"es-AR"`, `"zh"` from `"zh-Hans-CN"`).
     */
    export function extractBaseLanguage(code: string): string {
        if (!code || typeof code !== "string") return "";
        return code.trim().split(/[-_]/)[0].toLowerCase();
    }

    /**
     * Extracts the region/script suffix from a regional BCP-47 tag (e.g. `"AR"` from `"es-AR"`, `"Hans-CN"` from `"zh-Hans-CN"`).
     */
    export function extractLocaleVariantSuffix(code: string): string {
        if (!code || typeof code !== "string") return "";
        const parts = code.trim().split(/[-_]/).filter(Boolean);
        if (parts.length <= 1) return "";
        return parts.slice(1).map(p => p.length === 2 ? p.toUpperCase() : p).join("-");
    }

    /**
     * Returns the active two/three-letter base language code in PXT (defaults to `"en"`).
     */
    export function getActiveBaseLanguage(): string {
        return extractBaseLanguage(userLanguage() || "en") || "en";
    }

    function findCaseInsensitiveKey(map: pxt.Map<Language>, code: string): string | undefined {
        const target = code.replace(/_/g, "-").toLowerCase();
        for (const k of Object.keys(map)) {
            if (k.replace(/_/g, "-").toLowerCase() === target) {
                return k;
            }
        }
        return undefined;
    }

    function isCodeConfiguredInTheme(code: string): boolean {
        const available = pxt.appTarget?.appTheme?.availableLocales;
        if (!available || !available.length || !code) return false;
        const lower = code.replace(/_/g, "-").toLowerCase();
        const base = extractBaseLanguage(code);
        for (const loc of available) {
            if (!loc) continue;
            const locLower = loc.replace(/_/g, "-").toLowerCase();
            if (locLower === lower || (base && locLower === base) || (base && extractBaseLanguage(loc) === base)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Ensures all locales listed in `pxt.appTarget.appTheme.availableLocales` exist in `allLanguages`
     * so UI components like `LanguagePicker` and `setCookieLang` never fail.
     */
    export function ensureThemeLocalesRegistered(): void {
        ensureBaseLanguagesInitialized();
        if (registeringThemeLocales) return;
        const available = pxt.appTarget?.appTheme?.availableLocales;
        if (!available || !available.length) return;

        registeringThemeLocales = true;
        try {
            for (const locale of available) {
                if (locale && !allLanguages[locale]) {
                    resolveLanguageInfo(locale, true);
                }
            }
        } finally {
            registeringThemeLocales = false;
        }
    }

    /**
     * Resolves metadata for a locale code from `allLanguages`, synthesizing and registering
     * regional or theme-configured entries from their base language when needed.
     */
    export function resolveLanguageInfo(code: string, allowUnknownFallback = false): Language | undefined {
        if (!code || typeof code !== "string") return undefined;
        ensureBaseLanguagesInitialized();
        if (!registeringThemeLocales) {
            ensureThemeLocalesRegistered();
        }

        if (allLanguages[code]) {
            return allLanguages[code];
        }

        const [normalized] = normalizeLanguageCode(code);
        if (allLanguages[normalized]) {
            allLanguages[code] = allLanguages[normalized];
            return allLanguages[normalized];
        }

        const ciKey = findCaseInsensitiveKey(allLanguages, code);
        if (ciKey && allLanguages[ciKey]) {
            allLanguages[code] = allLanguages[ciKey];
            allLanguages[normalized] = allLanguages[ciKey];
            return allLanguages[ciKey];
        }

        const base = extractBaseLanguage(code);
        const baseEntry = base ? (allLanguages[base] || DEFAULT_BASE_LANGUAGES[base]) : undefined;
        if (baseEntry) {
            const suffix = extractLocaleVariantSuffix(code);
            const synthesized: Language = suffix
                ? {
                    englishName: `${baseEntry.englishName} (${suffix})`,
                    localizedName: `${baseEntry.localizedName} (${suffix})`,
                }
                : {
                    englishName: baseEntry.englishName,
                    localizedName: baseEntry.localizedName,
                };
            allLanguages[normalized] = synthesized;
            allLanguages[code] = synthesized;
            return synthesized;
        }

        if (allowUnknownFallback || isCodeConfiguredInTheme(code)) {
            const fallback: Language = {
                englishName: code,
                localizedName: code,
            };
            allLanguages[normalized] = fallback;
            allLanguages[code] = fallback;
            return fallback;
        }

        return undefined;
    }

    /**
     * Checks whether `code` is enabled by `appTheme.availableLocales`, supporting exact,
     * case-insensitive, base-language (`es-AR` -> `es`), and regional-sibling (`es` -> `es-ES`) fallbacks.
     */
    export function isLocaleEnabledWithFallback(code: string): boolean {
        if (!code || typeof code !== "string") return false;
        ensureThemeLocalesRegistered();

        const available = pxt.appTarget?.appTheme?.availableLocales;
        if (!available || !available.length) return false;

        const [normLang] = normalizeLanguageCode(code);
        const normLower = code.replace(/_/g, "-").toLowerCase();
        const baseLang = extractBaseLanguage(code);

        for (const loc of available) {
            if (!loc) continue;
            const locLower = loc.replace(/_/g, "-").toLowerCase();
            if (loc === code || loc === normLang || locLower === normLower) {
                resolveLanguageInfo(code, true);
                return true;
            }
            if (baseLang && (locLower === baseLang || extractBaseLanguage(loc) === baseLang)) {
                resolveLanguageInfo(code, true);
                return true;
            }
        }

        return false;
    }

    /**
     * Computes the ordered list of candidate locale codes to try when downloading translations.
     * Example: `"es-MX"` with `availableLocales: ["es", "en"]` -> `["es-MX", "es"]`.
     */
    export function getLocaleFallbackCandidates(code: string): string[] {
        const candidates: string[] = [];
        const addCandidate = (c: string | undefined) => {
            if (c && candidates.indexOf(c) === -1) {
                candidates.push(c);
            }
        };

        if (!code || typeof code !== "string") return candidates;

        const available = pxt.appTarget?.appTheme?.availableLocales || [];
        const codeLower = code.replace(/_/g, "-").toLowerCase();
        const [normCode] = normalizeLanguageCode(code);
        const baseLang = extractBaseLanguage(code);

        // 1. Preserve exact casing from availableLocales if present, plus normalized code
        for (const loc of available) {
            if (loc && loc.replace(/_/g, "-").toLowerCase() === codeLower) {
                addCandidate(loc);
            }
        }
        addCandidate(normCode);

        // 2. Fall back from regional/script code to base language (e.g. "es-AR" -> "es")
        if (baseLang && baseLang !== normCode.toLowerCase()) {
            for (const loc of available) {
                if (loc && loc.replace(/_/g, "-").toLowerCase() === baseLang) {
                    addCandidate(loc);
                }
            }
            addCandidate(baseLang);
        }

        // 3. If base language itself is not in availableLocales, fall back to a configured regional variant
        const hasExactBaseInTheme = available.some(loc => !!loc && loc.replace(/_/g, "-").toLowerCase() === baseLang);
        if (baseLang && !hasExactBaseInTheme) {
            for (const loc of available) {
                if (loc && extractBaseLanguage(loc) === baseLang) {
                    addCandidate(loc);
                    break;
                }
            }
        }

        return candidates;
    }

    export type SingleLocaleDownloadFn = (
        targetId: string,
        baseUrl: string,
        code: string,
        live: boolean,
        translationKind?: TranslationsKind
    ) => Promise<pxt.Map<string>>;

    /**
     * Downloads translations for `code`, falling back cleanly to base/theme locale candidates
     * when regional translation files do not exist or are empty.
     */
    export function downloadTranslationsWithFallbackAsync(
        targetId: string,
        baseUrl: string,
        code: string,
        live: boolean,
        translationKind: TranslationsKind | undefined,
        downloadSingleAsync: SingleLocaleDownloadFn
    ): Promise<pxt.Map<string>> {
        const kind = translationKind || TranslationsKind.Editor;
        const [normCode] = normalizeLanguageCode(code);
        const primaryCacheId = `${normCode}/${live}/${kind}`;
        if (translationsCache()[primaryCacheId]) {
            return Promise.resolve(translationsCache()[primaryCacheId]);
        }

        const candidates = getLocaleFallbackCandidates(code);
        let idx = 0;

        const tryNextAsync = (): Promise<pxt.Map<string>> => {
            if (idx >= candidates.length) {
                return Promise.resolve(undefined);
            }
            const candidate = candidates[idx++];
            return downloadSingleAsync(targetId, baseUrl, candidate, live, kind)
                .then(translations => {
                    if (translations && Object.keys(translations).length > 0) {
                        translationsCache()[primaryCacheId] = translations;
                        return translations;
                    }
                    return tryNextAsync();
                });
        };

        return tryNextAsync();
    }

    // Initialize base language definitions immediately once `util.ts` has evaluated.
    ensureBaseLanguagesInitialized();
}
