/// <reference path="../../built/pxtlib.d.ts" />

import * as Blockly from "blockly";
import { BlockDeclarationType, Environment, VarInfo } from "./environment";
import { getConcreteType, lookup, returnType } from "./typeChecker";
import { getInputTargetBlock } from "./util";

export const CONSTANT_VAR_KEY_PREFIX = "\0const:";

export function getConstantVarKey(name: string): string {
    return CONSTANT_VAR_KEY_PREFIX + name;
}

export function isConstantBlockType(type: string): boolean {
    return type === "constant_definition" || type === "constants_get";
}

export function getBindingLookupKey(b: Blockly.Block, name: string): string {
    return b && isConstantBlockType(b.type) ? getConstantVarKey(name) : name;
}

/**
 * Compiles a top-level `constant_definition` block into a TypeScript `const <name> = <expr>` statement.
 */
export function compileConstantDefinition(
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

    let bindString = `const ${binding.escapedName} = `;
    const declaredType = getConcreteType(binding.type);
    if (declaredType) {
        const expressionType = getConcreteType(returnType(e, bExpr));
        if (declaredType.type !== expressionType.type) {
            bindString = `const ${binding.escapedName}: ${declaredType.type} = `;
        }
    }

    return pxt.blocks.mkStmt(pxt.blocks.mkText(bindString), expr);
}
