import * as Blockly from "blockly";
import * as pxtblockly from "../../pxtblocks";
import * as snippets from "./blocksSnippets";

import RuntimeToolboxConfig = pxt.runtimeOverrides.RuntimeToolboxConfig;
import BlockFeatureConfig = pxt.runtimeOverrides.BlockFeatureConfig;
import CategoryGroupedOrder = pxt.runtimeOverrides.CategoryGroupedOrder;

let cachedBaseBlockPool: pxt.Map<any> | undefined;

function ensureBaseBlockPool(): pxt.Map<any> {
    if (cachedBaseBlockPool) return cachedBaseBlockPool;

    const pool: pxt.Map<any> = {};
    const tbDef = snippets.getToolboxDefinition();
    for (const catKey of Object.keys(tbDef)) {
        const cat = (tbDef as any)[catKey] as pxt.editor.ToolboxCategoryDefinition | undefined;
        if (cat && Array.isArray(cat.blocks)) {
            for (let j = 0; j < cat.blocks.length; j++) {
                const b = cat.blocks[j];
                if (!b) continue;
                const id = b.blockId || b.name;
                const entry = {
                    ...b,
                    builtinBlock: true,
                    attributes: {
                        blockId: id,
                        weight: b.weight,
                        advanced: b.advanced,
                        jsDoc: b.jsDoc,
                        group: b.group
                    }
                };
                if (id && !pool[id]) {
                    pool[id] = entry;
                }
                if (b.name && !pool[b.name]) {
                    pool[b.name] = entry;
                }
            }
        }
    }

    const allBuiltins = snippets.allBuiltinBlocks();
    for (const id of Object.keys(allBuiltins)) {
        const b = allBuiltins[id];
        if (b && !pool[id]) {
            pool[id] = { ...b, builtinBlock: true };
        }
    }

    cachedBaseBlockPool = pool;
    return pool;
}

export function applyConfiguredBlockColors(config: RuntimeToolboxConfig, editor?: any): void {
    const BKY: any = Blockly;

    const patchBlockColour = (blockId: string, colorStr: string) => {
        const resolved = pxt.runtimeOverrides.resolveColorValue(colorStr);
        if (!resolved) return;

        const finalColor = pxt.toolbox?.getAccessibleBackground
            ? pxt.toolbox.getAccessibleBackground(resolved)
            : resolved;

        if (editor?.blockInfo?.blocksById) {
            const sym = editor.blockInfo.blocksById[blockId];
            if (sym?.attributes) {
                sym.attributes.color = resolved;
            }
        }

        if (BKY?.Blocks?.[blockId]) {
            const blockDef = BKY.Blocks[blockId];
            blockDef.__pxtConfiguredColor = finalColor;
            if (!blockDef.__pxtColorPatched) {
                blockDef.__pxtColorPatched = true;
                const origInit = blockDef.init;
                blockDef.init = function (this: any) {
                    if (origInit) origInit.apply(this, arguments);
                    if (blockDef.__pxtConfiguredColor && typeof this.setColour === "function") {
                        this.setColour(blockDef.__pxtConfiguredColor);
                    }
                };
            }
        }

        if (editor?.editor?.getAllBlocks) {
            const allBlocks = editor.editor.getAllBlocks(false) || [];
            for (let b = 0; b < allBlocks.length; b++) {
                const blk = allBlocks[b];
                if (blk && blk.type === blockId && typeof blk.setColour === "function") {
                    blk.setColour(finalColor);
                }
            }
        }

        const flyout = editor?.editor?.getFlyout?.();
        const flyoutWs = flyout && (typeof flyout.getWorkspace === "function" ? flyout.getWorkspace() : flyout.workspace_);
        if (flyoutWs && typeof flyoutWs.getAllBlocks === "function") {
            const flyoutBlocks = flyoutWs.getAllBlocks(false) || [];
            for (let b = 0; b < flyoutBlocks.length; b++) {
                const blk = flyoutBlocks[b];
                if (blk && blk.type === blockId && typeof blk.setColour === "function") {
                    blk.setColour(finalColor);
                }
            }
        }
    };

    if (config?.blocks) {
        for (const blockId of Object.keys(config.blocks)) {
            const feature = config.blocks[blockId];
            if (feature?.color) {
                patchBlockColour(blockId, feature.color);
            }
        }
    }

    if (editor?.blockInfo?.blocksById) {
        for (const key of Object.keys(editor.blockInfo.blocksById)) {
            const sym = editor.blockInfo.blocksById[key];
            if (sym?.attributes) {
                const bam: any = sym.attributes.blockAllowMultiple;
                if (bam === "0" || bam === 0 || bam === "false" || bam === false) {
                    sym.attributes.blockAllowMultiple = false;
                }
                const targetColor = sym.attributes.color || sym.attributes.blockNamespace;
                if (targetColor) {
                    const blockId = sym.attributes.blockId || key;
                    if (BKY?.Blocks?.[blockId] && !BKY.Blocks[blockId].__pxtColorPatched) {
                        patchBlockColour(blockId, targetColor);
                    }
                }
            }
        }
    }
}

function getCombinedBlockPool(editor: any, basePool: pxt.Map<any>): pxt.Map<any> {
    const pool: pxt.Map<any> = { ...basePool };

    if (editor?.blockInfo?.blocksById) {
        const byId = editor.blockInfo.blocksById;
        for (const id of Object.keys(byId)) {
            const b = byId[id];
            if (!b) continue;
            const isDeprecated = !!b.attributes?.deprecated;
            if (!pool[id] || (!isDeprecated && pool[id].attributes?.deprecated)) {
                pool[id] = b;
            }
            if (b.name && !isDeprecated && !pool[b.name]) {
                pool[b.name] = b;
            }
        }
    }

    const nsMap = editor?.nsMap;
    if (nsMap && typeof nsMap === "object") {
        for (const ns of Object.keys(nsMap)) {
            const blocks = nsMap[ns];
            if (Array.isArray(blocks)) {
                for (let j = 0; j < blocks.length; j++) {
                    const b = blocks[j];
                    if (!b) continue;
                    const id = b.attributes?.blockId || b.name;
                    const isDeprecated = !!b.attributes?.deprecated;
                    if (id && (!pool[id] || (!isDeprecated && pool[id].attributes?.deprecated))) {
                        pool[id] = b;
                    }
                    if (b.name && !isDeprecated && !pool[b.name]) {
                        pool[b.name] = b;
                    }
                }
            }
        }
    }

    return pool;
}

function executeBuiltinOrCustomButtonAction(action: string, blockId: string, feature: BlockFeatureConfig, editor: any): void {
    const registered = pxt.runtimeOverrides.getButtonAction(action);
    if (registered) {
        registered(editor, blockId, feature);
        return;
    }

    const workspace = editor?.editor;
    if (!workspace) return;
    const BKY: any = Blockly;

    if (action === "create_variable" || action === "CREATE_VARIABLE") {
        const activeTreeRow = editor.__lastFlyoutTreeRow;
        if (typeof pxtblockly.promptCreateVariableWithGlobalToggle === "function") {
            pxtblockly.promptCreateVariableWithGlobalToggle(workspace, () => {
                pxt.runtimeOverrides.refreshActiveFlyout(editor, activeTreeRow);
            });
        } else {
            if (BKY.Msg) {
                BKY.Msg.NEW_VARIABLE_TITLE = pxt.Util.rlf("New variable name:");
            }
            BKY.Variables?.createVariableButtonHandler?.(workspace, () => {
                pxt.runtimeOverrides.refreshActiveFlyout(editor, activeTreeRow);
            }, "");
        }
        return;
    }

    if (action === "create_constant" || action === "CREATE_CONSTANT") {
        const activeTreeRow = editor.__lastFlyoutTreeRow;
        pxtblockly.promptCreateConstant?.(workspace, () => {
            pxt.runtimeOverrides.refreshActiveFlyout(editor, activeTreeRow);
        });
        return;
    }

    if (action === "create_procedure" || action === "CREATE_PROCEDURE") {
        const activeTreeRow = editor.__lastFlyoutTreeRow;
        pxtblockly.openProcedureOrFunctionDialog?.(workspace, false, () => {
            pxt.runtimeOverrides.refreshActiveFlyout(editor, activeTreeRow);
        });
        return;
    }

    if (action === "create_function" || action === "CREATE_FUNCTION") {
        const activeTreeRow = editor.__lastFlyoutTreeRow;
        pxtblockly.openProcedureOrFunctionDialog?.(workspace, true, () => {
            pxt.runtimeOverrides.refreshActiveFlyout(editor, activeTreeRow);
        });
        return;
    }

    const existingCb = typeof workspace.getButtonCallback === "function"
        ? workspace.getButtonCallback(action)
        : undefined;
    if (existingCb) {
        existingCb(null);
        return;
    }

    const targetType = BKY?.Blocks?.[action] ? action : blockId;
    if (BKY?.Blocks?.[targetType]) {
        BKY.Events?.setGroup?.(true);
        const block = workspace.newBlock(targetType);
        block.initSvg?.();
        block.render?.();
        pxt.runtimeOverrides.centerBlockOnWorkspace(workspace, block);
        BKY.Events?.setGroup?.(false);
        pxt.runtimeOverrides.refreshActiveFlyout(editor);
    }
}

function resolveDefaultDynamicBlockXml(blockId: string, editor: any, groupName?: string): Element[] {
    const workspace = editor?.editor;
    if (!workspace) return [];

    const isVarSetChangeGet = blockId === "variables_set" || blockId === "variables_change" || blockId === "variables_get";
    if (isVarSetChangeGet && groupName === "globals" && typeof pxtblockly.createGlobalsFlyoutBlocks === "function") {
        const globalElems = pxtblockly.createGlobalsFlyoutBlocks(workspace) || [];
        return globalElems.filter(el => el?.getAttribute?.("type") === blockId);
    }
    if (isVarSetChangeGet && groupName === "local" && typeof pxtblockly.createLocalVariablesFlyoutBlocks === "function") {
        const localElems = pxtblockly.createLocalVariablesFlyoutBlocks(workspace) || [];
        return localElems.filter(el => el?.getAttribute?.("type") === blockId);
    }

    if (typeof pxtblockly.createVariablesFlyoutCategory === "function") {
        const varElems = pxtblockly.createVariablesFlyoutCategory(workspace) || [];
        const matchedVars = varElems.filter(el => el?.getAttribute?.("type") === blockId);
        if (matchedVars.length > 0) return matchedVars;
    }

    if (typeof pxtblockly.createFunctionsFlyoutCategory === "function") {
        const fnElems = pxtblockly.createFunctionsFlyoutCategory(workspace) || [];
        const matchedFns = fnElems.filter(el => el?.getAttribute?.("type") === blockId);
        if (matchedFns.length > 0) return matchedFns;
    }

    const BKY: any = Blockly;
    if (BKY?.Procedures?.allProcedures && BKY?.utils?.xml) {
        const allProcs = BKY.Procedures.allProcedures(workspace) || [[], []];
        let tupleList: any[] | undefined;
        if (blockId === "procedures_callnoreturn") tupleList = allProcs[0];
        else if (blockId === "procedures_callreturn") tupleList = allProcs[1];

        if (Array.isArray(tupleList)) {
            const results: Element[] = [];
            for (let i = 0; i < tupleList.length; i++) {
                const proc = tupleList[i];
                const callBlock = BKY.utils.xml.createElement("block");
                callBlock.setAttribute("type", blockId);
                callBlock.setAttribute("gap", "16");

                const mutation = BKY.utils.xml.createElement("mutation");
                mutation.setAttribute("name", proc[0]);
                if (Array.isArray(proc[1])) {
                    for (let j = 0; j < proc[1].length; j++) {
                        const arg = BKY.utils.xml.createElement("arg");
                        arg.setAttribute("name", proc[1][j]);
                        mutation.appendChild(arg);
                    }
                }
                callBlock.appendChild(mutation);

                const field = BKY.utils.xml.createElement("field");
                field.setAttribute("name", "NAME");
                field.appendChild(document.createTextNode(proc[0]));
                callBlock.appendChild(field);

                results.push(callBlock);
            }
            return results;
        }
    }

    return [];
}

function resolveBlockDefinition(
    blockId: string,
    groupName: string | undefined,
    ignoreBaseGroup: boolean,
    weight: number,
    pool: pxt.Map<any>,
    config: RuntimeToolboxConfig,
    editor: any
): any {
    let base: any = pool[blockId] || editor?.blockInfo?.blocksById?.[blockId] || {};
    if (pxt.runtimeOverrides.isBlockHidden(blockId, config, base.name)) return undefined;

    const feature: BlockFeatureConfig = config.blocks[blockId] || {};
    const baseAttrs: any = base.attributes || {};
    const effectiveGroup = groupName !== undefined
        ? groupName
        : (feature.group !== undefined ? feature.group : (ignoreBaseGroup ? undefined : (baseAttrs.group || base.group)));
    const effectiveWeight = feature.weight !== undefined ? feature.weight : weight;

    if (feature.type === "button") {
        const rawLabel = feature.label || base.name || blockId;
        const label = pxt.Util.rlf(rawLabel);
        return {
            name: blockId,
            type: "button",
            attributes: {
                ...baseAttrs,
                blockId: blockId,
                label: label,
                weight: effectiveWeight,
                group: effectiveGroup,
                subcategory: feature.subcategory || baseAttrs.subcategory,
                advanced: feature.advanced !== undefined ? feature.advanced : baseAttrs.advanced
            },
            callback: () => {
                executeBuiltinOrCustomButtonAction(feature.action || blockId, blockId, feature, editor);
            }
        };
    }

    const resolvedBlockXml = feature.blockXml || base.blockXml;
    const canonicalBlockId = baseAttrs.blockId || base.blockId || blockId;
    const isKnownBuiltin = !resolvedBlockXml && !!(
        base.builtinBlock
        || pxt.blocks?.getBlockDefinition?.(canonicalBlockId)
    );
    const effectiveColor = feature.color
        ? pxt.runtimeOverrides.resolveColorValue(feature.color)
        : (baseAttrs.color
            ? pxt.runtimeOverrides.resolveColorValue(baseAttrs.color)
            : (pxt.runtimeOverrides.resolveColorValue(baseAttrs.blockNamespace)
                || pxt.runtimeOverrides.resolveColorValue(base.namespace)));

    return {
        ...base,
        ...feature,
        name: base.name || blockId,
        builtinBlock: isKnownBuiltin,
        blockXml: resolvedBlockXml,
        attributes: {
            ...baseAttrs,
            ...feature,
            color: effectiveColor,
            blockId: canonicalBlockId,
            weight: effectiveWeight,
            group: effectiveGroup,
            subcategory: feature.subcategory !== undefined ? feature.subcategory : baseAttrs.subcategory,
            advanced: feature.advanced !== undefined ? feature.advanced : baseAttrs.advanced
        }
    };
}

function applyCategoryOverrides(
    ns: string,
    attrs: any,
    builtInCat: any,
    config: RuntimeToolboxConfig,
    nsMap?: pxt.Map<any>
): any {
    const catOverride = pxt.runtimeOverrides.getCategoryEntry(config.categories, ns, nsMap);
    const orderEntry = pxt.runtimeOverrides.getCategoryEntry(config.order, ns, nsMap);
    if (!catOverride && !orderEntry && !attrs) return attrs;

    const mergedAttrs: any = {
        weight: 50,
        ...(attrs || {}),
        ...(catOverride || {})
    };

    // PXT's createCategories uses `md.weight || 50`, which treats 0 as falsy.
    if (mergedAttrs.weight === 0) {
        mergedAttrs.weight = 0.0001;
    }

    const displayName = catOverride && (catOverride.block || catOverride.name);
    if (displayName) {
        mergedAttrs.block = pxt.Util.rlf(displayName);
        mergedAttrs.name = pxt.Util.rlf(displayName);
    }

    if (catOverride?.color) {
        const colorKey = ns.toLowerCase();
        if (pxt.appTarget?.appTheme) {
            if (!pxt.appTarget.appTheme.blockColors) pxt.appTarget.appTheme.blockColors = {};
            pxt.appTarget.appTheme.blockColors[colorKey] = catOverride.color;
            pxt.appTarget.appTheme.blockColors[ns] = catOverride.color;
        }
        const tb = (pxt as any).toolbox;
        if (tb?.blockColors) {
            tb.blockColors[colorKey] = catOverride.color;
            tb.blockColors[ns] = catOverride.color;
        }
    }

    let orderedGroups: string[] | undefined;
    if (catOverride && Array.isArray(catOverride.groups)) {
        orderedGroups = catOverride.groups.slice();
    } else if (orderEntry && typeof orderEntry === "object" && !Array.isArray(orderEntry)) {
        orderedGroups = Object.keys(orderEntry);
    } else if (Array.isArray(orderEntry)) {
        orderedGroups = undefined;
    } else if (Array.isArray(mergedAttrs.groups)) {
        orderedGroups = mergedAttrs.groups.slice();
    }

    if (orderedGroups) {
        mergedAttrs.groups = orderedGroups.slice();
    } else if (Array.isArray(orderEntry)) {
        delete mergedAttrs.groups;
    }

    if (attrs && typeof attrs === "object") {
        Object.assign(attrs, mergedAttrs);
        if (!orderedGroups && Array.isArray(orderEntry)) {
            delete attrs.groups;
        }
    }

    if (builtInCat) {
        if (displayName) {
            builtInCat.name = pxt.Util.rlf(displayName);
        }
        if (catOverride && catOverride.removed !== undefined) {
            builtInCat.removed = catOverride.removed;
        }
        if (orderedGroups) {
            builtInCat.groups = orderedGroups.slice();
        } else if (Array.isArray(orderEntry)) {
            builtInCat.groups = undefined;
        }
        if (builtInCat.attributes) {
            Object.assign(builtInCat.attributes, mergedAttrs);
            if (!orderedGroups && Array.isArray(orderEntry)) {
                delete builtInCat.attributes.groups;
            }
        }
        if (orderEntry !== undefined) {
            builtInCat.custom = false;
            builtInCat.customClick = undefined;
        }
    }

    return mergedAttrs;
}

function syncBuiltinCategories(editor: any, origGetBuiltinCategory: (ns: string) => any, config: RuntimeToolboxConfig): void {
    if (!origGetBuiltinCategory) return;

    for (const ns of pxt.runtimeOverrides.BUILTIN_CATEGORY_IDS) {
        const builtIn = origGetBuiltinCategory.call(editor, ns);
        if (!builtIn) continue;

        if (!builtIn.__origBlocks && Array.isArray(builtIn.blocks)) {
            builtIn.__origBlocks = builtIn.blocks.slice();
        }

        if (Array.isArray(builtIn.__origBlocks)) {
            builtIn.blocks = builtIn.__origBlocks.filter((b: any) => {
                const id = b?.attributes?.blockId || b?.name;
                return !pxt.runtimeOverrides.isBlockHidden(id, config, b?.name);
            });
        }

        if (
            pxt.runtimeOverrides.getCategoryEntry(config.categories, ns, editor?.nsMap)
            || pxt.runtimeOverrides.getCategoryEntry(config.order, ns, editor?.nsMap)
        ) {
            applyCategoryOverrides(ns, builtIn.attributes, builtIn, config, editor?.nsMap);
        }
    }
}

function attachWorkspaceListeners(editor: any): void {
    const ws = editor?.editor;
    if (!ws || ws.__pxtRuntimeOverridesVarListener || typeof ws.addChangeListener !== "function") return;
    ws.__pxtRuntimeOverridesVarListener = true;

    ws.addChangeListener((ev: any) => {
        if (!ev) return;
        if (ev.type === "var_create" || ev.type === "var_rename" || ev.type === "var_delete") {
            pxt.runtimeOverrides.refreshActiveFlyout(editor);
        }
    });
}

/**
 * Installs declarative `pxtarget.json` `runtime` category/block/order/hidden overrides onto `BlocksEditor`.
 * Safe no-op when a target does not configure `runtime` overrides or register runtime hooks.
 */
export function installRuntimeBlockOverrides(editor: any): void {
    if (!editor || !pxt.runtimeOverrides.hasRuntimeToolboxOverrides()) return;

    const basePool = ensureBaseBlockPool();
    pxt.runtimeOverrides.runEditorHooks(editor);
    attachWorkspaceListeners(editor);

    if (editor.__pxtRuntimeOverridesInstalled) return;
    editor.__pxtRuntimeOverridesInstalled = true;

    const initialConfig = pxt.runtimeOverrides.getRuntimeToolboxConfig();
    applyConfiguredBlockColors(initialConfig, editor);

    const origRefreshToolbox = editor.refreshToolbox;
    const origGetBuiltinCategory = editor.getBuiltinCategory;
    const origGetNamespaceAttrs = editor.getNamespaceAttrs;
    const origGetNamespaces = editor.getNamespaces;
    const origShouldShowBlock = editor.shouldShowBlock;
    const origGetBlocksForCategory = editor.getBlocksForCategory;
    const origGetBlockXml = editor.getBlockXml;
    const origShowFlyout = editor.showFlyout;
    const origShowFlyoutInternal = editor.showFlyoutInternal_;

    if (origRefreshToolbox) {
        editor.refreshToolbox = function (this: any) {
            pxt.runtimeOverrides.runEditorHooks(this);
            attachWorkspaceListeners(this);
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            syncBuiltinCategories(this, origGetBuiltinCategory, config);
            return origRefreshToolbox.apply(this, arguments);
        };
    }

    if (origGetBuiltinCategory) {
        editor.getBuiltinCategory = function (this: any, ns: string) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            const canonicalNs = pxt.runtimeOverrides.toCanonicalCategoryId(ns, this.nsMap);
            const builtIn = origGetBuiltinCategory.call(this, canonicalNs) || origGetBuiltinCategory.call(this, ns);
            if (
                builtIn
                && (pxt.runtimeOverrides.getCategoryEntry(config.categories, canonicalNs, this.nsMap)
                    || pxt.runtimeOverrides.getCategoryEntry(config.order, canonicalNs, this.nsMap))
            ) {
                applyCategoryOverrides(canonicalNs, builtIn.attributes, builtIn, config, this.nsMap);
            }
            return builtIn;
        };

        syncBuiltinCategories(editor, origGetBuiltinCategory, initialConfig);
    }

    if (origGetNamespaces) {
        editor.getNamespaces = function (this: any) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            syncBuiltinCategories(this, origGetBuiltinCategory, config);

            const namespaces: string[] = origGetNamespaces.call(this) || [];
            const extraCats = Object.keys(config.categories).concat(Object.keys(config.order));
            for (let i = 0; i < extraCats.length; i++) {
                const rawNs = extraCats[i];
                const ns = pxt.runtimeOverrides.toCanonicalCategoryId(rawNs, this.nsMap);
                const catCfg = pxt.runtimeOverrides.getCategoryEntry(config.categories, ns, this.nsMap);
                if (catCfg?.removed) continue;
                if (namespaces.indexOf(ns) === -1) {
                    namespaces.push(ns);
                }
            }
            return namespaces;
        };
    }

    if (origGetNamespaceAttrs) {
        editor.getNamespaceAttrs = function (this: any, ns: string) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            const canonicalNs = pxt.runtimeOverrides.toCanonicalCategoryId(ns, this.nsMap);
            const baseAttrs = origGetNamespaceAttrs.call(this, canonicalNs) || origGetNamespaceAttrs.call(this, ns);
            const builtIn = (this.isBuiltIn?.(canonicalNs) && origGetBuiltinCategory)
                ? origGetBuiltinCategory.call(this, canonicalNs)
                : undefined;
            return applyCategoryOverrides(canonicalNs, baseAttrs, builtIn, config, this.nsMap);
        };
    }

    if (origShouldShowBlock) {
        editor.shouldShowBlock = function (this: any, blockId: string, ns: string, shadow?: boolean) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            if (!shadow && pxt.runtimeOverrides.isBlockHidden(blockId, config)) {
                return false;
            }
            return origShouldShowBlock.call(this, blockId, ns, shadow);
        };
    }

    if (origGetBlocksForCategory) {
        editor.getBlocksForCategory = function (this: any, ns: string, subns?: string) {
            pxtblockly.syncBlocklyTranslations?.();
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            const assignedOrderBlocks = pxt.runtimeOverrides.getAssignedOrderBlocks(config);
            const canonicalNs = pxt.runtimeOverrides.toCanonicalCategoryId(ns, this.nsMap);
            const pool = getCombinedBlockPool(this, basePool);
            const orderEntry = pxt.runtimeOverrides.getCategoryEntry(config.order, canonicalNs, this.nsMap);

            if (orderEntry !== undefined) {
                const orderedBlocks: any[] = [];
                let weightCursor = 1000;
                const isFlatOrder = Array.isArray(orderEntry);

                const pushResolved = (blockId: string, groupName?: string) => {
                    const resolved = resolveBlockDefinition(
                        blockId,
                        groupName,
                        isFlatOrder,
                        weightCursor--,
                        pool,
                        config,
                        this
                    );
                    if (!resolved) return;
                    const blkSub = resolved.attributes?.subcategory;
                    const blkAdv = !!resolved.attributes?.advanced;
                    const moreLabel = pxt.Util.lf("more");
                    const matchesSub = (!subns && !blkSub && !blkAdv)
                        || (!!subns && ((blkAdv && subns === moreLabel) || (blkSub && subns === blkSub)));
                    if (matchesSub) {
                        orderedBlocks.push(resolved);
                    }
                };

                if (isFlatOrder) {
                    for (let i = 0; i < (orderEntry as string[]).length; i++) {
                        pushResolved((orderEntry as string[])[i], undefined);
                    }
                } else if (orderEntry && typeof orderEntry === "object") {
                    for (const groupName of Object.keys(orderEntry)) {
                        const blockIds = (orderEntry as CategoryGroupedOrder)[groupName];
                        if (Array.isArray(blockIds)) {
                            for (let i = 0; i < blockIds.length; i++) {
                                pushResolved(blockIds[i], groupName);
                            }
                        }
                    }
                }
                return orderedBlocks;
            }

            const defaultBlocks: any[] = origGetBlocksForCategory.call(this, canonicalNs, subns) || [];
            const filteredBlocks: any[] = [];
            for (let i = 0; i < defaultBlocks.length; i++) {
                const b = defaultBlocks[i];
                const id = b?.attributes?.blockId || b?.name;
                if (
                    pxt.runtimeOverrides.isBlockHidden(id, config, b?.name)
                    || assignedOrderBlocks[id]
                    || (b?.name && assignedOrderBlocks[b.name])
                ) {
                    continue;
                }
                const featureKey = config.blocks[id] ? id : (b?.name && config.blocks[b.name] ? b.name : undefined);
                if (featureKey) {
                    const weight = b?.attributes?.weight || 50;
                    const group = b?.attributes?.group;
                    const overridden = resolveBlockDefinition(featureKey, group, false, weight, pool, config, this);
                    if (overridden) filteredBlocks.push(overridden);
                } else {
                    filteredBlocks.push(b);
                }
            }
            return filteredBlocks;
        };
    }

    if (origGetBlockXml) {
        editor.getBlockXml = function (this: any, block: any, ignoregap?: boolean, shadow?: boolean) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            const blockId = block?.attributes?.blockId || block?.name;
            if (!shadow && pxt.runtimeOverrides.isBlockHidden(blockId, config, block?.name)) {
                return [];
            }

            const feature: BlockFeatureConfig = (blockId && config.blocks[blockId])
                || (block?.name && config.blocks[block.name])
                || {};
            const isDynamic = !!(feature.dynamic || block?.dynamic);
            if (!shadow && isDynamic) {
                const customDynamic = pxt.runtimeOverrides.resolveRegisteredDynamicBlockXml(blockId, feature, this);
                if (customDynamic !== undefined) {
                    return Array.isArray(customDynamic) ? customDynamic : [];
                }
                return resolveDefaultDynamicBlockXml(blockId, this, block?.attributes?.group);
            }

            const rawResult: Element[] = origGetBlockXml.call(this, block, ignoregap, shadow);
            let validXml = Array.isArray(rawResult) ? rawResult.filter(el => !!el) : [];

            if (validXml.length > 0) {
                validXml = pxt.runtimeOverrides.applyBlockXmlTransformers(validXml, blockId, feature, this);
                return validXml;
            }

            const BKY: any = Blockly;
            if (blockId && BKY?.Blocks?.[blockId] && BKY?.utils?.xml) {
                const fallbackEl = BKY.utils.xml.createElement("block");
                fallbackEl.setAttribute("type", blockId);
                return pxt.runtimeOverrides.applyBlockXmlTransformers([fallbackEl], blockId, feature, this);
            }

            return [];
        };
    }

    if (origShowFlyout) {
        editor.showFlyout = function (this: any, treeRow: any) {
            pxtblockly.syncBlocklyTranslations?.();
            attachWorkspaceListeners(this);
            if (treeRow) {
                this.__lastFlyoutTreeRow = treeRow;
                if (treeRow.nameid && typeof this.getBlocksForCategory === "function") {
                    const freshBlocks = this.getBlocksForCategory(treeRow.nameid, treeRow.subns);
                    if (Array.isArray(freshBlocks)) {
                        treeRow.blocks = freshBlocks;
                    }
                }
            }
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            if (treeRow && Array.isArray(treeRow.blocks) && this.flyoutBlockXmlCache) {
                const hasDynamic = treeRow.blocks.some((b: any) => {
                    const id = b?.attributes?.blockId || b?.name;
                    return !!b?.dynamic || !!(id && config.blocks[id]?.dynamic);
                });
                if (hasDynamic && typeof this.clearFlyoutCaches === "function") {
                    this.clearFlyoutCaches();
                }
            }
            return origShowFlyout.apply(this, arguments);
        };
    }

    if (origShowFlyoutInternal) {
        editor.showFlyoutInternal_ = function (this: any, xmlList: Element[], flyoutName?: string, skipCache?: boolean) {
            const config = pxt.runtimeOverrides.getRuntimeToolboxConfig();
            applyConfiguredBlockColors(config, this);
            const sanitized = Array.isArray(xmlList)
                ? xmlList.filter(el => {
                    if (!el) return false;
                    const type = el.getAttribute?.("type");
                    return !pxt.runtimeOverrides.isBlockHidden(type, config);
                })
                : [];
            // Strip empty group labels (labels followed immediately by another group label or end of flyout)
            const cleaned: Element[] = [];
            for (let i = 0; i < sanitized.length; i++) {
                const el = sanitized[i];
                const isGroupLabel = el.tagName?.toLowerCase() === "label"
                    && (el.getAttribute?.("web-class") || "").indexOf("blocklyFlyoutGroupLabel") >= 0;
                if (isGroupLabel) {
                    let hasContentAfter = false;
                    for (let j = i + 1; j < sanitized.length; j++) {
                        const next = sanitized[j];
                        const tag = next.tagName?.toLowerCase();
                        if (tag === "block" || tag === "button") {
                            hasContentAfter = true;
                            break;
                        }
                        if (tag === "label" && (next.getAttribute?.("web-class") || "").indexOf("blocklyFlyoutGroupLabel") >= 0) {
                            break;
                        }
                    }
                    if (!hasContentAfter) {
                        continue;
                    }
                }
                cleaned.push(el);
            }
            const res = origShowFlyoutInternal.call(this, cleaned, flyoutName, skipCache);
            applyConfiguredBlockColors(config, this);
            return res;
        };
    }
}
