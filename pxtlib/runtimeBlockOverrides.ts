/// <reference path="../localtypings/pxtarget.d.ts" />
/// <reference path="apptarget.ts" />

namespace pxt.runtimeOverrides {

    export type CategoryOverrideConfig = pxt.RuntimeCategoryOverrideConfig & { [key: string]: any };
    export type BlockFeatureConfig = pxt.RuntimeBlockFeatureConfig & { [key: string]: any };
    export type CategoryGroupedOrder = pxt.RuntimeCategoryGroupedOrder;
    export type CategoryOrderEntry = pxt.RuntimeCategoryOrderEntry;

    export interface RuntimeToolboxConfig {
        hidden: string[];
        categories: pxt.Map<CategoryOverrideConfig>;
        blocks: pxt.Map<BlockFeatureConfig>;
        order: pxt.Map<CategoryOrderEntry>;
    }

    export type ButtonActionHandler = (editor: any, blockId: string, feature: BlockFeatureConfig) => void;
    export type DynamicBlockXmlResolver = (blockId: string, feature: BlockFeatureConfig, editor: any) => Element[] | undefined;
    export type BlockXmlTransformer = (elements: Element[], blockId: string, feature: BlockFeatureConfig, editor: any) => Element[] | void;
    export type EditorLifecycleHook = (editor: any) => void;

    export interface RuntimeEditorExtension {
        buttonActions?: pxt.Map<ButtonActionHandler>;
        resolveDynamicBlockXml?: DynamicBlockXmlResolver;
        transformBlockXml?: BlockXmlTransformer;
        onPrepareEditor?: EditorLifecycleHook;
    }

    export const BUILTIN_CATEGORY_IDS: string[] = [
        "loops",
        "logic",
        "variables",
        "Math",
        "functions",
        "arrays",
        "text",
        "addpackage"
    ];

    const CATEGORY_ALIASES: pxt.Map<string> = {
        "math": "Math",
        "maths": "Math",
        "lists": "arrays",
        "arrays": "arrays",
        "extensions": "addpackage",
        "addpackage": "addpackage"
    };

    const buttonActionRegistry: pxt.Map<ButtonActionHandler> = {};
    const dynamicResolvers: DynamicBlockXmlResolver[] = [];
    const xmlTransformers: BlockXmlTransformer[] = [];
    const editorHooks: EditorLifecycleHook[] = [];

    /**
     * Reads declarative toolbox overrides from `pxt.appTarget.runtime`.
     */
    export function getRuntimeToolboxConfig(): RuntimeToolboxConfig {
        const runtime = pxt.appTarget?.runtime;
        return {
            hidden: Array.isArray(runtime?.hidden) ? runtime.hidden : [],
            categories: (runtime?.categories && typeof runtime.categories === "object") ? runtime.categories : {},
            blocks: (runtime?.blocks && typeof runtime.blocks === "object") ? runtime.blocks : {},
            order: (runtime?.order && typeof runtime.order === "object") ? runtime.order : {}
        };
    }

    /**
     * Returns `true` if `pxtarget.json` configures any declarative `runtime` toolbox overrides
     * or if a target extension has registered runtime toolbox hooks.
     */
    export function hasRuntimeToolboxOverrides(): boolean {
        const cfg = getRuntimeToolboxConfig();
        return cfg.hidden.length > 0
            || Object.keys(cfg.categories).length > 0
            || Object.keys(cfg.blocks).length > 0
            || Object.keys(cfg.order).length > 0
            || Object.keys(buttonActionRegistry).length > 0
            || dynamicResolvers.length > 0
            || xmlTransformers.length > 0
            || editorHooks.length > 0;
    }

    /**
     * Registers a single button action callback invoked for `runtime.blocks[id]` entries with `"type": "button"`.
     */
    export function registerButtonAction(action: string, handler: ButtonActionHandler): void {
        if (action && typeof handler === "function") {
            buttonActionRegistry[action] = handler;
        }
    }

    /**
     * Registers multiple button action callbacks at once.
     */
    export function registerButtonActions(actions: pxt.Map<ButtonActionHandler>): void {
        if (!actions) return;
        for (const key of Object.keys(actions)) {
            registerButtonAction(key, actions[key]);
        }
    }

    /**
     * Looks up a registered button action callback.
     */
    export function getButtonAction(action: string): ButtonActionHandler | undefined {
        return action ? buttonActionRegistry[action] : undefined;
    }

    /**
     * Registers a dynamic XML resolver invoked when a block entry has `"dynamic": true`.
     */
    export function registerDynamicBlockResolver(resolver: DynamicBlockXmlResolver): void {
        if (typeof resolver === "function" && dynamicResolvers.indexOf(resolver) === -1) {
            dynamicResolvers.push(resolver);
        }
    }

    /**
     * Runs registered dynamic block XML resolvers in registration order.
     */
    export function resolveRegisteredDynamicBlockXml(blockId: string, feature: BlockFeatureConfig, editor: any): Element[] | undefined {
        for (let i = 0; i < dynamicResolvers.length; i++) {
            const res = dynamicResolvers[i](blockId, feature, editor);
            if (res !== undefined) {
                return res;
            }
        }
        return undefined;
    }

    /**
     * Registers an XML post-processor for toolbox blocks.
     */
    export function registerBlockXmlTransformer(transformer: BlockXmlTransformer): void {
        if (typeof transformer === "function" && xmlTransformers.indexOf(transformer) === -1) {
            xmlTransformers.push(transformer);
        }
    }

    /**
     * Runs registered XML post-processors on toolbox block elements.
     */
    export function applyBlockXmlTransformers(elements: Element[], blockId: string, feature: BlockFeatureConfig, editor: any): Element[] {
        let current = elements;
        for (let i = 0; i < xmlTransformers.length; i++) {
            const next = xmlTransformers[i](current, blockId, feature, editor);
            if (Array.isArray(next)) {
                current = next;
            }
        }
        return current;
    }

    /**
     * Registers an editor lifecycle hook executed when `BlocksEditor` prepares or refreshes its toolbox.
     */
    export function registerEditorHook(hook: EditorLifecycleHook): void {
        if (typeof hook === "function" && editorHooks.indexOf(hook) === -1) {
            editorHooks.push(hook);
        }
    }

    /**
     * Invokes all registered editor lifecycle hooks.
     */
    export function runEditorHooks(editor: any): void {
        for (let i = 0; i < editorHooks.length; i++) {
            editorHooks[i](editor);
        }
    }

    /**
     * Convenience helper to register all runtime toolbox extension callbacks in one call.
     */
    export function registerEditorExtension(ext: RuntimeEditorExtension): void {
        if (!ext) return;
        if (ext.buttonActions) registerButtonActions(ext.buttonActions);
        if (ext.resolveDynamicBlockXml) registerDynamicBlockResolver(ext.resolveDynamicBlockXml);
        if (ext.transformBlockXml) registerBlockXmlTransformer(ext.transformBlockXml);
        if (ext.onPrepareEditor) registerEditorHook(ext.onPrepareEditor);
    }

    /**
     * Clears registered extension hooks (intended for isolated unit tests).
     */
    export function clearRegisteredExtensions(): void {
        for (const k of Object.keys(buttonActionRegistry)) {
            delete buttonActionRegistry[k];
        }
        dynamicResolvers.length = 0;
        xmlTransformers.length = 0;
        editorHooks.length = 0;
    }

    /**
     * Normalizes a category key from `pxtarget.json` to match PXT's runtime namespace identifier.
     */
    export function toCanonicalCategoryId(ns: string, nsMap?: pxt.Map<any>): string {
        if (!ns) return ns;
        const lower = ns.toLowerCase();
        if (CATEGORY_ALIASES[lower]) {
            return CATEGORY_ALIASES[lower];
        }
        for (let i = 0; i < BUILTIN_CATEGORY_IDS.length; i++) {
            if (BUILTIN_CATEGORY_IDS[i].toLowerCase() === lower) {
                return BUILTIN_CATEGORY_IDS[i];
            }
        }
        if (nsMap && typeof nsMap === "object") {
            const keys = Object.keys(nsMap);
            for (let i = 0; i < keys.length; i++) {
                if (keys[i].toLowerCase() === lower) {
                    return keys[i];
                }
            }
        }
        return ns;
    }

    /**
     * Looks up a category entry in a config map supporting exact, case-insensitive, and PXT alias matches.
     */
    export function getCategoryEntry<T>(map: pxt.Map<T> | undefined, ns: string, nsMap?: pxt.Map<any>): T | undefined {
        if (!map || !ns) return undefined;
        if (map[ns] !== undefined) return map[ns];

        const lower = ns.toLowerCase();
        if (map[lower] !== undefined) return map[lower];

        const canonical = toCanonicalCategoryId(ns, nsMap);
        if (map[canonical] !== undefined) return map[canonical];

        const keys = Object.keys(map);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (k.toLowerCase() === lower || toCanonicalCategoryId(k, nsMap) === canonical) {
                return map[k];
            }
        }
        return undefined;
    }

    /**
     * Checks whether a block ID or snippet name is hidden via `runtime.hidden` or `runtime.blocks[id].blockHidden`.
     */
    export function isBlockHidden(blockId: string | undefined, config?: RuntimeToolboxConfig, snippetName?: string): boolean {
        const cfg = config || getRuntimeToolboxConfig();
        if (blockId) {
            if (cfg.hidden.indexOf(blockId) !== -1) return true;
            if (cfg.blocks[blockId] && cfg.blocks[blockId].blockHidden) return true;
        }
        if (snippetName && snippetName !== blockId) {
            if (cfg.hidden.indexOf(snippetName) !== -1) return true;
            if (cfg.blocks[snippetName] && cfg.blocks[snippetName].blockHidden) return true;
        }
        return false;
    }

    /**
     * Collects a lookup map of all block IDs explicitly placed anywhere in `runtime.order`.
     */
    export function getAssignedOrderBlocks(config?: RuntimeToolboxConfig): pxt.Map<boolean> {
        const cfg = config || getRuntimeToolboxConfig();
        const assigned: pxt.Map<boolean> = {};
        for (const catKey of Object.keys(cfg.order)) {
            const entry = cfg.order[catKey];
            if (Array.isArray(entry)) {
                for (let j = 0; j < entry.length; j++) {
                    if (entry[j]) assigned[entry[j]] = true;
                }
            } else if (entry && typeof entry === "object") {
                for (const grp of Object.keys(entry)) {
                    const list = entry[grp];
                    if (Array.isArray(list)) {
                        for (let j = 0; j < list.length; j++) {
                            if (list[j]) assigned[list[j]] = true;
                        }
                    }
                }
            }
        }
        return assigned;
    }

    /**
     * Resolves a color value: direct `#hex` / `rgb()` / `hsv()` colors pass through, while
     * namespace names resolve via `appTheme.blockColors` or `pxt.toolbox.getNamespaceColor`.
     */
    export function resolveColorValue(colorOrNamespace: string | undefined): string | undefined {
        if (!colorOrNamespace || typeof colorOrNamespace !== "string") return undefined;
        const trimmed = colorOrNamespace.trim();
        if (!trimmed) return undefined;
        if (trimmed.startsWith("#") || trimmed.startsWith("rgb") || trimmed.startsWith("hsv")) {
            return trimmed;
        }
        const lower = trimmed.toLowerCase();
        const themeColors = pxt.appTarget?.appTheme?.blockColors;
        if (themeColors) {
            if (themeColors[trimmed] !== undefined) return String(themeColors[trimmed]);
            if (themeColors[lower] !== undefined) return String(themeColors[lower]);
        }
        const tb = (pxt as any).toolbox;
        if (tb) {
            if (typeof tb.getNamespaceColor === "function") {
                const c = tb.getNamespaceColor(trimmed) || tb.getNamespaceColor(lower);
                if (c) return c;
            }
            if (tb.blockColors) {
                if (tb.blockColors[trimmed]) return tb.blockColors[trimmed];
                if (tb.blockColors[lower]) return tb.blockColors[lower];
            }
        }
        return trimmed;
    }

    /**
     * Refreshes the currently open flyout in-place (if visible) after creating or updating
     * dynamic items such as variables, constants, procedures, or functions.
     */
    export function refreshActiveFlyout(editor: any, fallbackTreeRow?: any): void {
        if (!editor) return;
        if (typeof editor.clearFlyoutCaches === "function") {
            editor.clearFlyoutCaches();
        }

        const flyout = editor.editor && typeof editor.editor.getFlyout === "function"
            ? editor.editor.getFlyout()
            : undefined;
        const isVisible = (typeof editor.isFlyoutVisible === "function" && editor.isFlyoutVisible())
            || (flyout && typeof flyout.isVisible === "function" && flyout.isVisible());

        const treeRow = editor.__lastFlyoutTreeRow || fallbackTreeRow;
        if (isVisible && treeRow && typeof editor.showFlyout === "function") {
            if (typeof editor.setFlyoutForceOpen === "function") {
                editor.setFlyoutForceOpen(true);
            }
            editor.showFlyout(treeRow);
            if (typeof editor.setFlyoutForceOpen === "function") {
                editor.setFlyoutForceOpen(false);
            }
        }
    }

    /**
     * Positions a newly created Blockly block near the visible center of the workspace.
     */
    export function centerBlockOnWorkspace(workspace: any, block: any): void {
        if (!workspace || !block || typeof block.moveBy !== "function") return;
        const metrics = typeof workspace.getMetrics === "function" ? workspace.getMetrics() : undefined;
        if (!metrics) return;
        const scale = workspace.scale || 1;
        const x = (metrics.viewLeft + metrics.viewWidth * 0.35) / scale;
        const y = (metrics.viewTop + metrics.viewHeight * 0.35) / scale;
        block.moveBy(x, y);
    }
}
