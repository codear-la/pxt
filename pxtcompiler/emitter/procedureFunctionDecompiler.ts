/// <reference path="decompiler.ts" />

namespace ts.pxtc.decompiler {

    /**
     * Checks whether procedure vs. function separation is enabled during TypeScript -> Blocks decompilation.
     * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.separateProceduresAndFunctions: false`.
     */
    export function isSeparateProceduresAndFunctionsDecompilerEnabled(): boolean {
        return !(typeof pxt !== "undefined" && pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.separateProceduresAndFunctions === false);
    }

    /**
     * Collects all `ts.ReturnStatement` nodes belonging directly to `fn` (excluding nested closures/callbacks).
     */
    export function collectDirectReturnStatements(fn: ts.FunctionDeclaration): ts.ReturnStatement[] {
        const returns: ts.ReturnStatement[] = [];
        if (!fn.body) return returns;

        const visit = (node: ts.Node) => {
            if (
                node !== fn &&
                (node.kind === ts.SyntaxKind.FunctionDeclaration ||
                    node.kind === ts.SyntaxKind.FunctionExpression ||
                    node.kind === ts.SyntaxKind.ArrowFunction)
            ) {
                return;
            }
            if (node.kind === ts.SyntaxKind.ReturnStatement) {
                returns.push(node as ts.ReturnStatement);
                return;
            }
            ts.forEachChild(node, visit);
        };

        ts.forEachChild(fn.body, visit);
        return returns;
    }

    export interface SeparatedFunctionDecompilePlan {
        isProcedure: boolean;
        hasStack: boolean;
        bodyStatements: ts.NodeArray<ts.Statement> | ts.Statement[];
        trailingReturnExpression?: ts.Expression;
        useUnreachableZeroReturnShadow?: boolean;
    }

    /**
     * Computes the separated procedure/function decompilation plan for a `ts.FunctionDeclaration`:
     * - 0 value-returning `return` statements -> Procedure (`isProcedure: true`).
     * - Trailing top-level `return <expr>;` -> Function (`isProcedure: false`), `<expr>` placed in `RETURN_VALUE`,
     *   and any earlier `return` statements in `bodyStatements` emitted as `function_return` blocks in `STACK`.
     * - Branch-only `return <expr>;` statements with no trailing top-level `return` -> Function (`isProcedure: false`),
     *   all `return` statements emitted as `function_return` blocks in `STACK`, and unreachable `0` shadow on `RETURN_VALUE`.
     */
    export function planSeparatedFunctionDecompilation(fn: ts.FunctionDeclaration): SeparatedFunctionDecompilePlan {
        const allStatements = fn.body ? fn.body.statements : ([] as unknown as ts.NodeArray<ts.Statement>);
        const directReturns = collectDirectReturnStatements(fn);
        const valueReturns = directReturns.filter(r => !!r.expression);

        if (valueReturns.length === 0) {
            return {
                isProcedure: true,
                hasStack: true,
                bodyStatements: allStatements
            };
        }

        const lastStmt = allStatements.length > 0 ? allStatements[allStatements.length - 1] : undefined;
        if (lastStmt && lastStmt.kind === ts.SyntaxKind.ReturnStatement && (lastStmt as ts.ReturnStatement).expression) {
            const preceding = allStatements.slice(0, allStatements.length - 1);
            return {
                isProcedure: false,
                hasStack: preceding.length > 0,
                bodyStatements: preceding,
                trailingReturnExpression: (lastStmt as ts.ReturnStatement).expression
            };
        }

        return {
            isProcedure: false,
            hasStack: true,
            bodyStatements: allStatements,
            useUnreachableZeroReturnShadow: true
        };
    }
}
