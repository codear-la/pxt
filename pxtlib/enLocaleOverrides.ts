/// <reference path="util.ts" />
/// <reference path="localeFallback.ts" />

namespace ts.pxtc.Util {

    let englishLocaleBootstrapped = false;
    const emptyEnglishDownloadCache: pxt.Map<boolean> = {};

    /**
     * Returns `true` when `code` refers to English (`"en"`, `"en-US"`, `"en-GB"`, etc.).
     */
    export function isEnglishLocaleCode(code: string): boolean {
        if (!code) return true;
        return extractBaseLanguage(code) === "en";
    }

    /**
     * Resets English override bootstrap tracking (useful for isolated tests).
     */
    export function resetEnglishLocaleOverridesState(): void {
        englishLocaleBootstrapped = false;
        for (const k of Object.keys(emptyEnglishDownloadCache)) {
            delete emptyEnglishDownloadCache[k];
        }
    }

    /**
     * Determines whether `updateLocalizationAsync` should proceed rather than short-circuiting.
     * On initial startup `userLanguage()` defaults to `"en"`, so we allow `"en"` through once
     * to load any target-provided `/locales/en/*.json` string overrides.
     */
    export function shouldBypassLocalizationUpdate(code: string, force?: boolean): boolean {
        if (isEnglishLocaleCode(code)) {
            if (force) {
                englishLocaleBootstrapped = true;
                return false;
            }
            if (!englishLocaleBootstrapped) {
                englishLocaleBootstrapped = true;
                return false;
            }
            return code === userLanguage();
        }

        return code === userLanguage() || (!isLocaleEnabled(code) && !force);
    }

    /**
     * Applies downloaded editor translations for `code`, ensuring switching back to English
     * resets stale non-English strings even when only partial or no English override files exist.
     */
    export function applyEditorLocalizationTranslations(code: string, translations: pxt.Map<string> | undefined): void {
        if (translations && Object.keys(translations).length > 0) {
            setUserLanguage(code);
            pxt.analytics?.addDefaultProperties({ lang: code });
            setLocalizedStrings(translations);
        } else if (isEnglishLocaleCode(code) && userLanguage() !== code) {
            setUserLanguage(code);
            pxt.analytics?.addDefaultProperties({ lang: code });
            setLocalizedStrings({});
        }
    }

    /**
     * Applies downloaded API translations for `code` and copies any `{id:group}` / `{id:subcategory}`
     * entries into editor localized strings. For English, also picks up API/group overrides placed
     * directly in `locales/en/strings.json`.
     */
    export function applyApiLocalizationTranslations(
        code: string,
        apiTranslations: pxt.Map<string> | undefined,
        editorTranslations?: pxt.Map<string>
    ): void {
        let mergedApi = apiTranslations ? pxt.Util.clone(apiTranslations) : undefined;

        if (isEnglishLocaleCode(code) && editorTranslations) {
            for (const key of Object.keys(editorTranslations)) {
                if (
                    key.indexOf("|") !== -1
                    || U.startsWith(key, "{id:category}")
                    || U.startsWith(key, "{id:group}")
                    || U.startsWith(key, "{id:subcategory}")
                ) {
                    if (!mergedApi) mergedApi = {};
                    if (!mergedApi[key]) {
                        mergedApi[key] = editorTranslations[key];
                    }
                }
            }
        }

        if (mergedApi && Object.keys(mergedApi).length > 0) {
            ts.pxtc.apiLocalizationStrings = mergedApi;
            copySubcategoryStrings(mergedApi);
        } else if (isEnglishLocaleCode(code)) {
            ts.pxtc.apiLocalizationStrings = {};
            if (editorTranslations) {
                copySubcategoryStrings(editorTranslations);
            }
        }
    }

    /**
     * Checks whether a previous static download attempt for an English locale file set returned empty,
     * avoiding redundant 404 requests.
     */
    export function isKnownEmptyEnglishDownload(cacheId: string): boolean {
        return !!emptyEnglishDownloadCache[cacheId];
    }

    /**
     * Marks a static English translation download cache key as empty when no override files exist.
     */
    export function markEmptyEnglishDownload(cacheId: string): void {
        emptyEnglishDownloadCache[cacheId] = true;
    }
}
