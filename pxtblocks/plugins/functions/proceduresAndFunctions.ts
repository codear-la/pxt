import * as Blockly from "blockly";
import { CommonFunctionBlock } from "./commonFunctionMixin";
import {
    FUNCTION_CALL_BLOCK_TYPE,
    FUNCTION_CALL_OUTPUT_BLOCK_TYPE,
    FUNCTION_DECLARATION_BLOCK_TYPE,
    FUNCTION_DEFINITION_BLOCK_TYPE,
} from "./constants";
import { FunctionManager } from "./functionManager";
import { newFunctionMutation } from "./blocks/functionDeclarationBlock";
import { getAllFunctionDefinitionBlocks, getDefinition } from "./utils";
import { FieldImageNoText } from "../../fields/field_imagenotext";
import { getDefsHat } from "../renderer/constants";

export const FUNCTION_RETURN_INPUT_NAME = "RETURN_VALUE";
export const FUNCTION_STACK_ROW_BREAK_NAME = "STACK_ROW_BREAK";

export interface ProcedureOrFunctionBlock extends CommonFunctionBlock {
    __isProcedure?: boolean;
    hasStack_?: boolean;
    hat?: string;
}

const FALLBACK_ADD_IMAGE_DATAURI =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
        `<circle cx="12" cy="12" r="10.5" fill="#43A047" stroke="#FFFFFF" stroke-width="2"/>` +
        `<line x1="12" y1="7" x2="12" y2="17" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>` +
        `<line x1="7" y1="12" x2="17" y2="12" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>` +
        `</svg>`
    );

const FALLBACK_REMOVE_IMAGE_DATAURI =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
        `<circle cx="12" cy="12" r="10.5" fill="#E53935" stroke="#FFFFFF" stroke-width="2"/>` +
        `<line x1="7" y1="12" x2="17" y2="12" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>` +
        `</svg>`
    );

/**
 * Checks whether standard separation between void procedures and value-returning functions is enabled.
 * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.separateProceduresAndFunctions: false`.
 */
export function isSeparateProceduresAndFunctionsEnabled(): boolean {
    return !(pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.separateProceduresAndFunctions === false);
}

/**
 * Checks whether a `function_definition` or `function_declaration` block represents a value-returning function.
 */
export function isFunctionWithReturn(defBlock: Blockly.Block | null | undefined): boolean {
    if (!defBlock) return false;
    const b = defBlock as ProcedureOrFunctionBlock;
    if (b.__isProcedure !== undefined) {
        return !b.__isProcedure;
    }
    if (typeof b.getInput === "function" && b.getInput(FUNCTION_RETURN_INPUT_NAME)) {
        return true;
    }
    if (typeof b.getDescendants === "function") {
        const descendants = b.getDescendants(false) || [];
        for (let i = 0; i < descendants.length; i++) {
            const d = descendants[i];
            if (d && d.type === "function_return" && d.getInput && d.getInput(FUNCTION_RETURN_INPUT_NAME)) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Checks whether a `function_definition` or `function_declaration` block represents a void procedure.
 */
export function isProcedureBlock(block: Blockly.Block | null | undefined): boolean {
    if (!block) return false;
    return !isFunctionWithReturn(block);
}

/**
 * Returns the localized header label ("on calling the procedure" vs "on calling the function")
 * for a definition/declaration block.
 */
export function getFunctionOrProcedureTitle(block: Blockly.Block): string {
    return isProcedureBlock(block)
        ? pxt.Util.rlf("on calling the procedure")
        : pxt.Util.rlf("on calling the function");
}

function resolveReturnExpressionCheck(
    expr: Blockly.Block | null | undefined,
    visited: Set<string>
): string[] | null {
    if (!expr) return null;
    if (expr.type === FUNCTION_CALL_OUTPUT_BLOCK_TYPE) {
        return getFunctionCallReturnCheck(expr, visited);
    }
    if (expr.type === "controls_if_expr") {
        const thenTarget = expr.getInput("THEN")?.connection?.targetBlock();
        const elseTarget = expr.getInput("ELSE")?.connection?.targetBlock();
        const thenCheck = resolveReturnExpressionCheck(thenTarget, visited);
        const elseCheck = resolveReturnExpressionCheck(elseTarget, visited);
        if (thenCheck && elseCheck) {
            return thenCheck[0] === elseCheck[0] ? thenCheck : null;
        }
        return thenCheck || elseCheck;
    }
    const check = expr.outputConnection?.getCheck();
    return check && check.length > 0 ? check : null;
}

/**
 * Infers the Blockly connection check (e.g. `["Boolean"]`, `["Number"]`, `["String"]`, `["Array"]`)
 * for a value-returning `function_definition` block based on its return expressions.
 * Returns `null` when the return type is untyped or ambiguous (`otherTypeShape` / default).
 */
export function getFunctionDefinitionReturnCheck(
    defBlock: Blockly.Block | null | undefined,
    visited: Set<string> = new Set<string>()
): string[] | null {
    if (!defBlock || defBlock.type !== FUNCTION_DEFINITION_BLOCK_TYPE || isProcedureBlock(defBlock)) {
        return null;
    }
    const fnName = (defBlock as CommonFunctionBlock).getName?.();
    if (fnName) {
        if (visited.has(fnName)) return null;
        visited.add(fnName);
    }

    const checks: (string[] | null)[] = [];
    let hasInnerReturn = false;

    if (typeof defBlock.getDescendants === "function") {
        for (const child of defBlock.getDescendants(false)) {
            if (child && child.type === "function_return") {
                hasInnerReturn = true;
                const innerTarget = child.getInput(FUNCTION_RETURN_INPUT_NAME)?.connection?.targetBlock();
                checks.push(resolveReturnExpressionCheck(innerTarget, visited));
            }
        }
    }

    const retTarget = defBlock.getInput(FUNCTION_RETURN_INPUT_NAME)?.connection?.targetBlock();
    if (retTarget) {
        const isDefaultUnreachableShadow = hasInnerReturn
            && typeof retTarget.isShadow === "function"
            && retTarget.isShadow()
            && retTarget.type === "math_number"
            && retTarget.getFieldValue("NUM") == "0";
        if (!isDefaultUnreachableShadow) {
            checks.push(resolveReturnExpressionCheck(retTarget, visited));
        }
    }

    let unified: string[] | null = null;
    for (const c of checks) {
        if (!c || c.length === 0) {
            return null;
        }
        if (!unified) {
            unified = c;
        } else if (unified[0] !== c[0]) {
            return null;
        }
    }
    return unified;
}

/**
 * Resolves the Blockly connection check for a `function_call_output` block by looking up
 * its matching `function_definition` on the workspace (or parent workspace when in a flyout).
 */
export function getFunctionCallReturnCheck(
    callBlock: Blockly.Block | null | undefined,
    visited: Set<string> = new Set<string>()
): string[] | null {
    if (!callBlock || callBlock.type !== FUNCTION_CALL_OUTPUT_BLOCK_TYPE) {
        return null;
    }
    const name = (callBlock as CommonFunctionBlock).getName?.()
        || callBlock.getField("function_name")?.getText?.()
        || "";
    if (!name || !callBlock.workspace) return null;

    const ws = callBlock.workspace as Blockly.WorkspaceSvg;
    const searchWs = (ws.isFlyout && ws.targetWorkspace) ? ws.targetWorkspace : ws;
    const def = getDefinition(name, searchWs);
    if (!def) return null;
    return getFunctionDefinitionReturnCheck(def, visited);
}

function isDefinitionOrDeclarationBlock(block: Blockly.Block | null | undefined): boolean {
    return !!block && (
        block.type === FUNCTION_DEFINITION_BLOCK_TYPE
        || block.type === FUNCTION_DECLARATION_BLOCK_TYPE
    );
}

/**
 * Updates the `function_title` field and clears the cap hat when procedure/function separation is active.
 */
export function updateFunctionBlockTitle(block: Blockly.Block): void {
    if (!isDefinitionOrDeclarationBlock(block) || !isSeparateProceduresAndFunctionsEnabled()) return;
    const b = block as ProcedureOrFunctionBlock;
    const hat = getDefsHat();
    b.hat = hat;
    if ((b as any).style) {
        (b as any).style = { ...(b as any).style, hat };
    }
    const titleField = b.getField("function_title");
    if (titleField) {
        titleField.setValue(getFunctionOrProcedureTitle(b));
    }
}

/**
 * Returns the localized dialog title ("Edit Procedure" vs "Edit Function") for `CreateFunctionDialog`.
 */
export function getCreateFunctionDialogHeader(
    initialMutation?: Element | null,
    mainWorkspace?: Blockly.Workspace | null
): string {
    if (!isSeparateProceduresAndFunctionsEnabled()) {
        return lf("Edit Function");
    }

    let isProc = false;
    if (initialMutation && initialMutation.hasAttribute("isprocedure")) {
        isProc = initialMutation.getAttribute("isprocedure") === "true";
    } else if (initialMutation && mainWorkspace) {
        const fnName = initialMutation.getAttribute("name");
        const fnId = initialMutation.getAttribute("functionid");
        const defs = getAllFunctionDefinitionBlocks(mainWorkspace);
        for (const def of defs) {
            if ((fnId && def.getFunctionId() === fnId) || (fnName && def.getName() === fnName)) {
                isProc = isProcedureBlock(def);
                break;
            }
        }
    }

    return isProc
        ? pxt.Util.rlf("{id:dialog}Edit Procedure")
        : pxt.Util.rlf("{id:dialog}Edit Function");
}

function getReturnLabel(): string {
    return pxt.Util.rlf("return") || "return";
}

function isFunctionStackEmpty(block: Blockly.Block): boolean {
    const stackInput = block.getInput("STACK");
    if (!stackInput || !stackInput.connection) return true;
    const target = stackInput.connection.targetBlock();
    if (!target) return true;
    if (target.isInsertionMarker()) return true;
    return false;
}

function appendRowBreak(block: Blockly.Block, name: string): Blockly.Input {
    if (typeof (block as any).appendEndRowInput === "function") {
        return (block as any).appendEndRowInput(name);
    }
    const dummy = block.appendDummyInput(name);
    (dummy as any).endRow = true;
    (dummy as any).isRowBreak = true;
    return dummy;
}

function mutationString(block: CommonFunctionBlock): string {
    const dom = block.mutationToDom();
    return dom ? Blockly.Xml.domToText(dom) : "";
}

function fireMutationChange(block: Blockly.Block, pre: string, post: string): void {
    if (pre !== post) {
        Blockly.Events.fire(new Blockly.Events.BlockChange(block, "mutation", null, pre, post));
    }
}

/**
 * Configures the default `0` number shadow template on a function's `RETURN_VALUE` socket once.
 */
export function setupReturnShadow(retInput: Blockly.Input, workspace: Blockly.Workspace): void {
    if (!retInput || !retInput.connection || !workspace) return;
    const conn = retInput.connection as any;
    if (conn.__pxtReturnShadowInitialized) {
        return;
    }
    conn.__pxtReturnShadowInitialized = true;

    const shadowXml = '<shadow type="math_number"><field name="NUM">0</field></shadow>';
    const shadowDom = Blockly.utils.xml.textToDom(shadowXml);

    conn.setShadowDom(shadowDom);
    if (typeof conn.setShadowState === "function") {
        conn.setShadowState({
            type: "math_number",
            fields: { NUM: 0 }
        });
    }

    if (!conn.targetBlock()) {
        if (typeof conn.respawnShadow_ === "function") {
            conn.respawnShadow_();
        } else {
            const eventsEnabled = Blockly.Events.isEnabled();
            if (eventsEnabled) Blockly.Events.disable();
            try {
                const shadowBlock = Blockly.Xml.domToBlock(shadowDom, workspace);
                if (shadowBlock && shadowBlock.outputConnection) {
                    shadowBlock.setShadow(true);
                    conn.connect(shadowBlock.outputConnection);
                }
            } finally {
                if (eventsEnabled) Blockly.Events.enable();
            }
        }
    }
}

/**
 * Synchronizes the integrated `RETURN_VALUE` bottom shelf and `(+)` / `(-)` stack mutator on
 * `function_definition` and `function_declaration` blocks when procedure/function separation is enabled.
 */
export function syncFunctionReturnInput(block: Blockly.Block): void {
    if (!isDefinitionOrDeclarationBlock(block) || !isSeparateProceduresAndFunctionsEnabled()) return;
    const b = block as ProcedureOrFunctionBlock;
    updateFunctionBlockTitle(b);

    const isProc = isProcedureBlock(b);
    const existingReturnInput = b.getInput(FUNCTION_RETURN_INPUT_NAME);

    if (isProc) {
        if (existingReturnInput) {
            b.removeInput(FUNCTION_RETURN_INPUT_NAME, true);
        }
        if (b.getInput(FUNCTION_STACK_ROW_BREAK_NAME)) {
            b.removeInput(FUNCTION_STACK_ROW_BREAK_NAME, true);
        }
        if (!b.getInput("STACK")) {
            b.setStatements_(true);
        }
        return;
    }

    try {
        Blockly.Extensions.apply("inline-svgs", b, false);
    } catch (_e) {
        // Fallback SVG data URIs used if inline-svgs extension is unavailable
    }

    if (b.type === FUNCTION_DECLARATION_BLOCK_TYPE) {
        b.hasStack_ = false;
    } else if (b.hasStack_ === undefined) {
        const stackInp = b.getInput("STACK");
        const hasTarget = !!(stackInp && stackInp.connection && stackInp.connection.targetBlock());
        b.hasStack_ = hasTarget;
    }

    const hasStack = !!b.hasStack_;
    const stackInput = b.getInput("STACK");

    if (hasStack) {
        if (!stackInput) {
            b.setStatements_(true);
        }
        if (b.getInput(FUNCTION_STACK_ROW_BREAK_NAME)) {
            b.removeInput(FUNCTION_STACK_ROW_BREAK_NAME, true);
        }
    } else {
        if (stackInput) {
            const target = stackInput.connection && stackInput.connection.targetBlock();
            if (target) {
                if (b.type === FUNCTION_DECLARATION_BLOCK_TYPE) {
                    const eventsEnabled = Blockly.Events.isEnabled();
                    if (eventsEnabled) Blockly.Events.disable();
                    try {
                        target.dispose(false);
                    } finally {
                        if (eventsEnabled) Blockly.Events.enable();
                    }
                } else {
                    target.unplug(true);
                }
            }
            b.setStatements_(false);
        }
        const existingBreak = b.getInput(FUNCTION_STACK_ROW_BREAK_NAME);
        const endRowType = Blockly.inputs?.inputTypes?.END_ROW ?? 7;
        if (!existingBreak || (typeof (b as any).appendEndRowInput === "function" && existingBreak.type !== endRowType)) {
            if (existingBreak) {
                b.removeInput(FUNCTION_STACK_ROW_BREAK_NAME, true);
            }
            appendRowBreak(b, FUNCTION_STACK_ROW_BREAK_NAME);
        }
    }

    let retInput = b.getInput(FUNCTION_RETURN_INPUT_NAME);
    if (!retInput) {
        retInput = b.appendValueInput(FUNCTION_RETURN_INPUT_NAME);
    }

    if (b.getInput("function_collapse")) {
        b.moveInputBefore("function_collapse", hasStack ? "STACK" : FUNCTION_STACK_ROW_BREAK_NAME);
    }
    if (hasStack) {
        b.moveInputBefore("STACK", FUNCTION_RETURN_INPUT_NAME);
    } else {
        b.moveInputBefore(FUNCTION_STACK_ROW_BREAK_NAME, FUNCTION_RETURN_INPUT_NAME);
    }
    b.moveInputBefore(FUNCTION_RETURN_INPUT_NAME, null);

    let targetButton: "plus" | "minus" | "none" = "none";
    if (b.type !== FUNCTION_DECLARATION_BLOCK_TYPE) {
        if (!hasStack) {
            targetButton = "plus";
        } else {
            targetButton = isFunctionStackEmpty(b) ? "minus" : "none";
        }
    }

    const retInputAny = retInput as any;
    const returnLabel = getReturnLabel();
    if (
        retInputAny.__pxtButtonType !== targetButton
        || retInputAny.__pxtReturnLabel !== returnLabel
        || !retInput.fieldRow
        || retInput.fieldRow.length === 0
    ) {
        retInputAny.__pxtButtonType = targetButton;
        retInputAny.__pxtReturnLabel = returnLabel;

        while (retInput.fieldRow.length > 0) {
            const f = retInput.fieldRow.pop();
            if (f && typeof f.dispose === "function") {
                f.dispose();
            }
        }

        const addBtnUri = (b as any).ADD_IMAGE_DATAURI || FALLBACK_ADD_IMAGE_DATAURI;
        const remBtnUri = (b as any).REMOVE_IMAGE_DATAURI || FALLBACK_REMOVE_IMAGE_DATAURI;

        if (targetButton === "plus") {
            const plusBtn = new FieldImageNoText(addBtnUri, 24, 24, lf("Add code"), () => {
                const oldMut = mutationString(b);
                b.hasStack_ = true;
                const preMut = mutationString(b);
                fireMutationChange(b, oldMut, preMut);
                syncFunctionReturnInput(b);
                const postMut = mutationString(b);
                fireMutationChange(b, preMut, postMut);
            }, false);
            retInput.appendField(plusBtn, "MUTATOR_BTN");
        } else if (targetButton === "minus") {
            const minusBtn = new FieldImageNoText(remBtnUri, 24, 24, lf("Remove code"), () => {
                const oldMut = mutationString(b);
                b.hasStack_ = false;
                const preMut = mutationString(b);
                fireMutationChange(b, oldMut, preMut);
                syncFunctionReturnInput(b);
                const postMut = mutationString(b);
                fireMutationChange(b, preMut, postMut);
            }, false);
            retInput.appendField(minusBtn, "MUTATOR_BTN");
        }

        retInput.appendField(returnLabel, "RETURN_LABEL");

        if (b.rendered && b instanceof Blockly.BlockSvg) {
            b.queueRender();
        }
    }

    if (b.workspace && retInput.connection && !(retInput.connection as any).__pxtReturnShadowInitialized) {
        setupReturnShadow(retInput, b.workspace);
    }

    const wsAny = b.workspace as any;
    if (wsAny && typeof wsAny.addChangeListener === "function" && !wsAny.__pxtProcFuncListenerRegistered) {
        wsAny.__pxtProcFuncListenerRegistered = true;
        b.workspace.addChangeListener((e: Blockly.Events.Abstract) => {
            if (!e || (e.type !== Blockly.Events.BLOCK_MOVE && e.type !== Blockly.Events.BLOCK_DELETE && e.type !== Blockly.Events.BLOCK_CHANGE)) {
                return;
            }
            if (!isSeparateProceduresAndFunctionsEnabled()) return;
            const wsBlocks = b.workspace.getAllBlocks(false) || [];
            for (let i = 0; i < wsBlocks.length; i++) {
                const blk = wsBlocks[i];
                if (blk && blk.type === FUNCTION_DEFINITION_BLOCK_TYPE && isFunctionWithReturn(blk)) {
                    const inp = blk.getInput(FUNCTION_RETURN_INPUT_NAME);
                    if (inp && inp.connection) {
                        const target = inp.connection.targetBlock();
                        if (!target) {
                            const shadowXml = '<shadow type="math_number"><field name="NUM">0</field></shadow>';
                            (inp.connection as any).setShadowDom(Blockly.utils.xml.textToDom(shadowXml));
                            if (typeof (inp.connection as any).respawnShadow_ === "function") {
                                (inp.connection as any).respawnShadow_();
                            }
                        } else if (!target.isShadow() && !target.isDeletable()) {
                            target.setDeletable(true);
                        }
                    }
                    syncFunctionReturnInput(blk);
                    if (blk instanceof Blockly.BlockSvg && blk.rendered) {
                        blk.queueRender();
                    }
                } else if (blk && blk.type === FUNCTION_CALL_OUTPUT_BLOCK_TYPE) {
                    if (blk instanceof Blockly.BlockSvg && blk.rendered) {
                        blk.queueRender();
                    }
                }
            }
        });
    }
}

/**
 * Serializes `isprocedure` and `has_stack` onto `<mutation>` when procedure/function separation is enabled.
 */
export function writeProcedureFunctionMutation(block: CommonFunctionBlock, container: Element): void {
    if (!container || !isDefinitionOrDeclarationBlock(block) || !isSeparateProceduresAndFunctionsEnabled()) return;
    const b = block as ProcedureOrFunctionBlock;
    const isProc = isProcedureBlock(b);
    container.setAttribute("isprocedure", isProc ? "true" : "false");
    if (!isProc && b.type === FUNCTION_DEFINITION_BLOCK_TYPE) {
        container.setAttribute("has_stack", b.hasStack_ ? "true" : "false");
    }
}

/**
 * Deserializes `isprocedure` and `has_stack` from `<mutation>` when procedure/function separation is enabled.
 */
export function readProcedureFunctionMutation(block: CommonFunctionBlock, xmlElement: Element): void {
    if (!xmlElement || !isDefinitionOrDeclarationBlock(block) || !isSeparateProceduresAndFunctionsEnabled()) return;
    const b = block as ProcedureOrFunctionBlock;
    if (xmlElement.hasAttribute("isprocedure")) {
        b.__isProcedure = xmlElement.getAttribute("isprocedure") === "true";
    } else if (b.type === FUNCTION_DECLARATION_BLOCK_TYPE) {
        b.__isProcedure = false;
    }

    if (xmlElement.hasAttribute("has_stack")) {
        b.hasStack_ = xmlElement.getAttribute("has_stack") === "true";
    } else if (
        xmlElement.querySelector?.("statement[name='STACK']")
        || xmlElement.parentElement?.querySelector?.(":scope > statement[name='STACK'] > block")
    ) {
        b.hasStack_ = true;
    }
}

/**
 * Locks `function_return` value-toggle mutators when procedure/function separation is enabled
 * so decompiled inner `return` blocks maintain their value socket consistently.
 */
export function configureSeparatedReturnStatementBlock(block: Blockly.Block): void {
    if (!block || !isSeparateProceduresAndFunctionsEnabled()) return;
    if (block.getInput("RETURN_VALUE")) {
        if (block.getInput("0_rem_button")) block.removeInput("0_rem_button", true);
        if (block.getInput("0_add_button")) block.removeInput("0_add_button", true);
    }
}

/**
 * Opens the function editor modal configured specifically to create either a void Procedure (`includeReturn = false`)
 * or a value-returning Function (`includeReturn = true`).
 */
export function openProcedureOrFunctionDialog(
    workspace: Blockly.WorkspaceSvg,
    includeReturn: boolean,
    onCompleted?: () => void
): void {
    if (!workspace) return;
    Blockly.hideChaff();
    if (Blockly.getSelected()) {
        Blockly.getSelected().unselect();
    }

    const mutation = newFunctionMutation(workspace);
    mutation.setAttribute("isprocedure", includeReturn ? "false" : "true");

    FunctionManager.getInstance().editFunctionExternal(mutation, (confirmedMutation: Element) => {
        if (!confirmedMutation) return;
        confirmedMutation.setAttribute("isprocedure", includeReturn ? "false" : "true");
        if (includeReturn) {
            confirmedMutation.setAttribute("has_stack", "false");
        }

        const returnXml = includeReturn
            ? `<value name="${FUNCTION_RETURN_INPUT_NAME}"><shadow type="math_number"><field name="NUM">0</field></shadow></value>`
            : "";

        const blockText =
            `<xml>` +
            `<block type="${FUNCTION_DEFINITION_BLOCK_TYPE}">` +
            Blockly.Xml.domToText(confirmedMutation) +
            returnXml +
            `</block>` +
            `</xml>`;

        const blockDom = Blockly.utils.xml.textToDom(blockText);
        Blockly.Events.setGroup(true);
        const block = Blockly.Xml.domToBlock(blockDom.firstChild as Element, workspace) as ProcedureOrFunctionBlock & Blockly.BlockSvg;
        block.__isProcedure = !includeReturn;
        syncFunctionReturnInput(block);
        block.updateDisplay_();
        syncFunctionReturnInput(block);

        if (workspace.getMetrics) {
            const metrics = workspace.getMetrics();
            const dims = block.getHeightWidth();
            block.moveBy(
                metrics.viewLeft + (metrics.viewWidth / 2) - (dims.width / 2),
                metrics.viewTop + (metrics.viewHeight / 2) - (dims.height / 2)
            );
            block.scheduleSnapAndBump();
        }
        workspace.centerOnBlock(block.id, true);
        Blockly.Events.setGroup(false);

        setTimeout(() => {
            if ((block as any).afterWorkspaceLoad) {
                (block as any).afterWorkspaceLoad();
            }
            syncFunctionReturnInput(block);
            Blockly.getFocusManager().focusNode(block);
        });

        if (onCompleted) {
            onCompleted();
        }
    });
}

function buildCallBlockXml(def: CommonFunctionBlock, callType: string): HTMLElement {
    const block = Blockly.utils.xml.createElement("block") as HTMLElement;
    block.setAttribute("type", callType);
    block.setAttribute("gap", "16");
    const mutation = Blockly.utils.xml.createElement("mutation");
    mutation.setAttribute("name", def.getName());
    block.appendChild(mutation);
    const args = def.getArguments();
    for (let i = 0; i < args.length; i++) {
        const arg = Blockly.utils.xml.createElement("arg");
        arg.setAttribute("name", args[i].name);
        arg.setAttribute("type", args[i].type);
        arg.setAttribute("id", args[i].id);
        mutation.appendChild(arg);
    }
    return block;
}

/**
 * Builds the separated Procedures & Functions flyout (with distinct creation buttons and call blocks,
 * and without `function_return` in the flyout).
 */
export function createSeparatedProceduresAndFunctionsFlyout(
    workspace: Blockly.WorkspaceSvg,
    createHeadingFn: (text: string, color: string, icon: string, iconClass?: string) => HTMLElement,
    createGroupLabelFn: (text: string) => HTMLElement
): Element[] {
    const elems: Element[] = [];

    if (!pxt.appTarget?.appTheme?.hideFlyoutHeadings) {
        elems.push(createHeadingFn(
            lf("Functions"),
            pxt.toolbox.getNamespaceColor("functions"),
            pxt.toolbox.getNamespaceIcon("functions"),
            "blocklyFlyoutIconfunctions"
        ));
    }

    const procBtn = document.createElement("button");
    procBtn.setAttribute("text", pxt.Util.rlf("Make a Procedure..."));
    procBtn.setAttribute("callbackKey", "CREATE_PROCEDURE");
    workspace.registerButtonCallback("CREATE_PROCEDURE", () => {
        openProcedureOrFunctionDialog(workspace, false);
    });
    elems.push(procBtn);

    const allDefs = getAllFunctionDefinitionBlocks(workspace);
    const procedures = allDefs.filter(d => isProcedureBlock(d));
    const functions = allDefs.filter(d => !isProcedureBlock(d));

    if (procedures.length > 0) {
        elems.push(createGroupLabelFn(pxt.Util.rlf("Your Procedures")));
        for (const proc of procedures) {
            elems.push(buildCallBlockXml(proc, FUNCTION_CALL_BLOCK_TYPE));
        }
    }

    const funcBtn = document.createElement("button");
    funcBtn.setAttribute("text", pxt.Util.rlf("Make a Function..."));
    funcBtn.setAttribute("callbackKey", "CREATE_FUNCTION");
    workspace.registerButtonCallback("CREATE_FUNCTION", () => {
        openProcedureOrFunctionDialog(workspace, true);
    });
    elems.push(funcBtn);

    if (functions.length > 0) {
        elems.push(createGroupLabelFn(pxt.Util.rlf("Your Functions")));
        for (const fn of functions) {
            elems.push(buildCallBlockXml(fn, FUNCTION_CALL_OUTPUT_BLOCK_TYPE));
        }
    }

    return elems;
}
