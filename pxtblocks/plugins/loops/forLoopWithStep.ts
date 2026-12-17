/// <reference path="../../../built/pxtlib.d.ts" />

import * as Blockly from "blockly";
import { setHelpResources } from "../../help";
import { FieldImageNoText } from "../../fields/field_imagenotext";

export interface EnhancedForLoopBlock extends Blockly.BlockSvg {
    hasBy_?: boolean;
    _lastByValue?: string;
    updateShape_?: (userTriggered?: boolean) => void;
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
 * Checks whether the enhanced `pxt_controls_for` block (with `FROM` start index and `BY` step mutator) is enabled.
 * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.forLoopWithStartAndStep: false`.
 */
export function isForLoopWithStartAndStepEnabled(): boolean {
    return !(pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.forLoopWithStartAndStep === false);
}

function createShadowDom(type: string, num: number | string): Element {
    const shadow = Blockly.utils.xml.createElement("shadow");
    shadow.setAttribute("type", type);
    const field = Blockly.utils.xml.createElement("field");
    field.setAttribute("name", "NUM");
    field.textContent = num.toString();
    shadow.appendChild(field);
    return shadow;
}

function setInputShadow(input: Blockly.Input | null, shadowDom: Element, block: Blockly.Block): void {
    if (!input || !input.connection) return;
    input.setShadowDom(shadowDom);

    if (block.workspace && !block.isInsertionMarker() && !input.connection.isConnected()) {
        const eventsEnabled = Blockly.Events.isEnabled();
        if (eventsEnabled) Blockly.Events.disable();
        try {
            const shadowBlock = Blockly.Xml.domToBlock(shadowDom, block.workspace);
            if (shadowBlock && shadowBlock.outputConnection) {
                shadowBlock.setShadow(true);
                input.connection.connect(shadowBlock.outputConnection);
            }
        } catch (_e) {
            // Ignore when workspace rendering is suspended
        } finally {
            if (eventsEnabled) Blockly.Events.enable();
        }
    }
}

function getInputShadowValue(block: Blockly.Block, inputName: string, defaultVal: string): string {
    const input = block.getInput(inputName);
    if (!input || !input.connection) return defaultVal;

    const target = input.connection.targetBlock();
    if (target && target.isShadow()) {
        const numVal = target.getFieldValue("NUM");
        if (numVal !== null && numVal !== undefined) {
            return String(numVal);
        }
    }

    const shadowDom = input.getShadowDom();
    if (shadowDom) {
        for (let i = 0; i < shadowDom.children.length; i++) {
            const child = shadowDom.children[i];
            if (child.nodeName.toLowerCase() === "field" && child.textContent) {
                return child.textContent;
            }
        }
    }
    return defaultVal;
}

function mutationString(block: Blockly.Block): string {
    if (!block.mutationToDom) return "";
    const dom = block.mutationToDom();
    return dom ? Blockly.Xml.domToText(dom) : "";
}

function fireMutationChange(block: Blockly.Block, pre: string, post: string): void {
    if (pre !== post) {
        Blockly.Events.fire(new Blockly.Events.BlockChange(block, "mutation", null, pre, post));
    }
}

/**
 * Initializes `pxt_controls_for` with a `FROM` start index input and a `(+)` / `(-)` inline mutator
 * toggling the `BY` step input when `forLoopWithStartAndStep` is enabled.
 * Returns `true` if handled, or `false` if the target opted out so stock `pxt_controls_for` initializes.
 */
export function initEnhancedControlsFor(
    block: EnhancedForLoopBlock,
    pxtControlsForId: string,
    pxtControlsForDef: pxt.blocks.BlockDefinition
): boolean {
    if (!isForLoopWithStartAndStepEnabled()) {
        return false;
    }

    block.hasBy_ = false;
    block._lastByValue = "1";

    try {
        Blockly.Extensions.apply("inline-svgs", block, false);
    } catch (_e) {
        // Fallback SVG data URIs used if inline-svgs extension is unavailable
    }

    const message0 = pxt.Util.rlf("for %1 from %2 to %3");
    block.jsonInit({
        "message0": message0,
        "args0": [
            {
                "type": "input_value",
                "name": "VAR",
                "variable": pxtControlsForDef?.block?.["variable"] || "{id:var}index",
                "check": "Variable"
            },
            {
                "type": "input_value",
                "name": "FROM",
                "check": "Number",
                "ariaLabelText": lf("starting number")
            },
            {
                "type": "input_value",
                "name": "TO",
                "check": "Number",
                "ariaLabelText": lf("ending number")
            }
        ],
        "previousStatement": null,
        "nextStatement": null,
        "colour": pxt.toolbox.getNamespaceColor("loops"),
        "inputsInline": true
    });

    const appendFieldText = pxtControlsForDef?.block?.["appendField"]
        ? pxt.Util.rlf(pxtControlsForDef.block["appendField"])
        : lf("do");
    block.appendStatementInput("DO").appendField(appendFieldText);

    setHelpResources(
        block,
        pxtControlsForId,
        pxtControlsForDef.name,
        function () {
            const varTarget = block.getInputTargetBlock("VAR");
            const varText = varTarget && varTarget.getField("VAR") ? varTarget.getField("VAR").getText() : "";
            return pxt.U.rlf(pxtControlsForDef.tooltip as string, varText);
        },
        pxtControlsForDef.url,
        String(pxt.toolbox.getNamespaceColor("loops"))
    );

    setInputShadow(block.getInput("FROM"), createShadowDom("math_number", 0), block);
    setInputShadow(block.getInput("TO"), createShadowDom("math_whole_number", 4), block);

    block.mutationToDom = function (): Element {
        const mutation = Blockly.utils.xml.createElement("mutation");
        if (block.hasBy_) {
            mutation.setAttribute("has_by", "true");
        }
        return mutation;
    };

    block.domToMutation = function (xmlElement: Element): void {
        block.hasBy_ = xmlElement.getAttribute("has_by") === "true";
        block.updateShape_(false);
    };

    block.updateShape_ = function (_userTriggered?: boolean): void {
        const addBtnUri = (block as any).ADD_IMAGE_DATAURI || FALLBACK_ADD_IMAGE_DATAURI;
        const remBtnUri = (block as any).REMOVE_IMAGE_DATAURI || FALLBACK_REMOVE_IMAGE_DATAURI;

        if (block.hasBy_) {
            if (block.getInput("BUTTON_ADD")) {
                block.removeInput("BUTTON_ADD", true);
            }

            let byInput = block.getInput("BY");
            if (!byInput) {
                byInput = block.appendValueInput("BY")
                    .appendField(pxt.Util.rlf("by"))
                    .setCheck("Number");
                block.moveInputBefore("BY", "DO");
                setInputShadow(byInput, createShadowDom("math_number", block._lastByValue || "1"), block);
            }

            if (!block.getInput("BUTTON_REM")) {
                const remBtn = new FieldImageNoText(remBtnUri, 24, 24, lf("Remove step"), () => {
                    const oldMut = mutationString(block);
                    block._lastByValue = getInputShadowValue(block, "BY", "1");
                    block.hasBy_ = false;
                    const preMut = mutationString(block);
                    fireMutationChange(block, oldMut, preMut);
                    block.updateShape_(true);
                    const postMut = mutationString(block);
                    fireMutationChange(block, preMut, postMut);
                }, false);
                block.appendDummyInput("BUTTON_REM").appendField(remBtn);
                block.moveInputBefore("BUTTON_REM", "DO");
            }
        } else {
            if (block.getInput("BUTTON_REM")) {
                block.removeInput("BUTTON_REM", true);
            }

            const byInput = block.getInput("BY");
            if (byInput) {
                block._lastByValue = getInputShadowValue(block, "BY", "1");
                if (byInput.connection && byInput.connection.isConnected()) {
                    const target = byInput.connection.targetBlock();
                    if (target) {
                        if (target.isShadow()) {
                            target.dispose();
                        } else {
                            target.unplug(true);
                        }
                    }
                }
                block.removeInput("BY", true);
            }

            if (!block.getInput("BUTTON_ADD")) {
                const addBtn = new FieldImageNoText(addBtnUri, 24, 24, lf("Add step"), () => {
                    const oldMut = mutationString(block);
                    block.hasBy_ = true;
                    const preMut = mutationString(block);
                    fireMutationChange(block, oldMut, preMut);
                    block.updateShape_(true);
                    const postMut = mutationString(block);
                    fireMutationChange(block, preMut, postMut);
                }, false);
                block.appendDummyInput("BUTTON_ADD").appendField(addBtn);
                block.moveInputBefore("BUTTON_ADD", "DO");
            }
        }

        block.setInputsInline(true);
        if (block.rendered && block instanceof Blockly.BlockSvg) {
            block.queueRender();
        }
    };

    block.updateShape_(false);
    return true;
}
