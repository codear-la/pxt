/// <reference path="../../../built/pxtlib.d.ts" />

import * as Blockly from "blockly";
import { InlineSvgsExtensionBlock } from "../functions";
import { getFunctionCallReturnCheck } from "../functions/proceduresAndFunctions";
import { FieldImageNoText } from "../../fields/field_imagenotext";
import { maybeMoveFocusFromButton } from "../../utils";

const EMPTY_SPACER_DATAURI =
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>';

interface InputValueState {
    connection: Blockly.Connection | null;
    shadowValue: string;
}

export interface IfExpressionBlock extends InlineSvgsExtensionBlock {
    elseifCount_: number;
    valueStates_?: InputValueState[];
    condStates_?: InputValueState[];
    elseState_?: InputValueState;
    storeConnections_(removeIndex?: number): void;
    restoreConnections_(): void;
    reconnectInput_(inputName: string, targetConnection: Blockly.Connection | null): void;
    update_(mutateFn: () => void, removeIndex?: number): void;
    updateShape_(): void;
    addBranch_(): void;
    removeBranch_(index: number): void;
}

function createBooleanShadowDom(value: "TRUE" | "FALSE" = "TRUE"): Element {
    const shadow = Blockly.utils.xml.createElement("shadow");
    shadow.setAttribute("type", "logic_boolean");
    const field = Blockly.utils.xml.createElement("field");
    field.setAttribute("name", "BOOL");
    field.textContent = value;
    shadow.appendChild(field);
    return shadow;
}

function createNumberShadowDom(num: number | string): Element {
    const shadow = Blockly.utils.xml.createElement("shadow");
    shadow.setAttribute("type", "math_number");
    const field = Blockly.utils.xml.createElement("field");
    field.setAttribute("name", "NUM");
    field.textContent = String(num);
    shadow.appendChild(field);
    return shadow;
}

function attachInputShadow(input: Blockly.Input, shadowDom: Element, block: Blockly.Block): void {
    if (!input || !input.connection) return;
    input.setShadowDom(shadowDom);

    if (block.workspace && !block.isInsertionMarker?.() && !input.connection.isConnected()) {
        const eventsEnabled = Blockly.Events.isEnabled();
        try {
            if (eventsEnabled) Blockly.Events.disable();
            const shadowBlock = Blockly.Xml.domToBlock(shadowDom, block.workspace);
            if (shadowBlock?.outputConnection) {
                input.connection.connect(shadowBlock.outputConnection);
            }
        } catch {
            // Ignore when workspace rendering is suspended
        } finally {
            if (eventsEnabled) Blockly.Events.enable();
        }
    }
}

function getInputValueState(block: Blockly.Block, inputName: string, defaultVal: string): InputValueState {
    const input = block.getInput(inputName);
    if (!input || !input.connection) {
        return { connection: null, shadowValue: defaultVal };
    }

    const target = input.connection.targetBlock();
    if (target) {
        if (!target.isShadow()) {
            return { connection: input.connection.targetConnection, shadowValue: defaultVal };
        }
        const numVal = target.getFieldValue("NUM");
        if (numVal !== null && numVal !== undefined) {
            return { connection: null, shadowValue: String(numVal) };
        }
        const boolVal = target.getFieldValue("BOOL");
        if (boolVal !== null && boolVal !== undefined) {
            return { connection: null, shadowValue: String(boolVal) };
        }
    }

    const shadowDom = input.getShadowDom() || input.connection.getShadowDom();
    if (shadowDom) {
        for (let i = 0; i < shadowDom.children.length; i++) {
            const child = shadowDom.children[i];
            if (child.nodeName.toLowerCase() === "field" && child.textContent) {
                return { connection: null, shadowValue: child.textContent };
            }
        }
    }

    return { connection: null, shadowValue: defaultVal };
}

function appendRowBreak(block: Blockly.Block): void {
    if (typeof (block as any).appendEndRowInput === "function") {
        (block as any).appendEndRowInput();
    } else {
        const dummy = block.appendDummyInput();
        (dummy as any).endRow = true;
        (dummy as any).isRowBreak = true;
    }
}

function getLabel(key: string, fallback: string): string {
    const def = pxt.blocks?.getBlockDefinition?.("controls_if_expr");
    return def?.block?.[key] || pxt.Util.rlf(fallback);
}

function resolveBranchCheck(
    target: Blockly.Block | null | undefined,
    visited: Set<string>
): string[] | null {
    if (!target) return null;
    if (target.type === "controls_if_expr") {
        return getIfExpressionReturnCheck(target, visited);
    }
    if (target.type === "function_call_output") {
        return getFunctionCallReturnCheck(target);
    }
    const check = target.outputConnection?.getCheck();
    return check && check.length > 0 ? check : null;
}

/**
 * Infers the Blockly connection check for a `controls_if_expr` block when all
 * value branches (`VALUE0..VALUE{N}` and `ELSE`) have the same type.
 * Returns `null` when branches are mixed, empty, or untyped so `shapeFor`
 * falls back to `otherTypeShape`.
 */
export function getIfExpressionReturnCheck(
    block: Blockly.Block | null | undefined,
    visited: Set<string> = new Set<string>()
): string[] | null {
    if (!block || block.type !== "controls_if_expr") return null;
    if (block.id) {
        if (visited.has(block.id)) return null;
        visited.add(block.id);
    }

    const ifBlock = block as IfExpressionBlock;
    const branchNames: string[] = ["VALUE0"];
    const elseifCount = ifBlock.elseifCount_ || 0;
    for (let i = 1; i <= elseifCount; i++) {
        branchNames.push("VALUE" + i);
    }
    branchNames.push("ELSE");

    let unified: string[] | null = null;
    for (const name of branchNames) {
        const input = block.getInput(name);
        if (!input || !input.connection) return null;
        const branchCheck = resolveBranchCheck(input.connection.targetBlock(), visited);
        if (!branchCheck || branchCheck.length === 0) {
            return null;
        }
        if (!unified) {
            unified = branchCheck;
        } else if (unified[0] !== branchCheck[0]) {
            return null;
        }
    }

    return unified;
}

Blockly.Blocks["controls_if_expr"] = {
    init(this: IfExpressionBlock) {
        Blockly.Extensions.apply("inline-svgs", this, false);
        this.elseifCount_ = 0;
        this.setOutput(true);
        this.setColour(pxt.toolbox?.getNamespaceColor?.("logic") || Blockly.Msg.LOGIC_HUE);
        this.setTooltip(() => {
            const def = pxt.blocks?.getBlockDefinition?.("controls_if_expr");
            return (typeof def?.tooltip === "string" && def.tooltip)
                || pxt.Util.lf("Evaluates conditions and returns the corresponding value (ternary expression)");
        });
        this.setInputsInline(true);
        this.updateShape_();
    },

    mutationToDom(this: IfExpressionBlock): Element | null {
        const container = Blockly.utils.xml.createElement("mutation");
        if (this.elseifCount_) {
            container.setAttribute("elseifs", String(this.elseifCount_));
        }
        return container;
    },

    domToMutation(this: IfExpressionBlock, xmlElement: Element): void {
        if (!xmlElement) return;
        this.elseifCount_ = parseInt(
            xmlElement.getAttribute("elseifs") || xmlElement.getAttribute("elseif") || "0",
            10
        ) || 0;
        this.updateShape_();
    },

    saveExtraState(this: IfExpressionBlock): { elseIfCount?: number } | null {
        return this.elseifCount_ ? { elseIfCount: this.elseifCount_ } : null;
    },

    loadExtraState(this: IfExpressionBlock, state: { elseIfCount?: number; elseifs?: number }): void {
        this.elseifCount_ = state?.elseIfCount ?? state?.elseifs ?? 0;
        this.updateShape_();
    },

    storeConnections_(this: IfExpressionBlock, removeIndex?: number): void {
        this.valueStates_ = [];
        this.condStates_ = [];

        this.valueStates_.push(getInputValueState(this, "VALUE0", "1"));
        this.condStates_.push(getInputValueState(this, "COND0", "TRUE"));

        let newIndex = 1;
        for (let i = 1; i <= this.elseifCount_; i++) {
            if (i !== removeIndex) {
                this.valueStates_.push(getInputValueState(this, "VALUE" + i, String(newIndex + 1)));
                this.condStates_.push(getInputValueState(this, "COND" + i, "TRUE"));
                newIndex++;
            }
        }

        this.elseState_ = getInputValueState(this, "ELSE", "0");
    },

    restoreConnections_(this: IfExpressionBlock): void {
        if (!this.valueStates_ || !this.condStates_) return;

        this.reconnectInput_("VALUE0", this.valueStates_[0]?.connection || null);
        this.reconnectInput_("COND0", this.condStates_[0]?.connection || null);

        for (let i = 1; i <= this.elseifCount_; i++) {
            this.reconnectInput_("VALUE" + i, this.valueStates_[i]?.connection || null);
            this.reconnectInput_("COND" + i, this.condStates_[i]?.connection || null);
        }

        this.reconnectInput_("ELSE", this.elseState_?.connection || null);
    },

    reconnectInput_(this: IfExpressionBlock, inputName: string, targetConnection: Blockly.Connection | null): void {
        if (!targetConnection) return;
        const input = this.getInput(inputName);
        if (!input || !input.connection) return;
        const shadow = input.connection.targetBlock();
        try {
            targetConnection.reconnect(this, inputName);
            if (shadow && !shadow.getParent()) {
                shadow.dispose(false);
            }
        } catch {
            // Target block may have been unplugged or disposed
        }
    },

    update_(this: IfExpressionBlock, mutateFn: () => void, removeIndex?: number): void {
        Blockly.Events.setGroup(true);

        this.storeConnections_(removeIndex);
        const oldMutationDom = this.mutationToDom();
        const oldMutation = oldMutationDom ? Blockly.Xml.domToText(oldMutationDom) : null;

        if (mutateFn) mutateFn.call(this);

        this.updateShape_();

        if (this instanceof Blockly.BlockSvg) {
            this.initSvg();
        }

        const group = Blockly.Events.getGroup();
        const newMutationDom = this.mutationToDom();
        const newMutation = newMutationDom ? Blockly.Xml.domToText(newMutationDom) : null;

        if (oldMutation !== newMutation) {
            Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(
                this, "mutation", null, oldMutation, newMutation
            ));
            if (this instanceof Blockly.BlockSvg) {
                const selfSvg = this;
                setTimeout(() => {
                    Blockly.Events.setGroup(group);
                    selfSvg.bumpNeighbours();
                    Blockly.Events.setGroup(false);
                }, Blockly.config.bumpDelay);
            }
        }

        if (this instanceof Blockly.BlockSvg && this.rendered) {
            this.queueRender();
        }

        this.restoreConnections_();
        Blockly.Events.setGroup(false);
    },

    updateShape_(this: IfExpressionBlock): void {
        while (this.inputList && this.inputList.length > 0) {
            const inp = this.inputList[0];
            const target = inp?.connection?.targetBlock?.();
            if (target && target.isShadow()) {
                try {
                    target.dispose(false);
                } catch {
                    // Ignore when workspace rendering is suspended
                }
            }
            this.removeInput(inp.name);
        }

        const chooseLabel = getLabel("CONTROLS_IF_EXPR_CHOOSE", "choose");
        const whenLabel = getLabel("CONTROLS_IF_EXPR_WHEN", "when");
        const otherwiseLabel = getLabel("CONTROLS_IF_EXPR_OTHERWISE", "otherwise");
        const addAlt = getLabel("CONTROLS_IF_EXPR_ADD", "Add condition");
        const removeAlt = getLabel("CONTROLS_IF_EXPR_REMOVE", "Remove condition");

        const val0Shadow = this.valueStates_?.[0]?.shadowValue || "1";
        const cond0Shadow = this.condStates_?.[0]?.shadowValue || "TRUE";

        const val0 = this.appendValueInput("VALUE0");
        val0.appendField(new Blockly.FieldImage(EMPTY_SPACER_DATAURI, 24, 24, ""), "SPACER");
        val0.appendField(chooseLabel);
        attachInputShadow(val0, createNumberShadowDom(val0Shadow), this);

        const cond0 = this.appendValueInput("COND0")
            .setCheck("Boolean")
            .appendField(whenLabel);
        attachInputShadow(cond0, createBooleanShadowDom(cond0Shadow === "FALSE" ? "FALSE" : "TRUE"), this);
        appendRowBreak(this);

        for (let i = 1; i <= this.elseifCount_; i++) {
            const branchIndex = i;
            const valIShadow = this.valueStates_?.[i]?.shadowValue || String(i + 1);
            const condIShadow = this.condStates_?.[i]?.shadowValue || "TRUE";

            const valI = this.appendValueInput("VALUE" + i);
            const minusBtn = new FieldImageNoText(
                this.REMOVE_IMAGE_DATAURI,
                24,
                24,
                removeAlt,
                () => this.removeBranch_(branchIndex),
                false
            );
            valI.appendField(minusBtn, "MINUS" + i);
            valI.appendField(chooseLabel);
            attachInputShadow(valI, createNumberShadowDom(valIShadow), this);

            const condI = this.appendValueInput("COND" + i)
                .setCheck("Boolean")
                .appendField(whenLabel);
            attachInputShadow(condI, createBooleanShadowDom(condIShadow === "FALSE" ? "FALSE" : "TRUE"), this);
            appendRowBreak(this);
        }

        const elseShadow = this.elseState_?.shadowValue || "0";
        const elseVal = this.appendValueInput("ELSE");
        const plusBtn = new FieldImageNoText(
            this.ADD_IMAGE_DATAURI,
            24,
            24,
            addAlt,
            () => this.addBranch_(),
            false
        );
        elseVal.appendField(plusBtn, "PLUS");
        elseVal.appendField(chooseLabel);
        attachInputShadow(elseVal, createNumberShadowDom(elseShadow), this);

        this.appendDummyInput("ELSE_TAIL")
            .appendField(otherwiseLabel);

        this.setInputsInline(true);
    },

    addBranch_(this: IfExpressionBlock): void {
        Blockly.utils.aria.announceDynamicAriaState(pxt.Util.lf("Else if branch added."));
        this.update_(() => {
            this.elseifCount_++;
        });
    },

    removeBranch_(this: IfExpressionBlock, index: number): void {
        if (this.elseifCount_ <= 0) return;
        Blockly.utils.aria.announceDynamicAriaState(pxt.Util.lf("Else if branch removed."));
        this.update_(() => {
            this.elseifCount_--;
        }, index);
        const prevIndex = Math.max(0, index - 1);
        maybeMoveFocusFromButton(this.getInput("COND" + prevIndex)?.connection?.targetBlock() as Blockly.BlockSvg);
    }
};
