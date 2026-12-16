import * as React from "react";
import * as pkg from "./package";
import * as sui from "./sui";
import * as core from "./core";

import ISettingsProps = pxt.editor.ISettingsProps;
import SimState = pxt.editor.SimState;
import NormalizedCustomLanguage = pxt.customLanguages.NormalizedCustomLanguage;

export interface ICustomEditorSelectorProps extends ISettingsProps {
    python?: boolean;
    sandbox?: boolean;
    headless?: boolean;
    languageRestriction?: pxt.editor.LanguageRestriction | string;
}

const lastGeneratedCodeByLang: pxt.Map<string> = {};
let isTransitioning = false;

export function getCustomLanguageForFile(file: pkg.File | undefined): NormalizedCustomLanguage | undefined {
    if (!file || typeof file.name !== "string") return undefined;
    return pxt.customLanguages.getCustomLanguageForFileName(file.name);
}

export function getActiveCustomLanguage(projectView: any): NormalizedCustomLanguage | undefined {
    if (!projectView || projectView.state?.embedSimView) return undefined;
    if (projectView.editor !== projectView.textEditor) return undefined;
    return getCustomLanguageForFile(projectView.editorFile);
}

export function isAnyCustomLanguageFileActive(projectView: any): boolean {
    return !!getActiveCustomLanguage(projectView);
}

export function isCustomLanguageActive(projectView: any, langId: string): boolean {
    const active = getActiveCustomLanguage(projectView);
    return !!(active && langId && active.id === langId.trim().toLowerCase());
}

function syncMonacoCustomModel(file: pkg.File, monacoLang: string, content?: string): void {
    const monacoObj = typeof window !== "undefined" ? (window as any).monaco : undefined;
    if (!monacoObj?.editor || !file || typeof file.getName !== "function") return;

    const text = typeof content === "string" ? content : (typeof file.content === "string" ? file.content : "");
    const uri = monacoObj.Uri.parse("pkg:" + file.getName());
    let model = monacoObj.editor.getModel(uri);
    if (!model) {
        model = monacoObj.editor.createModel(text, monacoLang, uri);
    } else {
        if (typeof monacoObj.editor.setModelLanguage === "function" && model.getLanguageId?.() !== monacoLang) {
            monacoObj.editor.setModelLanguage(model, monacoLang);
        }
        if (model.getValue() !== text) {
            model.setValue(text);
        }
    }
}

function patchEditorPackageVirtualFiles(mainPkg: pkg.EditorPackage): void {
    if (!mainPkg || (mainPkg as any).__pxtCustomLangGetAllFilesPatched || typeof mainPkg.getAllFiles !== "function") {
        return;
    }
    (mainPkg as any).__pxtCustomLangGetAllFilesPatched = true;
    const origGetAllFiles = mainPkg.getAllFiles.bind(mainPkg);
    mainPkg.getAllFiles = function () {
        const res = origGetAllFiles();
        if (res) {
            const langs = pxt.customLanguages.getCustomLanguages();
            for (let i = 0; i < langs.length; i++) {
                const fn = langs[i].mainFileName;
                if (Object.prototype.hasOwnProperty.call(res, fn)) {
                    delete res[fn];
                }
            }
        }
        return res;
    };
}

async function ensureSingleMainLanguageFileAsync(
    lang: NormalizedCustomLanguage,
    tsCode?: string,
    projectName?: string
): Promise<pkg.File | undefined> {
    const mainPkg = pkg.mainEditorPkg();
    if (!mainPkg?.files) return undefined;

    patchEditorPackageVirtualFiles(mainPkg);

    let code: string;
    if (tsCode !== undefined) {
        code = await pxt.customLanguages.translateTsToLanguageAsync(lang.id, tsCode, projectName);
    } else if (lastGeneratedCodeByLang[lang.id] !== undefined) {
        code = lastGeneratedCodeByLang[lang.id];
    } else {
        const initialTs = typeof mainPkg.files[pxt.MAIN_TS]?.content === "string"
            ? mainPkg.files[pxt.MAIN_TS].content
            : "";
        code = await pxt.customLanguages.translateTsToLanguageAsync(lang.id, initialTs, projectName);
    }

    lastGeneratedCodeByLang[lang.id] = code;

    let file = mainPkg.files[lang.mainFileName];
    if (!file) {
        file = mainPkg.setFile(lang.mainFileName, code, true);
    } else {
        file.content = code;
    }

    file.virtual = true;
    file.isReadonly = () => pxt.customLanguages.isLanguageReadOnly(lang.id);
    syncMonacoCustomModel(file, lang.monacoLanguage, code);
    return file;
}

async function ensureAllMainLanguageFilesAsync(projectView: any, tsCode?: string): Promise<void> {
    const langs = pxt.customLanguages.getCustomLanguages();
    if (!langs.length) return;
    const projectName = projectView?.state?.header?.name;
    for (let i = 0; i < langs.length; i++) {
        await ensureSingleMainLanguageFileAsync(langs[i], tsCode, projectName);
    }
}

async function getCurrentTsCodeAsync(projectView: any): Promise<string> {
    const mainPkg = pkg.mainEditorPkg();

    const activeCustom = getActiveCustomLanguage(projectView);
    if (activeCustom && !pxt.customLanguages.isLanguageReadOnly(activeCustom.id)) {
        const liveBuf = projectView?.textEditor?.editor?.getValue?.();
        if (typeof liveBuf === "string") {
            return pxt.customLanguages.translateLanguageToTsAsync(
                activeCustom.id,
                liveBuf,
                projectView?.state?.header?.name
            );
        }
    }

    if (projectView?.isBlocksActive?.()) {
        if (typeof projectView.saveBlocksToTypeScriptAsync === "function") {
            try {
                const compiled = await projectView.saveBlocksToTypeScriptAsync();
                if (typeof compiled === "string") return compiled;
            } catch { }
        }
    }

    if (projectView?.isJavaScriptActive?.() && projectView.textEditor?.editor) {
        const val = projectView.textEditor.editor.getValue?.();
        if (typeof val === "string") return val;
    }

    const tsContent = mainPkg?.files?.[pxt.MAIN_TS]?.content;
    return typeof tsContent === "string" ? tsContent : "";
}

async function restoreTextFileFromCustomLangAsync(projectView: any, preferPython: boolean): Promise<pkg.File | undefined> {
    const mainPkg = pkg.mainEditorPkg();
    if (!mainPkg?.files || !projectView?.textEditor) return undefined;

    const targetName = (preferPython && mainPkg.files[pxt.MAIN_PY]) ? pxt.MAIN_PY : pxt.MAIN_TS;
    const targetFile = mainPkg.files[targetName] || mainPkg.files[pxt.MAIN_TS];
    if (!targetFile) return undefined;

    if (typeof projectView.textEditor.loadFileAsync === "function") {
        await projectView.textEditor.loadFileAsync(targetFile);
    }
    projectView.editorFile = targetFile;
    if (projectView.state) {
        projectView.state.currFile = targetFile;
    }
    return targetFile;
}

/**
 * When leaving an editable custom language (where `<lang>2ts` is provided), converts modified code
 * back to `main.ts`. Returns `false` if conversion failed and the transition should be aborted.
 */
async function flushEditableCustomLanguageToTsAsync(projectView: any): Promise<boolean> {
    const activeLang = getActiveCustomLanguage(projectView);
    if (!activeLang || pxt.customLanguages.isLanguageReadOnly(activeLang.id)) {
        return true;
    }

    const mainPkg = pkg.mainEditorPkg();
    const editorVal = projectView?.textEditor?.editor?.getValue?.();
    if (typeof editorVal !== "string" || editorVal === lastGeneratedCodeByLang[activeLang.id]) {
        return true;
    }

    try {
        const tsCode = await pxt.customLanguages.translateLanguageToTsAsync(
            activeLang.id,
            editorVal,
            projectView?.state?.header?.name
        );
        lastGeneratedCodeByLang[activeLang.id] = editorVal;
        if (mainPkg?.files?.[activeLang.mainFileName]) {
            mainPkg.files[activeLang.mainFileName].content = editorVal;
        }
        if (mainPkg) {
            await mainPkg.setContentAsync(pxt.MAIN_TS, tsCode);
        }
        projectView.shouldTryDecompile = true;
        return true;
    } catch (e) {
        pxt.reportException(e);
        await core.confirmAsync({
            header: lf("Oops, there is a problem converting your code."),
            body: lf("We are unable to convert your code back from {0}.", pxt.Util.rlf(activeLang.label)),
            agreeLbl: lf("Done"),
            agreeClass: "cancel",
            agreeIcon: "cancel",
            hasCloseIcon: true,
        });
        return false;
    }
}

export async function openCustomLanguageFileAsync(
    projectView: any,
    langId: string,
    targetFile?: pkg.File,
    line?: number
): Promise<void> {
    if (!projectView || projectView.updatingEditorFile || isTransitioning) return;
    const lang = pxt.customLanguages.getCustomLanguage(langId);
    if (!lang) return;

    const mainPkg = pkg.mainEditorPkg();
    const isMainTarget = !targetFile || (targetFile.name === lang.mainFileName && targetFile.epkg === mainPkg);

    if (isCustomLanguageActive(projectView, lang.id)) {
        if (isMainTarget && projectView.editorFile?.name === lang.mainFileName && projectView.editorFile?.epkg === mainPkg) {
            if (line !== undefined) projectView.setFile(projectView.editorFile, line);
            return;
        }
        if (!isMainTarget && projectView.editorFile === targetFile) {
            if (line !== undefined) projectView.setFile(targetFile, line);
            return;
        }
    }

    isTransitioning = true;
    try {
        if (isAnyCustomLanguageFileActive(projectView)) {
            const ok = await flushEditableCustomLanguageToTsAsync(projectView);
            if (!ok) return;
            const tsCode = typeof mainPkg?.files?.[pxt.MAIN_TS]?.content === "string"
                ? mainPkg.files[pxt.MAIN_TS].content
                : "";
            await ensureAllMainLanguageFilesAsync(projectView, tsCode);
        } else {
            if (typeof projectView.saveFileAsync === "function") {
                await projectView.saveFileAsync();
            }
            const tsCode = await getCurrentTsCodeAsync(projectView);
            if (mainPkg && tsCode !== undefined && mainPkg.files?.[pxt.MAIN_TS]?.content !== tsCode) {
                await mainPkg.setContentAsync(pxt.MAIN_TS, tsCode);
            }
            await ensureAllMainLanguageFilesAsync(projectView, tsCode);
        }

        if (typeof projectView.textEditor?.loadMonacoAsync === "function") {
            await projectView.textEditor.loadMonacoAsync();
        }

        const fileToOpen = isMainTarget ? mainPkg?.files?.[lang.mainFileName] : targetFile;
        if (!fileToOpen) return;

        fileToOpen.isReadonly = () => pxt.customLanguages.isLanguageReadOnly(lang.id);
        syncMonacoCustomModel(fileToOpen, lang.monacoLanguage, fileToOpen.content);

        pxt.shell.setEditorLanguagePref(lang.id);
        projectView.setFile(fileToOpen, line);
    } finally {
        isTransitioning = false;
    }
}

async function switchFromCustomToBlocksAsync(
    projectView: any,
    origSyncFn?: () => void,
    origAsyncFn?: () => Promise<void>
): Promise<void> {
    if (!projectView || projectView.updatingEditorFile || isTransitioning) return;

    isTransitioning = true;
    try {
        const ok = await flushEditableCustomLanguageToTsAsync(projectView);
        if (!ok) return;

        const header = projectView.state?.header;
        const needsDecompile = (header && header.editor !== pxt.BLOCKS_PROJECT_NAME) || !!projectView.shouldTryDecompile;
        if (needsDecompile) {
            await restoreTextFileFromCustomLangAsync(projectView, header?.editor === pxt.PYTHON_PROJECT_NAME && !projectView.shouldTryDecompile);
        }

        if (origAsyncFn) {
            await origAsyncFn();
        } else if (origSyncFn) {
            origSyncFn();
        }
        projectView.forceUpdate?.();
    } finally {
        isTransitioning = false;
    }
}

async function switchFromCustomToJavaScriptAsync(
    projectView: any,
    giveFocusOnLoading: boolean,
    origOpenJs?: (giveFocus?: boolean) => void
): Promise<void> {
    if (!projectView || projectView.updatingEditorFile || isTransitioning) return;

    isTransitioning = true;
    try {
        const ok = await flushEditableCustomLanguageToTsAsync(projectView);
        if (!ok) return;

        const header = projectView.state?.header;
        if (header?.editor === pxt.PYTHON_PROJECT_NAME && !projectView.shouldTryDecompile) {
            await restoreTextFileFromCustomLangAsync(projectView, true);
        } else if (projectView.shouldTryDecompile) {
            await restoreTextFileFromCustomLangAsync(projectView, false);
        }
        await ensureAllMainLanguageFilesAsync(projectView);
        origOpenJs?.(giveFocusOnLoading);
        projectView.forceUpdate?.();
    } finally {
        isTransitioning = false;
    }
}

async function switchFromCustomToPythonAsync(
    projectView: any,
    giveFocusOnLoading: boolean,
    origOpenPy?: (giveFocus?: boolean) => void
): Promise<void> {
    if (!projectView || projectView.updatingEditorFile || isTransitioning) return;

    isTransitioning = true;
    try {
        const ok = await flushEditableCustomLanguageToTsAsync(projectView);
        if (!ok) return;

        const mainPkg = pkg.mainEditorPkg();
        const header = projectView.state?.header;

        if (header?.editor === pxt.PYTHON_PROJECT_NAME && mainPkg?.files?.[pxt.MAIN_PY] && !projectView.shouldTryDecompile) {
            pxt.shell.setEditorLanguagePref("py");
            projectView.setFile(mainPkg.files[pxt.MAIN_PY]);
        } else {
            await restoreTextFileFromCustomLangAsync(projectView, false);
            if (typeof projectView.openPythonAsync === "function") {
                await projectView.openPythonAsync();
            } else {
                origOpenPy?.(giveFocusOnLoading);
            }
        }
        await ensureAllMainLanguageFilesAsync(projectView);
        projectView.forceUpdate?.();
    } finally {
        isTransitioning = false;
    }
}

function checkConfiguredLanguageRestriction(projectView: any): void {
    const rawRestriction = (
        pkg.mainPkg?.config?.languageRestriction
        || (pxt.appTarget?.appTheme as any)?.defaultLanguageRestriction
        || ""
    ).toString().toLowerCase();
    if (!rawRestriction) return;

    const langs = pxt.customLanguages.getCustomLanguages();
    for (let i = 0; i < langs.length; i++) {
        if (rawRestriction.indexOf(`${langs[i].id}-only`) >= 0) {
            const targetId = langs[i].id;
            setTimeout(() => { openCustomLanguageFileAsync(projectView, targetId); }, 0);
            break;
        }
    }
}

/**
 * Loads `languages.js` when custom languages are configured in `pxtarget.json`
 * and binds custom language virtual files and transitions onto `ProjectView`.
 */
export async function initCustomLanguagesAsync(projectView: any): Promise<void> {
    if (!projectView || !pxt.customLanguages.hasCustomLanguages()) {
        return;
    }

    pxt.customLanguages.bindProjectViewGetter(() => projectView);

    try {
        await pxt.BrowserUtils.loadScriptAsync("languages.js");
    } catch (e) {
        pxt.debug("customLanguages: optional languages.js bundle not loaded (" + e + ")");
    }

    projectView.isCustomLanguageActive = (id?: string) =>
        id ? isCustomLanguageActive(projectView, id) : isAnyCustomLanguageFileActive(projectView);
    projectView.getActiveCustomLanguageId = () => getActiveCustomLanguage(projectView)?.id;
    projectView.openCustomLanguage = (id: string, file?: pkg.File, line?: number) =>
        openCustomLanguageFileAsync(projectView, id, file, line);
    projectView.getCustomLanguageCodeAsync = async (id: string) => {
        const lang = pxt.customLanguages.getCustomLanguage(id);
        if (!lang) return "";
        if (isCustomLanguageActive(projectView, lang.id)) {
            const liveVal = projectView.textEditor?.editor?.getValue?.();
            if (typeof liveVal === "string" && liveVal.length > 0) return liveVal;
            if (lastGeneratedCodeByLang[lang.id]) return lastGeneratedCodeByLang[lang.id];
        }
        if (typeof projectView.saveFileAsync === "function" && !isAnyCustomLanguageFileActive(projectView)) {
            await projectView.saveFileAsync();
        }
        const tsCode = await getCurrentTsCodeAsync(projectView);
        const translated = await pxt.customLanguages.translateTsToLanguageAsync(
            lang.id,
            tsCode,
            projectView?.state?.header?.name
        );
        await ensureSingleMainLanguageFileAsync(lang, tsCode, projectView?.state?.header?.name);
        return translated;
    };

    if (projectView.textEditor && !(projectView.textEditor as any).__pxtCustomLangIncompleteGuard) {
        (projectView.textEditor as any).__pxtCustomLangIncompleteGuard = true;
        const origIsIncomplete = projectView.textEditor.isIncomplete;
        projectView.textEditor.isIncomplete = function (this: any) {
            if (!this.currFile) return false;
            try {
                return origIsIncomplete ? origIsIncomplete.apply(this, arguments) : false;
            } catch {
                return false;
            }
        };
    }

    if (!(projectView as any).__pxtCustomLanguagesInstalled) {
        (projectView as any).__pxtCustomLanguagesInstalled = true;

        const origLoadHeaderAsync = projectView.loadHeaderAsync?.bind(projectView);
        const origSetFile = projectView.setFile?.bind(projectView);
        const origSetSideFile = projectView.setSideFile?.bind(projectView);
        const origOpenBlocks = projectView.openBlocks?.bind(projectView);
        const origOpenBlocksAsync = projectView.openBlocksAsync?.bind(projectView);
        const origOpenJavaScript = projectView.openJavaScript?.bind(projectView);
        const origOpenPython = projectView.openPython?.bind(projectView);

        if (origSetFile) {
            projectView.setFile = function (fn: pkg.File, line?: number) {
                if (fn && !getCustomLanguageForFile(fn)) {
                    const mainPkg = pkg.mainEditorPkg();
                    const tsSrc = mainPkg?.files?.[pxt.MAIN_TS]?.content;
                    ensureAllMainLanguageFilesAsync(projectView, typeof tsSrc === "string" ? tsSrc : undefined);
                }
                return origSetFile(fn, line);
            };
        }

        if (origLoadHeaderAsync) {
            projectView.loadHeaderAsync = async function (h: any, editorState?: any) {
                const res = await origLoadHeaderAsync(h, editorState);
                for (const k of Object.keys(lastGeneratedCodeByLang)) {
                    delete lastGeneratedCodeByLang[k];
                }
                await ensureAllMainLanguageFilesAsync(projectView);
                projectView.forceUpdate?.();
                checkConfiguredLanguageRestriction(projectView);
                return res;
            };
        }

        if (origSetSideFile) {
            projectView.setSideFile = function (fn: pkg.File, line?: number) {
                const customLang = getCustomLanguageForFile(fn);
                if (customLang) {
                    pxt.tickEvent(`sidebar.show.${customLang.id}`);
                    openCustomLanguageFileAsync(projectView, customLang.id, fn, line);
                    return;
                }
                return origSetSideFile(fn, line);
            };
        }

        if (origOpenBlocks) {
            projectView.openBlocks = function () {
                if (isAnyCustomLanguageFileActive(projectView)) {
                    switchFromCustomToBlocksAsync(projectView, origOpenBlocks);
                    return;
                }
                return origOpenBlocks();
            };
        }

        if (origOpenBlocksAsync) {
            projectView.openBlocksAsync = async function () {
                if (isAnyCustomLanguageFileActive(projectView)) {
                    await switchFromCustomToBlocksAsync(projectView, origOpenBlocks, origOpenBlocksAsync);
                    return;
                }
                return origOpenBlocksAsync();
            };
        }

        if (origOpenJavaScript) {
            projectView.openJavaScript = function (giveFocusOnLoading = true) {
                if (isAnyCustomLanguageFileActive(projectView)) {
                    switchFromCustomToJavaScriptAsync(projectView, giveFocusOnLoading, origOpenJavaScript);
                    return;
                }
                const res = origOpenJavaScript(giveFocusOnLoading);
                ensureAllMainLanguageFilesAsync(projectView);
                return res;
            };
        }

        if (origOpenPython) {
            projectView.openPython = function (giveFocusOnLoading = true) {
                if (isAnyCustomLanguageFileActive(projectView)) {
                    switchFromCustomToPythonAsync(projectView, giveFocusOnLoading, origOpenPython);
                    return;
                }
                const res = origOpenPython(giveFocusOnLoading);
                ensureAllMainLanguageFilesAsync(projectView);
                return res;
            };
        }
    }

    await ensureAllMainLanguageFilesAsync(projectView);
    projectView.forceUpdate?.();
    checkConfiguredLanguageRestriction(projectView);
}

interface LanguageSelectorItem {
    id: string;
    className: string;
    icon: string;
    label: string;
    shortLabel: string;
    title: string;
    isActive: boolean;
    onClick: () => void;
}

/**
 * Renders `#editortoggle` and `#editordropdown` when `pxt.appTarget.languages` is configured,
 * integrating custom languages cleanly alongside Blocks, JavaScript, and Python.
 */
export function renderCustomLanguagesEditorSelector(props: ICustomEditorSelectorProps): JSX.Element {
    const { python, sandbox, headless, parent } = props;
    const mainPkg = pkg.mainEditorPkg();

    const rawRestriction = (
        props.languageRestriction
        || pkg.mainPkg?.config?.languageRestriction
        || (pxt.appTarget?.appTheme as any)?.defaultLanguageRestriction
        || ""
    ).toString().toLowerCase();

    const hasToken = (token: string) => !!token && rawRestriction.indexOf(token) >= 0;

    const tsOnly = hasToken(pxt.editor.LanguageRestriction.JavaScriptOnly);
    const pyOnly = hasToken(pxt.editor.LanguageRestriction.PythonOnly);
    const blocksOnly = hasToken(pxt.editor.LanguageRestriction.BlocksOnly);
    const noJavaScript = hasToken(pxt.editor.LanguageRestriction.NoJavaScript);
    const noPython = hasToken(pxt.editor.LanguageRestriction.NoPython);
    const noBlocks = hasToken(pxt.editor.LanguageRestriction.NoBlocks);

    const allCustom = pxt.customLanguages.getCustomLanguages();
    const customOnlyLang = allCustom.find(l => hasToken(`${l.id}-only`));
    const isSingleLanguage = !!(tsOnly || pyOnly || blocksOnly || customOnlyLang);

    const hasMainBlocks = !mainPkg?.files || !!mainPkg.files[pxt.MAIN_BLOCKS];
    const pythonEnabled = !!(python ?? pxt.appTarget?.appTheme?.python);

    const showSandbox = !!(sandbox && !headless);
    const showBlocks = !noBlocks && (!isSingleLanguage || blocksOnly) && hasMainBlocks;
    const showJavaScript = !noJavaScript && (!isSingleLanguage || tsOnly);
    const showPython = pythonEnabled && !noPython && (!isSingleLanguage || pyOnly);
    const showAssets = !!(pxt.appTarget?.appTheme?.assetEditor && !sandbox);

    const isSim = !!parent?.isEmbedSimActive?.();
    const activeCustom = !isSim ? getActiveCustomLanguage(parent) : undefined;
    const isBlocks = !isSim && !activeCustom && !!parent?.isBlocksActive?.();
    const isJs = !isSim && !activeCustom && !!parent?.isJavaScriptActive?.();
    const isPy = !isSim && !activeCustom && !!parent?.isPythonActive?.();
    const isAssets = !isSim && !activeCustom && !!parent?.isAssetsActive?.();

    const visibleCustom = allCustom.filter(l => {
        if (hasToken(`no-${l.id}`)) return false;
        if (isSingleLanguage) return customOnlyLang?.id === l.id;
        return true;
    });

    const dropdownItems: LanguageSelectorItem[] = [];
    const tabItems: LanguageSelectorItem[] = [];

    if (showJavaScript) {
        dropdownItems.push({
            id: "js",
            className: "javascript-menuitem",
            icon: "xicon js",
            label: "JavaScript",
            shortLabel: "JavaScript",
            title: lf("Convert code to JavaScript"),
            isActive: isJs,
            onClick: () => {
                pxt.tickEvent("menu.javascript", undefined, { interactiveConsent: true });
                parent.openJavaScript();
            }
        });
    }

    if (showPython) {
        dropdownItems.push({
            id: "py",
            className: "python-menuitem",
            icon: "xicon python",
            label: "Python",
            shortLabel: "Python",
            title: lf("Convert code to Python"),
            isActive: isPy,
            onClick: () => {
                pxt.tickEvent("menu.python", undefined, { interactiveConsent: true });
                parent.openPython();
            }
        });
    }

    for (let i = 0; i < visibleCustom.length; i++) {
        const cl = visibleCustom[i];
        const localizedLabel = pxt.Util.rlf(cl.label);
        const localizedShort = pxt.Util.rlf(cl.shortLabel);
        const item: LanguageSelectorItem = {
            id: cl.id,
            className: `${cl.id}-menuitem custom-lang-menuitem`,
            icon: cl.icon,
            label: localizedLabel,
            shortLabel: localizedShort,
            title: lf("Convert code to {0}", localizedLabel),
            isActive: activeCustom?.id === cl.id,
            onClick: () => {
                pxt.tickEvent(`menu.${cl.id}`, undefined, { interactiveConsent: true });
                openCustomLanguageFileAsync(parent, cl.id);
            }
        };
        if (cl.displayMode === "tab") {
            tabItems.push(item);
        } else {
            dropdownItems.push(item);
        }
    }

    const renderItem = (item: LanguageSelectorItem, role?: string, useFullLabel?: boolean) => (
        <sui.Item
            key={`${role || "btn"}-${item.id}`}
            className={`base-menuitem ${item.className} ${item.isActive ? "selected" : ""}`}
            role={role || "button"}
            textClass="landscape only"
            text={useFullLabel ? item.label : item.shortLabel}
            icon={item.icon}
            active={item.isActive}
            onClick={item.onClick}
            title={item.title}
            ariaLabel={item.title}
        />
    );

    const showDropdown = dropdownItems.length >= 2 && (showBlocks || tabItems.length > 0 || dropdownItems.length > 2);
    const savedPref = (pxt.shell.getEditorLanguagePref() || "").toLowerCase();
    const activeDropdownItem = dropdownItems.find(it => it.isActive);
    const preferredDropdownItem = activeDropdownItem
        || dropdownItems.find(it => it.id === savedPref)
        || dropdownItems[0];
    const dropdownActive = !!(showDropdown && activeDropdownItem);

    let primaryTextItem: JSX.Element = undefined;
    let secondaryTextItem: JSX.Element = undefined;

    if (showDropdown && preferredDropdownItem) {
        primaryTextItem = renderItem(preferredDropdownItem);
    } else if (dropdownItems.length === 2) {
        primaryTextItem = renderItem(dropdownItems[0]);
        secondaryTextItem = renderItem(dropdownItems[1]);
    } else if (dropdownItems.length === 1) {
        primaryTextItem = renderItem(dropdownItems[0]);
    }

    const isRunning = parent?.state?.simState == SimState.Running;
    const runTooltip = isRunning ? lf("Stop the simulator") : lf("Start the simulator");
    const totalPrimaryCount = (showSandbox ? 1 : 0)
        + (showBlocks ? 1 : 0)
        + tabItems.length
        + (primaryTextItem ? 1 : 0)
        + (secondaryTextItem ? 1 : 0)
        + (showAssets ? 1 : 0);

    return (
        <div
            id="editortoggle"
            className={`ui grid padded ${(isSingleLanguage || totalPrimaryCount <= 1) ? "one-language" : ""}`}
            role="group"
            aria-label={lf("Editor toggle")}
        >
            {showSandbox && (
                <sui.Item
                    key="sandbox"
                    className={`base-menuitem sim-menuitem ${isSim ? "selected" : ""}`}
                    role="button"
                    textClass="landscape only"
                    text={lf("Simulator")}
                    icon={isSim && isRunning ? "stop" : "play"}
                    active={isSim}
                    onClick={() => {
                        pxt.tickEvent("menu.simView", undefined, { interactiveConsent: true });
                        parent.openSimView();
                    }}
                    title={!isSim ? lf("Show Simulator") : runTooltip}
                    ariaLabel={!isSim ? lf("Show Simulator") : runTooltip}
                />
            )}
            {showBlocks && (
                <sui.Item
                    key="blocks"
                    className={`base-menuitem blocks-menuitem ${isBlocks ? "selected" : ""}`}
                    role="button"
                    textClass="landscape only"
                    text={lf("Blocks")}
                    icon="xicon blocks"
                    active={isBlocks}
                    onClick={() => {
                        pxt.tickEvent("menu.blocks", undefined, { interactiveConsent: true });
                        parent.openBlocks();
                    }}
                    title={lf("Convert code to Blocks")}
                    ariaLabel={lf("Convert code to Blocks")}
                />
            )}
            {tabItems.map(it => renderItem(it))}
            {primaryTextItem}
            {secondaryTextItem}
            {showDropdown && (
                <sui.DropdownMenu
                    id="editordropdown"
                    role="button"
                    icon="chevron down"
                    rightIcon
                    title={lf("Select code editor language")}
                    className={`item button attached right ${dropdownActive ? "active" : ""}`}
                >
                    {dropdownItems.map(it => renderItem(it, "menuitem", true))}
                </sui.DropdownMenu>
            )}
            {showAssets && (
                <sui.Item
                    key="assets"
                    className={`base-menuitem assets-menuitem ${isAssets ? "selected" : ""}`}
                    role="button"
                    textClass="landscape only"
                    text={lf("Assets")}
                    icon="picture"
                    active={isAssets}
                    onClick={() => {
                        pxt.tickEvent("menu.assets", undefined, { interactiveConsent: true });
                        parent.openAssets();
                    }}
                    title={lf("View project assets")}
                    ariaLabel={lf("View project assets")}
                />
            )}
            <div className={`ui item toggle ${dropdownActive ? "dropdown-attached" : ""}`}></div>
        </div>
    );
}
