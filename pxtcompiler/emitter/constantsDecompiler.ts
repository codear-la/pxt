/// <reference path="decompiler.ts" />

namespace ts.pxtc.decompiler {

    /**
     * Checks whether native `const` -> `constant_definition` / `constants_get` decompilation is enabled.
     * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.constantsBlocks: false`.
     */
    export function isConstantsDecompilerEnabled(): boolean {
        return !(typeof pxt !== "undefined" && pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.constantsBlocks === false);
    }

    export function isConstDeclarationList(list: ts.VariableDeclarationList): boolean {
        return !!(list && (list.flags & ts.NodeFlags.Const));
    }

    export function isConstVariableStatement(node: ts.Node): node is ts.VariableStatement {
        return !!(node && node.kind === ts.SyntaxKind.VariableStatement && isConstDeclarationList((node as ts.VariableStatement).declarationList));
    }

    export function isConstVariableDeclaration(decl: ts.VariableDeclaration): boolean {
        return !!(decl && decl.parent && decl.parent.kind === ts.SyntaxKind.VariableDeclarationList && isConstDeclarationList(decl.parent as ts.VariableDeclarationList));
    }

    export function isUnshadowedConstant(
        name: string,
        declaredConstants: pxt.Map<boolean>,
        localReporters: { name: string }[][]
    ): boolean {
        if (!declaredConstants || !declaredConstants[name]) return false;
        if (localReporters && localReporters.some(scope => scope.some(p => p.name === name))) return false;
        return true;
    }

    /**
     * Validates a `const` `VariableStatement` for block decompilation.
     * Top-level `const` statements decompile to `constant_definition` blocks; inner block-scoped `const`
     * statements fall back to grey TypeScript blocks so `const` semantics are preserved without mutating to `let`.
     */
    export function checkConstVariableStatement(n: ts.VariableStatement, topLevel: boolean): string | undefined {
        if (!isConstantsDecompilerEnabled() || !isConstDeclarationList(n.declarationList)) {
            return undefined;
        }
        if (!topLevel) {
            return Util.lf("Local const declarations inside blocks are not supported; define constants at the top level");
        }
        return undefined;
    }

    /**
     * Records top-level `const` identifier names on `declaredConstants` and returns the list of
     * constant names to register as `<variable type="constant">` in the Blockly XML header.
     */
    export function collectTopLevelConstants(
        topLevelNode: ts.Node,
        declaredConstants: pxt.Map<boolean>,
        isValidTopStatement: (node: ts.Node) => boolean,
        getVariableNameFn: (id: ts.Identifier) => string
    ): string[] {
        if (!isConstantsDecompilerEnabled() || !isConstVariableStatement(topLevelNode)) {
            return [];
        }
        if (!isValidTopStatement(topLevelNode)) {
            return [];
        }

        const names: string[] = [];
        for (const decl of topLevelNode.declarationList.declarations) {
            if (decl.name && decl.name.kind === ts.SyntaxKind.Identifier) {
                const name = getVariableNameFn(decl.name as ts.Identifier);
                if (!declaredConstants[name]) {
                    declaredConstants[name] = true;
                    names.push(name);
                }
            }
        }
        return names;
    }

    /**
     * Decompiles a top-level `const` `VariableStatement` into standalone top-level `constant_definition`
     * statement nodes (one per declarator, without `<next>` chaining since `constant_definition` is top-level).
     */
    export function decompileTopLevelConstStatement<TStmt extends { inputs?: TVal[]; fields?: TField[] }, TVal, TField>(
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
            const block = mkStmtFn("constant_definition", i === 0 ? stmt : decl);
            block.fields = [getFieldFn("VAR", name, { variabletype: "constant" })];
            block.inputs = [getValueFn("VALUE", decl.initializer, defaultShadowType)];
            attachCommentsFn(i === 0 ? stmt : decl, block);
            blocks.push(block);
        }
        return blocks;
    }
}
