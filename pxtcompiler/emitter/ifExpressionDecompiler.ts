/// <reference path="decompiler.ts" />

namespace ts.pxtc.decompiler {

    /**
     * Checks whether the ternary `controls_if_expr` block is enabled for the active target.
     * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.ifExpressionBlock: false`.
     */
    export function isIfExpressionEnabled(): boolean {
        return !(typeof pxt !== "undefined" && pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.ifExpressionBlock === false);
    }

    export interface FlattenedConditionalExpression {
        branches: { condition: ts.Expression; whenTrue: ts.Expression }[];
        whenFalse: ts.Expression;
    }

    /**
     * Flattens unparenthesized right-nested conditional chains (`c0 ? v0 : c1 ? v1 : v2`)
     * into `else if` branches for `controls_if_expr`, while preserving explicitly parenthesized
     * `(c1 ? v1 : v2)` expressions in `whenFalse` as nested `controls_if_expr` blocks.
     */
    export function flattenConditionalExpression(n: ts.ConditionalExpression): FlattenedConditionalExpression {
        const branches: { condition: ts.Expression; whenTrue: ts.Expression }[] = [];
        let current: ts.ConditionalExpression = n;

        while (true) {
            branches.push({
                condition: current.condition,
                whenTrue: current.whenTrue
            });

            if (current.whenFalse && current.whenFalse.kind === SK.ConditionalExpression) {
                current = current.whenFalse as ts.ConditionalExpression;
            } else {
                return {
                    branches,
                    whenFalse: current.whenFalse
                };
            }
        }
    }

    /**
     * Converts a TypeScript `ts.ConditionalExpression` (`cond ? whenTrue : whenFalse`)
     * into a `controls_if_expr` Blockly expression node.
     */
    export function decompileConditionalExpression<TExpr extends { mutation?: pxt.Map<string>; inputs?: TVal[] }, TVal>(
        n: ts.ConditionalExpression,
        mkExprFn: (type: string, node: ts.Node) => TExpr,
        getConditionalInputFn: (name: string, expr: ts.Expression) => TVal,
        getValueFn: (name: string, contents: ts.Node, shadowType?: string) => TVal,
        defaultShadowType: string
    ): TExpr {
        const flat = flattenConditionalExpression(n);
        const r = mkExprFn("controls_if_expr", n);

        if (flat.branches.length > 1) {
            r.mutation = {
                elseifs: String(flat.branches.length - 1)
            };
        }

        const inputs: TVal[] = [];
        for (let i = 0; i < flat.branches.length; i++) {
            const branch = flat.branches[i];
            inputs.push(getValueFn("VALUE" + i, branch.whenTrue, defaultShadowType));
            inputs.push(getConditionalInputFn("COND" + i, branch.condition));
        }
        inputs.push(getValueFn("ELSE", flat.whenFalse, defaultShadowType));

        r.inputs = inputs;
        return r;
    }
}
