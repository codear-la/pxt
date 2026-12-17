/// <reference path="../../built/pxtlib.d.ts" />

import * as Blockly from "blockly";
import { Environment, Point } from "./environment";
import { attachPlaceholderIf, returnType } from "./typeChecker";
import { getInputTargetBlock } from "./util";
import { getContainingFunction } from "../plugins/duplicateOnDrag";
import { FUNCTION_RETURN_INPUT_NAME } from "../plugins/functions/proceduresAndFunctions";

/**
 * Collects all return-type `Point`s for a `function_definition` block, combining any inner
 * `function_return` statement blocks (from multi-return decompilation) and the integrated
 * `RETURN_VALUE` bottom socket on value-returning functions.
 */
export function collectFunctionReturnTypes(e: Environment, definition: Blockly.Block): Point[] {
    const returnTypes: Point[] = [];

    for (const child of definition.getDescendants(false)) {
        if (child.type === "function_return") {
            if (getContainingFunction(child) !== definition) continue;
            attachPlaceholderIf(e, child, FUNCTION_RETURN_INPUT_NAME);
            returnTypes.push(returnType(e, getInputTargetBlock(e, child, FUNCTION_RETURN_INPUT_NAME)));
        }
    }

    if (definition.getInput(FUNCTION_RETURN_INPUT_NAME)) {
        attachPlaceholderIf(e, definition, FUNCTION_RETURN_INPUT_NAME);
        const retTarget = getInputTargetBlock(e, definition, FUNCTION_RETURN_INPUT_NAME);
        // If inner `function_return` blocks already specify the return type and the bottom socket
        // holds only the unreachable default `0` shadow, avoid forcing `"number"` onto non-numeric functions.
        const isDefaultUnreachableShadow = returnTypes.length > 0
            && retTarget
            && typeof retTarget.isShadow === "function"
            && retTarget.isShadow()
            && retTarget.type === "math_number"
            && retTarget.getFieldValue("NUM") == "0";
        if (!isDefaultUnreachableShadow) {
            returnTypes.push(returnType(e, retTarget));
        }
    }

    return returnTypes;
}

/**
 * Appends `return <expr>;` from the integrated `RETURN_VALUE` input socket on a value-returning
 * `function_definition` block onto the compiled function body.
 */
export function appendIntegratedFunctionReturn(
    e: Environment,
    definition: Blockly.Block,
    body: pxt.blocks.JsNode,
    comments: string[],
    compileExprFn: (e: Environment, b: Blockly.Block, comments: string[]) => pxt.blocks.JsNode
): void {
    if (!definition.getInput(FUNCTION_RETURN_INPUT_NAME)) {
        return;
    }

    attachPlaceholderIf(e, definition, FUNCTION_RETURN_INPUT_NAME);
    const retTarget = getInputTargetBlock(e, definition, FUNCTION_RETURN_INPUT_NAME);
    if (!retTarget || !body || !Array.isArray(body.children)) {
        return;
    }

    const retExpr = compileExprFn(e, retTarget, comments);
    body.children.push(pxt.blocks.mkStmt(pxt.blocks.mkText("return "), retExpr));
}
