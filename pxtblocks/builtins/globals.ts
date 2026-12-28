import * as Blockly from "blockly";
import { createFlyoutGroupLabel, mkVariableFieldBlock } from "../toolbox";
import { setBuiltinHelpInfo } from "../help";
import { getDefsHat } from "../plugins/renderer/constants";
import * as external from "../external";
import { BlockDeclarationType, Environment, VarInfo } from "../compiler/environment";
import { getConcreteType, lookup, returnType } from "../compiler/typeChecker";
import { getInputTargetBlock } from "../compiler/util";
import { CONSTANT_VARIABLE_TYPE } from "./constants";

export const GLOBAL_DEFINITION_BLOCK_TYPE = "global_definition";
export const GLOBAL_VARIABLE_TYPE = "global";
export const LOCAL_VARIABLE_TYPE_PREFIX = "local_";

const preservedSelectedBlocks = new WeakMap<Blockly.Workspace, Blockly.Block | null>();

export function setPreservedSelectedBlock(workspace: Blockly.Workspace | null | undefined, block: Blockly.Block | null): void {
    if (!workspace) return;
    preservedSelectedBlocks.set(workspace, block);
}

export function getPreservedSelectedBlock(workspace: Blockly.Workspace | null | undefined): Blockly.Block | null {
    if (!workspace) return null;
    const b = preservedSelectedBlocks.get(workspace) || null;
    if (b && b.isDisposed?.()) {
        preservedSelectedBlocks.set(workspace, null);
        return null;
    }
    return b;
}

export function getLocalVariableType(defBlockId: string): string {
    const safeId = (defBlockId || "").replace(/[^a-zA-Z0-9]/g, ch => "_" + ch.charCodeAt(0).toString(16) + "_");
    return LOCAL_VARIABLE_TYPE_PREFIX + safeId;
}

export function isLocalVariableType(varType: string | null | undefined): boolean {
    return varType === "" || (!!varType && varType.indexOf(LOCAL_VARIABLE_TYPE_PREFIX) === 0);
}

/**
 * Returns the enclosing top-level definition/event block for `block`, or `null`
 * if `block` is a constant/global definition or not inside a statement-bearing top-level block.
 */
export function getTopLevelDefinitionForBlock(block: Blockly.Block | null | undefined): Blockly.Block | null {
    if (!block || block.isDisposed?.()) return null;
    const root = block.getRootBlock();
    if (!root || root.isDisposed?.()) return null;
    if (root.type === "constant_definition" || root.type === GLOBAL_DEFINITION_BLOCK_TYPE) {
        return null;
    }
    if (
        root.type === ts.pxtc.ON_START_TYPE
        || root.type === "function_definition"
        || root.type === "procedures_defnoreturn"
        || root.inputList?.some(i => i.type === Blockly.inputs.inputTypes.STATEMENT)
    ) {
        return root;
    }
    return null;
}

/**
 * Returns the currently selected top-level definition/event block on `workspace`
 * (using the preserved selection if the toolbox temporarily blurred focus), or `null`.
 */
export function getSelectedTopLevelDefinition(workspace: Blockly.Workspace | null | undefined): Blockly.Block | null {
    if (!workspace) return null;
    const selected = (Blockly.getSelected() as unknown as Blockly.Block | null) || getPreservedSelectedBlock(workspace);
    if (!selected || selected.isDisposed?.() || selected.workspace !== workspace) {
        return null;
    }
    return getTopLevelDefinitionForBlock(selected);
}

/**
 * Returns the list of Blockly variable types visible to a local/global `FieldVariable`
 * on `block` (excluding constants).
 */
export function getScopedVariableTypesForBlock(block: Blockly.Block | null | undefined): string[] {
    if (!block) return [GLOBAL_VARIABLE_TYPE];
    const ws = block.workspace as Blockly.WorkspaceSvg;
    const targetWs = (ws?.isFlyout && ws.targetWorkspace) ? ws.targetWorkspace : ws;
    const ownerDef = (!ws?.isFlyout ? getTopLevelDefinitionForBlock(block) : null)
        || (ws?.isFlyout ? getSelectedTopLevelDefinition(targetWs) : null);

    if (ownerDef) {
        return [getLocalVariableType(ownerDef.id), GLOBAL_VARIABLE_TYPE];
    }
    return [GLOBAL_VARIABLE_TYPE];
}

/**
 * Resolves the initial variable for a `FieldVariable` when `initModel()` runs without
 * an already-bound variable, avoiding creating `"item"`/`"elemento"` if any valid
 * local (when inside a definition) or global variable already exists.
 */
export function resolveInitialVariableForField(
    workspace: Blockly.Workspace,
    sourceBlock: Blockly.Block,
    defaultName: string
): Blockly.IVariableModel<Blockly.IVariableState> | null {
    if (!workspace || !sourceBlock) return null;
    const varMap = workspace.getVariableMap();
    if (!varMap) return null;

    const ownerDef = getTopLevelDefinitionForBlock(sourceBlock);
    if (ownerDef) {
        const localType = getLocalVariableType(ownerDef.id);
        const locals = varMap.getVariablesOfType(localType);
        if (locals && locals.length > 0) {
            return locals[0];
        }
        const globals = varMap.getVariablesOfType(GLOBAL_VARIABLE_TYPE);
        if (globals && globals.length > 0) {
            return globals[0];
        }
        return varMap.getVariable(defaultName, localType) || varMap.createVariable(defaultName, localType);
    }

    const globals = varMap.getVariablesOfType(GLOBAL_VARIABLE_TYPE);
    if (globals && globals.length > 0) {
        return globals[0];
    }
    const existingDefault = varMap.getVariable(defaultName, GLOBAL_VARIABLE_TYPE);
    if (existingDefault) {
        return existingDefault;
    }
    const createdDefault = varMap.createVariable(defaultName, GLOBAL_VARIABLE_TYPE);
    (sourceBlock as any).__pxtCreatedDefaultVarOnInit = createdDefault.getId();
    return createdDefault;
}

const VARIABLE_BLOCK_TYPES = ["variables_set", "variables_change", "variables_get", "variables_get_reporter"];

/**
 * Reconciles the bound variable on a `variables_set` / `variables_change` / `variables_get` block
 * after it is dropped on the workspace according to its final enclosing definition (or lack thereof).
 */
export function reconcileVariableBlockOnDrop(block: Blockly.Block | null | undefined): void {
    if (!block || block.isDisposed?.() || !block.workspace || block.workspace.isFlyout) return;
    if (VARIABLE_BLOCK_TYPES.indexOf(block.type) === -1) return;

    const varField = block.getField("VAR") as Blockly.FieldVariable | null;
    if (!varField) return;

    const varMap = block.workspace.getVariableMap();
    if (!varMap) return;

    const currentVar = varField.getVariable();
    const currentType = currentVar?.getType() ?? "";
    const currentName = currentVar?.getName() || varField.getText() || "";
    const defaultName = Blockly.Msg.VARIABLES_DEFAULT_NAME || lf("{id:var}item");

    const ownerDef = getTopLevelDefinitionForBlock(block);
    const globals = varMap.getVariablesOfType(GLOBAL_VARIABLE_TYPE);

    const createdTempVarId: string | undefined = (block as any).__pxtCreatedDefaultVarOnInit;
    delete (block as any).__pxtCreatedDefaultVarOnInit;

    if (!ownerDef) {
        // Dropped outside any definition: keep if already global; otherwise switch to a global or "item".
        if (currentType === GLOBAL_VARIABLE_TYPE) {
            return;
        }
        if (globals.length > 0) {
            const matchingGlobal = currentName ? varMap.getVariable(currentName, GLOBAL_VARIABLE_TYPE) : null;
            varField.setValue((matchingGlobal || globals[0]).getId());
        } else {
            const fallback = varMap.getVariable(defaultName, GLOBAL_VARIABLE_TYPE)
                || varMap.createVariable(defaultName, GLOBAL_VARIABLE_TYPE);
            varField.setValue(fallback.getId());
        }
        return;
    }

    // Dropped inside a definition: keep if already global (unless it was only provisionally
    // auto-created during flyout drag) or local to this definition.
    const localType = getLocalVariableType(ownerDef.id);
    const isProvisionalDefaultGlobal = !!createdTempVarId && currentVar?.getId() === createdTempVarId;
    if ((currentType === GLOBAL_VARIABLE_TYPE && !isProvisionalDefaultGlobal) || currentType === localType) {
        return;
    }

    const locals = varMap.getVariablesOfType(localType);
    if (currentName && !isProvisionalDefaultGlobal) {
        const sameNameLocal = locals.find(v => Blockly.Names.equals(v.getName(), currentName));
        if (sameNameLocal) {
            varField.setValue(sameNameLocal.getId());
            return;
        }
    }
    if (locals.length > 0) {
        varField.setValue(locals[0].getId());
    } else if (globals.length > 0 && !isProvisionalDefaultGlobal) {
        varField.setValue(globals[0].getId());
    } else {
        const fallbackLocal = varMap.getVariable(defaultName, localType)
            || varMap.createVariable(defaultName, localType);
        varField.setValue(fallbackLocal.getId());
    }

    if (isProvisionalDefaultGlobal && createdTempVarId) {
        const uses = (block.workspace as any).getVariableUsesById?.(createdTempVarId) || [];
        if (uses.length === 0) {
            const tempVar = varMap.getVariableById(createdTempVarId);
            if (tempVar) {
                varMap.deleteVariable(tempVar);
            }
        }
    }
}

/**
 * Registers a workspace listener that reconciles variable blocks when a drag completes (on drop).
 */
export function registerVariableDropListener(workspace: Blockly.WorkspaceSvg | null | undefined): void {
    if (!workspace || workspace.isFlyout) return;
    const wsAny = workspace as any;
    if (wsAny.__pxtVarDropListenerRegistered) return;
    wsAny.__pxtVarDropListenerRegistered = true;

    workspace.addChangeListener((e: Blockly.Events.Abstract) => {
        if (e.type !== Blockly.Events.BLOCK_DRAG) return;
        const dragEv = e as Blockly.Events.BlockDrag;
        if (dragEv.isStart || !dragEv.blockId) return;

        // Defer until Blockly's BlockDragStrategy.endDrag() finishes applyConnections().
        queueMicrotask(() => {
            const rootBlock = workspace.getBlockById(dragEv.blockId);
            if (!rootBlock || rootBlock.isDisposed?.()) return;

            const existingGroup = Blockly.Events.getGroup();
            if (!existingGroup && dragEv.group) {
                Blockly.Events.setGroup(dragEv.group);
            }
            try {
                const descendants = rootBlock.getDescendants(false) || [rootBlock];
                for (const blk of descendants) {
                    reconcileVariableBlockOnDrop(blk);
                }
            } finally {
                Blockly.Events.setGroup(existingGroup);
            }
        });
    });
}

/**
 * Migrates untyped (`""`) variables created by decompilation or legacy XML into
 * per-definition `local_<defId>` variables (or `global` if outside any definition).
 */
export function migrateUntypedVariablesToScoped(workspace: Blockly.WorkspaceSvg | null | undefined): void {
    if (!workspace || workspace.isFlyout) return;
    if (pxt.appTarget?.runtime?.localVariablesOnly === false) return;

    const varMap = workspace.getVariableMap();
    if (!varMap) return;

    const wasEnabled = Blockly.Events.isEnabled();
    if (wasEnabled) Blockly.Events.disable();
    try {
        for (const block of workspace.getAllBlocks(false)) {
            if (!block || block.isDisposed?.()) continue;
            if (VARIABLE_BLOCK_TYPES.indexOf(block.type) === -1) continue;

            const varField = block.getField("VAR") as Blockly.FieldVariable | null;
            if (!varField) continue;

            const currentVar = varField.getVariable();
            if (!currentVar) continue;
            const currentType = currentVar.getType();
            if (currentType !== "" && currentType.indexOf(LOCAL_VARIABLE_TYPE_PREFIX) !== 0) continue;

            const name = currentVar.getName();
            const ownerDef = getTopLevelDefinitionForBlock(block);
            const targetType = ownerDef ? getLocalVariableType(ownerDef.id) : GLOBAL_VARIABLE_TYPE;
            if (currentType === targetType) continue;

            const scopedVar = varMap.getVariable(name, targetType) || varMap.createVariable(name, targetType);
            varField.setValue(scopedVar.getId());
        }

        const validLocalTypes = new Set<string>();
        for (const topBlock of workspace.getTopBlocks(false)) {
            const def = getTopLevelDefinitionForBlock(topBlock);
            if (def) validLocalTypes.add(getLocalVariableType(def.id));
        }

        for (const v of varMap.getAllVariables()) {
            const vType = v.getType();
            const isStaleLocal = vType.indexOf(LOCAL_VARIABLE_TYPE_PREFIX) === 0 && !validLocalTypes.has(vType);
            if (vType === "" || isStaleLocal) {
                const uses = (workspace as any).getVariableUsesById?.(v.getId()) || [];
                if (uses.length === 0) {
                    varMap.deleteVariable(v);
                }
            }
        }
    } finally {
        if (wasEnabled) Blockly.Events.enable();
    }
}

/**
 * Registers the top-level `global_definition` block for defining global variables.
 */
export function initGlobals(): void {
    const msg = Blockly.Msg;
    const defaultVar = msg.VARIABLES_DEFAULT_NAME || lf("{id:var}item");

    const globalDefId = GLOBAL_DEFINITION_BLOCK_TYPE;
    const globalDefMeta = pxt.blocks.getBlockDefinition(globalDefId);
    const setMsg = (globalDefMeta && globalDefMeta.block && globalDefMeta.block["GLOBAL_DEFINITION"])
        || msg.VARIABLES_SET
        || lf("set %1 to %2");

    Blockly.Blocks[globalDefId] = {
        init: function (this: Blockly.BlockSvg) {
            this.jsonInit({
                "type": GLOBAL_DEFINITION_BLOCK_TYPE,
                "message0": setMsg,
                "args0": [
                    {
                        "type": "field_variable",
                        "name": "VAR",
                        "variable": defaultVar,
                        "variableTypes": [GLOBAL_VARIABLE_TYPE],
                        "defaultType": GLOBAL_VARIABLE_TYPE
                    },
                    {
                        "type": "input_value",
                        "name": "VALUE",
                        "ariaLabelText": lf("value to set")
                    }
                ],
                "inputsInline": true,
                "style": "variable_blocks",
                "tooltip": "%{BKY_VARIABLES_SET_TOOLTIP}",
                "helpUrl": "%{BKY_VARIABLES_SET_HELPURL}"
            });
            (this as any).hat = getDefsHat();

            if (globalDefMeta) {
                setBuiltinHelpInfo(this, globalDefId);
            }
            const varColor = pxt.toolbox.getNamespaceColor("variables");
            if (varColor) {
                this.setColour(varColor);
            }
        },
        customContextMenu: function (this: Blockly.BlockSvg, options: any[]) {
            if (!(this.workspace?.options?.readOnly) && !this.isInFlyout) {
                const varField = this.getField("VAR");
                if (!varField) return;
                const name = varField.getText();
                const varId = varField.getValue();
                const option: any = {
                    enabled: this.workspace.remainingCapacity() > 0,
                    text: lf("Create 'get {0}'", name)
                };
                const xmlField = Blockly.utils.xml.createElement("field");
                xmlField.textContent = name;
                xmlField.setAttribute("name", "VAR");
                if (varId) xmlField.setAttribute("id", varId);
                xmlField.setAttribute("variabletype", GLOBAL_VARIABLE_TYPE);
                const xmlBlock = Blockly.utils.xml.createElement("block");
                xmlBlock.setAttribute("type", "variables_get");
                xmlBlock.appendChild(xmlField);
                option.callback = Blockly.ContextMenu.callbackFactory(this, xmlBlock);
                options.push(option);
            }
        }
    };
}

function findConflictingVariable(
    workspace: Blockly.Workspace,
    name: string,
    targetType: string
): Blockly.IVariableModel<Blockly.IVariableState> | null {
    const varMap = workspace.getVariableMap();
    if (!varMap) return null;

    if (targetType === GLOBAL_VARIABLE_TYPE) {
        for (const v of varMap.getAllVariables()) {
            if (Blockly.Names.equals(v.getName(), name)) {
                return v;
            }
        }
        return null;
    }

    // Local variable for a specific definition: conflicts only with the same local scope, globals, constants, or legacy "".
    const sameLocal = varMap.getVariable(name, targetType);
    if (sameLocal) return sameLocal;
    const legacy = varMap.getVariable(name, "");
    if (legacy) return legacy;
    const globalVar = varMap.getVariable(name, GLOBAL_VARIABLE_TYPE);
    if (globalVar) return globalVar;
    const constVar = varMap.getVariable(name, CONSTANT_VARIABLE_TYPE);
    if (constVar) return constVar;
    return null;
}

/**
 * Opens the variable creation prompt with a `"use as global variable"` toggle.
 * - If a definition/top-level block is selected, defaults to local (`isGlobal = false`, unless `forceDefaultGlobal` is true).
 * - If no definition is selected, locks the toggle to global (`isGlobal = true`) and displays an explanatory notice.
 */
export function promptCreateVariableWithGlobalToggle(
    workspace: Blockly.WorkspaceSvg,
    onCreated?: (name?: string, isGlobal?: boolean, createdVarId?: string) => void,
    forceDefaultGlobal: boolean = false,
    ownerBlock?: Blockly.Block | null
): void {
    if (!workspace) return;
    const ownerDef = (ownerBlock ? getTopLevelDefinitionForBlock(ownerBlock) : null)
        || getSelectedTopLevelDefinition(workspace);
    const canCreateLocal = !!ownerDef;
    let isGlobal = canCreateLocal ? !!forceDefaultGlobal : true;

    const ask = (defaultText: string) => {
        const title = pxt.Util.rlf("New variable name:");
        external.prompt(
            title,
            defaultText,
            (rawName: string | null) => {
                if (!rawName) {
                    if (onCreated) onCreated(undefined, isGlobal);
                    return;
                }
                const normalized = rawName.replace(/[\s\xa0]+/g, " ").trim();
                if (!normalized || normalized === Blockly.Msg.RENAME_VARIABLE || normalized === Blockly.Msg.NEW_VARIABLE) {
                    if (onCreated) onCreated(undefined, isGlobal);
                    return;
                }
                const effectiveGlobal = canCreateLocal ? isGlobal : true;
                const targetType = effectiveGlobal ? GLOBAL_VARIABLE_TYPE : getLocalVariableType(ownerDef!.id);
                const existing = findConflictingVariable(workspace, normalized, targetType);
                if (existing) {
                    const msgText = existing.getType() === targetType
                        ? Blockly.Msg.VARIABLE_ALREADY_EXISTS.replace("%1", existing.getName())
                        : Blockly.Msg.VARIABLE_ALREADY_EXISTS_FOR_ANOTHER_TYPE
                            .replace("%1", existing.getName())
                            .replace("%2", existing.getType() || "local");
                    Blockly.dialog.alert(msgText, () => ask(normalized));
                    return;
                }
                const created = workspace.getVariableMap().createVariable(normalized, targetType);
                if (onCreated) onCreated(normalized, effectiveGlobal, created.getId());
            },
            {
                placeholder: "",
                showGlobalToggle: true,
                initialGlobal: isGlobal,
                disableGlobalToggle: !canCreateLocal,
                globalToggleNotice: canCreateLocal
                    ? undefined
                    : pxt.Util.rlf("Select a definition block to create a local variable."),
                onGlobalChange: (val: boolean) => {
                    if (canCreateLocal) {
                        isGlobal = val;
                    }
                }
            }
        );
    };

    ask("");
}

/**
 * Returns local variables belonging to the currently selected top-level definition on `workspace`
 * (or empty array if no definition is selected).
 */
export function getLocalVariablesForSelectedDefinition(workspace: Blockly.WorkspaceSvg): Blockly.IVariableModel<Blockly.IVariableState>[] {
    const selectedDef = getSelectedTopLevelDefinition(workspace);
    if (!selectedDef) {
        return [];
    }
    const varMap = workspace.getVariableMap();
    const scoped = varMap.getVariablesOfType(getLocalVariableType(selectedDef.id)).slice();
    return scoped;
}

/**
 * Generates the Local variables flyout group (`Your Local Variables`, `variables_set`,
 * `variables_change`, and `variables_get`) for the currently selected definition block.
 */
export function createLocalVariablesFlyoutBlocks(workspace: Blockly.WorkspaceSvg): HTMLElement[] {
    const localList = getLocalVariablesForSelectedDefinition(workspace);
    if (localList.length === 0) {
        return [];
    }

    const xmlList: HTMLElement[] = [];
    const mostRecentLocal = localList[localList.length - 1];
    localList.sort(Blockly.Variables.compareByName);

    xmlList.push(createFlyoutGroupLabel(pxt.Util.rlf("Your Local Variables")));

    if (Blockly.Blocks["variables_set"]) {
        const setBlock = mkVariableFieldBlock(
            "variables_set",
            mostRecentLocal.getId(),
            mostRecentLocal.getType(),
            mostRecentLocal.getName(),
            false
        );
        setBlock.setAttribute("gap", Blockly.Blocks["variables_change"] ? "8" : "24");
        const value = Blockly.utils.xml.createElement("value");
        value.setAttribute("name", "VALUE");
        const shadow = Blockly.utils.xml.createElement("shadow");
        shadow.setAttribute("type", "math_number");
        const field = Blockly.utils.xml.createElement("field");
        field.setAttribute("name", "NUM");
        field.appendChild(document.createTextNode("0"));
        shadow.appendChild(field);
        value.appendChild(shadow);
        setBlock.appendChild(value);
        xmlList.push(setBlock);
    }

    if (Blockly.Blocks["variables_change"]) {
        const changeBlock = mkVariableFieldBlock(
            "variables_change",
            mostRecentLocal.getId(),
            mostRecentLocal.getType(),
            mostRecentLocal.getName(),
            false
        );
        changeBlock.setAttribute("gap", "20");
        const value = Blockly.utils.xml.createElement("value");
        value.setAttribute("name", "VALUE");
        const shadow = Blockly.utils.xml.createElement("shadow");
        shadow.setAttribute("type", "math_number");
        const field = Blockly.utils.xml.createElement("field");
        field.setAttribute("name", "NUM");
        field.appendChild(document.createTextNode("1"));
        shadow.appendChild(field);
        value.appendChild(shadow);
        changeBlock.appendChild(value);
        xmlList.push(changeBlock);
    }

    for (let i = 0; i < localList.length; i++) {
        const localVar = localList[i];
        if (Blockly.Blocks["variables_get"]) {
            const block = mkVariableFieldBlock(
                "variables_get",
                localVar.getId(),
                localVar.getType(),
                localVar.getName(),
                false
            );
            block.setAttribute("gap", "8");
            xmlList.push(block);
        }
    }

    if (xmlList.length > 0) {
        xmlList[xmlList.length - 1].setAttribute("gap", "24");
    }

    return xmlList;
}

/**
 * Generates the Globals flyout group (`Your Globals`, `global_definition`, `variables_set` with global default,
 * `variables_change`, and `variables_get` blocks) for the Variables toolbox category.
 */
export function createGlobalsFlyoutBlocks(workspace: Blockly.WorkspaceSvg): HTMLElement[] {
    const globalModelList = workspace.getVariableMap().getVariablesOfType(GLOBAL_VARIABLE_TYPE).slice();
    if (globalModelList.length === 0) {
        return [];
    }

    const xmlList: HTMLElement[] = [];
    const mostRecentGlobal = globalModelList[globalModelList.length - 1];

    xmlList.push(createFlyoutGroupLabel(pxt.Util.rlf("Your Globals")));

    if (Blockly.Blocks[GLOBAL_DEFINITION_BLOCK_TYPE]) {
        const defBlock = mkVariableFieldBlock(
            GLOBAL_DEFINITION_BLOCK_TYPE,
            mostRecentGlobal.getId(),
            GLOBAL_VARIABLE_TYPE,
            mostRecentGlobal.getName(),
            false
        );
        defBlock.setAttribute("gap", "8");
        const value = Blockly.utils.xml.createElement("value");
        value.setAttribute("name", "VALUE");
        const shadow = Blockly.utils.xml.createElement("shadow");
        shadow.setAttribute("type", "math_number");
        const field = Blockly.utils.xml.createElement("field");
        field.setAttribute("name", "NUM");
        field.appendChild(document.createTextNode("0"));
        shadow.appendChild(field);
        value.appendChild(shadow);
        defBlock.appendChild(value);
        xmlList.push(defBlock);
    }

    if (Blockly.Blocks["variables_set"]) {
        const setBlock = mkVariableFieldBlock(
            "variables_set",
            mostRecentGlobal.getId(),
            GLOBAL_VARIABLE_TYPE,
            mostRecentGlobal.getName(),
            false
        );
        setBlock.setAttribute("gap", Blockly.Blocks["variables_change"] ? "8" : "24");
        const value = Blockly.utils.xml.createElement("value");
        value.setAttribute("name", "VALUE");
        const shadow = Blockly.utils.xml.createElement("shadow");
        shadow.setAttribute("type", "math_number");
        const field = Blockly.utils.xml.createElement("field");
        field.setAttribute("name", "NUM");
        field.appendChild(document.createTextNode("0"));
        shadow.appendChild(field);
        value.appendChild(shadow);
        setBlock.appendChild(value);
        xmlList.push(setBlock);
    }

    if (Blockly.Blocks["variables_change"]) {
        const changeBlock = mkVariableFieldBlock(
            "variables_change",
            mostRecentGlobal.getId(),
            GLOBAL_VARIABLE_TYPE,
            mostRecentGlobal.getName(),
            false
        );
        changeBlock.setAttribute("gap", "20");
        const value = Blockly.utils.xml.createElement("value");
        value.setAttribute("name", "VALUE");
        const shadow = Blockly.utils.xml.createElement("shadow");
        shadow.setAttribute("type", "math_number");
        const field = Blockly.utils.xml.createElement("field");
        field.setAttribute("name", "NUM");
        field.appendChild(document.createTextNode("1"));
        shadow.appendChild(field);
        value.appendChild(shadow);
        changeBlock.appendChild(value);
        xmlList.push(changeBlock);
    }

    globalModelList.sort(Blockly.Variables.compareByName);
    for (let i = 0; i < globalModelList.length; i++) {
        const gVar = globalModelList[i];
        if (Blockly.Blocks["variables_get"]) {
            const block = mkVariableFieldBlock(
                "variables_get",
                gVar.getId(),
                GLOBAL_VARIABLE_TYPE,
                gVar.getName(),
                false
            );
            block.setAttribute("gap", "8");
            xmlList.push(block);
        }
    }

    if (xmlList.length > 0) {
        xmlList[xmlList.length - 1].setAttribute("gap", "24");
    }

    return xmlList;
}

/**
 * Compiles a top-level `global_definition` block into a TypeScript `let <name> = <expr>` statement.
 */
export function compileGlobalDefinition(
    e: Environment,
    b: Blockly.Block,
    comments: string[],
    compileExprFn: (e: Environment, b: Blockly.Block, comments: string[]) => pxt.blocks.JsNode
): pxt.blocks.JsNode {
    const bExpr = getInputTargetBlock(e, b, "VALUE");
    const binding: VarInfo = lookup(e, b, b.getField("VAR").getText());
    const expr = compileExprFn(e, bExpr, comments);

    binding.isAssigned = true;
    binding.alreadyDeclared = BlockDeclarationType.Assigned;

    let bindString = `let ${binding.escapedName} = `;
    const declaredType = getConcreteType(binding.type);
    if (declaredType) {
        const expressionType = getConcreteType(returnType(e, bExpr));
        if (declaredType.type !== expressionType.type) {
            bindString = `let ${binding.escapedName}: ${declaredType.type} = `;
        }
    }

    return pxt.blocks.mkStmt(pxt.blocks.mkText(bindString), expr);
}
