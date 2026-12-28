/// <reference path="decompiler.ts" />

namespace ts.pxtc.decompiler {

    /**
     * Checks whether scoped local/global variable decompilation is enabled.
     * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.localVariablesOnly: false`.
     */
    export function isLocalVariablesDecompilerEnabled(): boolean {
        return !(typeof pxt !== "undefined" && pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.localVariablesOnly === false);
    }

    export function isTopLevelGlobalVarStatement(node: ts.Node): node is ts.VariableStatement {
        return !!(
            node
            && node.kind === ts.SyntaxKind.VariableStatement
            && !isConstVariableStatement(node)
            && node.parent
            && node.parent.kind === ts.SyntaxKind.SourceFile
        );
    }

    /**
     * Records top-level `let` / `var` identifier names on `declaredGlobals` and returns the list
     * of variable names to register as `<variable type="global">` in the Blockly XML header.
     */
    export function collectTopLevelGlobals(
        topLevelNode: ts.Node,
        declaredGlobals: pxt.Map<boolean>,
        isValidTopStatement: (node: ts.Node) => boolean,
        getVariableNameFn: (id: ts.Identifier) => string
    ): string[] {
        if (!isLocalVariablesDecompilerEnabled() || !isTopLevelGlobalVarStatement(topLevelNode)) {
            return [];
        }
        if (!isValidTopStatement(topLevelNode)) {
            return [];
        }

        const names: string[] = [];
        for (const decl of topLevelNode.declarationList.declarations) {
            if (decl.name && decl.name.kind === ts.SyntaxKind.Identifier) {
                const name = getVariableNameFn(decl.name as ts.Identifier);
                if (!declaredGlobals[name]) {
                    declaredGlobals[name] = true;
                    names.push(name);
                }
            }
        }
        return names;
    }

    /**
     * Checks whether `name` is declared by a non-const `let`/`var` statement inside an enclosing
     * block or function scope of `node`, shadowing any top-level global variable of the same name.
     */
    export function isShadowedByLocalDeclaration(
        node: ts.Node,
        name: string,
        getVariableNameFn: (id: ts.Identifier) => string
    ): boolean {
        let cur: ts.Node = node;
        while (cur && cur.kind !== ts.SyntaxKind.SourceFile) {
            if (cur.kind === ts.SyntaxKind.Block) {
                const block = cur as ts.Block;
                for (const stmt of block.statements) {
                    if (stmt.kind === ts.SyntaxKind.VariableStatement && !isConstVariableStatement(stmt)) {
                        for (const decl of (stmt as ts.VariableStatement).declarationList.declarations) {
                            if (decl.name && decl.name.kind === ts.SyntaxKind.Identifier) {
                                if (getVariableNameFn(decl.name as ts.Identifier) === name) {
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
            cur = cur.parent;
        }
        return false;
    }

    export function getGlobalFieldAttributes(
        name: string,
        node: ts.Node,
        declaredGlobals: pxt.Map<boolean>,
        localReporters: { name: string }[][],
        getVariableNameFn: (id: ts.Identifier) => string
    ): pxt.Map<string> | undefined {
        if (!isLocalVariablesDecompilerEnabled() || !declaredGlobals || !declaredGlobals[name]) {
            return undefined;
        }
        if (localReporters && localReporters.some(scope => scope.some(p => p.name === name))) {
            return undefined;
        }
        if (isShadowedByLocalDeclaration(node, name, getVariableNameFn)) {
            return undefined;
        }
        return { variabletype: "global" };
    }

    /**
     * Decompiles a top-level `let` `VariableStatement` into standalone top-level `global_definition`
     * statement nodes (one per declarator, without `<next>` chaining).
     */
    export function decompileTopLevelGlobalStatement<TStmt extends { inputs?: TVal[]; fields?: TField[] }, TVal, TField>(
        stmt: ts.VariableStatement,
        mkStmtFn: (type: string, node: ts.Node) => TStmt,
        getValueFn: (name: string, contents: ts.Node, shadowType?: string) => TVal,
        getFieldFn: (name: string, value: string, attributes?: pxt.Map<string>) => TField,
        getVariableNameFn: (id: ts.Identifier) => string,
        trackUsageFn: (name: string) => void,
        attachCommentsFn: (node: ts.Node, block: TStmt) => void,
        defaultShadowType: string
    ): TStmt[] {
        const blocks: TStmt[] = [];
        const decls = stmt.declarationList.declarations;
        for (let i = 0; i < decls.length; i++) {
            const decl = decls[i];
            const name = getVariableNameFn(decl.name as ts.Identifier);
            trackUsageFn(name);
            const block = mkStmtFn("global_definition", i === 0 ? stmt : decl);
            block.fields = [getFieldFn("VAR", name, { variabletype: "global" })];
            block.inputs = [getValueFn("VALUE", decl.initializer, defaultShadowType)];
            attachCommentsFn(i === 0 ? stmt : decl, block);
            blocks.push(block);
        }
        return blocks;
    }
}
