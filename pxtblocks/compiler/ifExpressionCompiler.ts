/// <reference path="../../built/pxtlib.d.ts" />

import * as Blockly from "blockly";
import { Environment, Point } from "./environment";
import { attachPlaceholderIf, find, mkPoint } from "./typeChecker";
import { getInputTargetBlock } from "./util";

const ifExprReturnPoints = new WeakMap<Environment, pxt.Map<Point>>();

export interface IfExpressionMutatingBlock extends Blockly.Block {
    elseifCount_?: number;
}

/**
 * Returns a per-compilation polymorphic return-type point for a `controls_if_expr` block.
 */
export function getControlsIfExprReturnType(e: Environment, b: Blockly.Block): Point {
    let map = ifExprReturnPoints.get(e);
    if (!map) {
        map = {};
        ifExprReturnPoints.set(e, map);
    }
    if (!map[b.id]) {
        map[b.id] = mkPoint(null);
    }
    return find(map[b.id]);
}

/**
 * Type-checks all condition (`COND0..CONDn`) and value (`VALUE0..VALUEn`, `ELSE`) inputs
 * of a `controls_if_expr` block, unifying branch value types with its output type.
 */
export function typeCheckControlsIfExpr(
    e: Environment,
    b: Blockly.Block,
    unionParamFn: (e: Environment, b: Blockly.Block, inputName: string, p: Point) => void
): void {
    const ret = getControlsIfExprReturnType(e, b);
    const count = (b as IfExpressionMutatingBlock).elseifCount_ || 0;
    for (let i = 0; i <= count; ++i) {
        attachPlaceholderIf(e, b, "COND" + i, "boolean");
        unionParamFn(e, b, "VALUE" + i, ret);
    }
    unionParamFn(e, b, "ELSE", ret);
}

/**
 * Compiles a `controls_if_expr` block into a right-associative TypeScript ternary (`?:`) AST node.
 */
export function compileControlsIfExpr(
    e: Environment,
    b: Blockly.Block,
    comments: string[],
    compileExprFn: (e: Environment, child: Blockly.Block, comments: string[]) => pxt.blocks.JsNode
): pxt.blocks.JsNode {
    const count = (b as IfExpressionMutatingBlock).elseifCount_ || 0;
    const branches: { cond: pxt.blocks.JsNode; val: pxt.blocks.JsNode }[] = [];

    for (let i = 0; i <= count; ++i) {
        const cond = compileExprFn(e, getInputTargetBlock(e, b, "COND" + i), comments);
        const val = compileExprFn(e, getInputTargetBlock(e, b, "VALUE" + i), comments);
        branches.push({ cond, val });
    }

    let acc = compileExprFn(e, getInputTargetBlock(e, b, "ELSE"), comments);
    for (let i = branches.length - 1; i >= 0; --i) {
        acc = pxt.blocks.mkConditional(branches[i].cond, branches[i].val, acc);
    }
    return acc;
}
