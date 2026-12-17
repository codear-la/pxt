/// <reference path="decompiler.ts" />

namespace ts.pxtc.decompiler {

    /**
     * Checks whether enhanced `for` loop decompilation (arbitrary `FROM` start index and `BY` step) is enabled.
     * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.forLoopWithStartAndStep: false`.
     */
    export function isForLoopWithStartAndStepDecompilerEnabled(): boolean {
        return !(typeof pxt !== "undefined" && pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.forLoopWithStartAndStep === false);
    }

    export interface ParsedEnhancedForStep {
        isUnitPlusPlus: boolean;
        isUnitMinusMinus?: boolean;
        stepExpr?: ts.Expression;
        negateStepExpr?: boolean;
    }

    function parseEnhancedIncrementor(inc: ts.Expression, varName: string): ParsedEnhancedForStep | undefined {
        if (inc.kind === ts.SyntaxKind.PostfixUnaryExpression || inc.kind === ts.SyntaxKind.PrefixUnaryExpression) {
            const unary = inc as ts.PostfixUnaryExpression | ts.PrefixUnaryExpression;
            if (unary.operand.kind !== ts.SyntaxKind.Identifier || (unary.operand as ts.Identifier).text !== varName) {
                return undefined;
            }
            if (unary.operator === ts.SyntaxKind.PlusPlusToken) {
                return { isUnitPlusPlus: true };
            }
            if (unary.operator === ts.SyntaxKind.MinusMinusToken) {
                return { isUnitPlusPlus: false, isUnitMinusMinus: true };
            }
            return undefined;
        }

        if (inc.kind === ts.SyntaxKind.BinaryExpression) {
            const bin = inc as ts.BinaryExpression;
            if (bin.left.kind !== ts.SyntaxKind.Identifier || (bin.left as ts.Identifier).text !== varName) {
                return undefined;
            }
            if (bin.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken) {
                return { isUnitPlusPlus: false, stepExpr: bin.right };
            }
            if (bin.operatorToken.kind === ts.SyntaxKind.MinusEqualsToken) {
                return { isUnitPlusPlus: false, stepExpr: bin.right, negateStepExpr: true };
            }
            if (bin.operatorToken.kind === ts.SyntaxKind.EqualsToken && bin.right.kind === ts.SyntaxKind.BinaryExpression) {
                const rhs = bin.right as ts.BinaryExpression;
                if (rhs.left.kind === ts.SyntaxKind.Identifier && (rhs.left as ts.Identifier).text === varName) {
                    if (rhs.operatorToken.kind === ts.SyntaxKind.PlusToken) {
                        return { isUnitPlusPlus: false, stepExpr: rhs.right };
                    }
                    if (rhs.operatorToken.kind === ts.SyntaxKind.MinusToken) {
                        return { isUnitPlusPlus: false, stepExpr: rhs.right, negateStepExpr: true };
                    }
                }
            }
        }

        return undefined;
    }

    function isZeroNumericLiteral(node: ts.Expression): boolean {
        return !!(node && node.kind === ts.SyntaxKind.NumericLiteral && (node as ts.LiteralExpression).text === "0");
    }

    function isOneNumericLiteral(node: ts.Expression): boolean {
        return !!(node && node.kind === ts.SyntaxKind.NumericLiteral && (node as ts.LiteralExpression).text === "1");
    }

    function isNegativeStep(parsed: ParsedEnhancedForStep): boolean {
        if (parsed.isUnitMinusMinus || parsed.negateStepExpr) {
            return true;
        }
        if (parsed.stepExpr && parsed.stepExpr.kind === ts.SyntaxKind.PrefixUnaryExpression) {
            const pre = parsed.stepExpr as ts.PrefixUnaryExpression;
            return pre.operator === ts.SyntaxKind.MinusToken;
        }
        return false;
    }

    /**
     * Validates a `ts.ForStatement` when `forLoopWithStartAndStep` is enabled, allowing arbitrary
     * start expressions, `+`/`+=` positive steps with `<`/`<=`, and `--`/`-=`/`+= -k` negative steps with `>`/`>=`.
     */
    export function checkEnhancedForStatement(
        n: ts.ForStatement,
        checkExprFn: (node: ts.Node) => string | undefined
    ): string | undefined {
        if (!n.initializer || !n.incrementor || !n.condition) {
            return Util.lf("for loops must have an initializer, incrementor, and condition");
        }
        if (n.initializer.kind !== ts.SyntaxKind.VariableDeclarationList) {
            return Util.lf("only variable declarations are permitted in for loop initializers");
        }
        const initializer = n.initializer as ts.VariableDeclarationList;
        if (!initializer.declarations) {
            return Util.lf("for loop with out-of-scope variables not supported");
        }
        if (initializer.declarations.length !== 1) {
            return Util.lf("for loop with multiple variables not supported");
        }

        const assignment = initializer.declarations[0];
        if (!assignment.initializer) {
            return Util.lf("for loop initializers must have an initial value");
        }
        const initErr = checkExprFn(assignment.initializer);
        if (initErr) return initErr;

        const indexVar = (assignment.name as ts.Identifier).text;
        const parsedStep = parseEnhancedIncrementor(n.incrementor, indexVar);
        if (!parsedStep) {
            return Util.lf("for loop incrementors may only update the variable declared in the initializer");
        }
        if (parsedStep.stepExpr) {
            const stepErr = checkExprFn(parsedStep.stepExpr);
            if (stepErr) return stepErr;
        }

        if (n.condition.kind !== ts.SyntaxKind.BinaryExpression) {
            return Util.lf("for loop conditionals must be binary comparison operations");
        }
        const condition = n.condition as ts.BinaryExpression;
        if (condition.left.kind !== ts.SyntaxKind.Identifier || (condition.left as ts.Identifier).text !== indexVar) {
            return Util.lf("left side of for loop conditional must be the variable declared in the initializer");
        }

        const op = condition.operatorToken.kind;
        const neg = isNegativeStep(parsedStep);
        if (!neg && op !== ts.SyntaxKind.LessThanToken && op !== ts.SyntaxKind.LessThanEqualsToken) {
            return Util.lf("for loop conditional operator must be either < or <=");
        }
        if (neg && op !== ts.SyntaxKind.GreaterThanToken && op !== ts.SyntaxKind.GreaterThanEqualsToken && op !== ts.SyntaxKind.LessThanEqualsToken) {
            return Util.lf("countdown for loop conditional operator must be >= or >");
        }

        return undefined;
    }

    /**
     * Checks whether a `ts.ForStatement` can still decompile to `controls_repeat_ext` (`repeat N times`):
     * must start at `0`, use `<`, increment by `++` (or `+= 1`), and not reference the index variable in the body.
     */
    export function canDecompileAsRepeatLoop(n: ts.ForStatement, varUsedInBody: boolean): boolean {
        if (varUsedInBody) return false;
        const initializer = n.initializer as ts.VariableDeclarationList;
        const assignment = initializer.declarations[0];
        if (!isZeroNumericLiteral(assignment.initializer)) return false;
        const condition = n.condition as ts.BinaryExpression;
        if (condition.operatorToken.kind !== ts.SyntaxKind.LessThanToken) return false;
        const indexVar = (assignment.name as ts.Identifier).text;
        const parsedStep = parseEnhancedIncrementor(n.incrementor, indexVar);
        if (!parsedStep) return false;
        return parsedStep.isUnitPlusPlus || (!!parsedStep.stepExpr && !parsedStep.negateStepExpr && isOneNumericLiteral(parsedStep.stepExpr));
    }

    /**
     * Populates `FROM`, `TO`, and optional `BY` (`<mutation has_by="true" />`) onto a `pxt_controls_for` statement node.
     */
    export function populateEnhancedForInputs<
        TStmt extends { inputs?: TVal[]; mutation?: pxt.Map<string> },
        TExpr extends { kind: "expr"; type: string; fields?: TField[]; inputs?: TVal[] },
        TVal,
        TField
    >(
        r: TStmt,
        n: ts.ForStatement,
        unwrapNodeFn: (node: ts.Node) => ts.Node,
        mkExprFn: (type: string, node: ts.Node) => TExpr,
        mkValueFn: (name: string, value: TExpr, shadowType?: string) => TVal,
        getValueFn: (name: string, contents: ts.Node | number, shadowType?: string) => TVal,
        getFieldFn: (name: string, value: string) => TField,
        getNumericLiteralFn: (value: string) => TExpr,
        negateNumericNodeFn: (node: ts.Node) => TExpr,
        numShadowType: string,
        wholeNumShadowType: string
    ): void {
        const initializer = n.initializer as ts.VariableDeclarationList;
        const assignment = initializer.declarations[0];
        const indexVar = (assignment.name as ts.Identifier).text;
        const condition = n.condition as ts.BinaryExpression;
        const parsedStep = parseEnhancedIncrementor(n.incrementor, indexVar)!;

        // 1. FROM input
        r.inputs.push(getValueFn("FROM", assignment.initializer, numShadowType));

        // 2. TO input
        const op = condition.operatorToken.kind;
        const unwrappedRight = unwrapNodeFn(condition.right);
        if (op === ts.SyntaxKind.LessThanToken) {
            if (unwrappedRight.kind === ts.SyntaxKind.NumericLiteral) {
                const dec = parseFloat((unwrappedRight as ts.LiteralExpression).text) - 1;
                r.inputs.push(mkValueFn("TO", getNumericLiteralFn(dec + ""), wholeNumShadowType));
            } else {
                const ex = mkExprFn("math_arithmetic", n);
                ex.fields = [getFieldFn("OP", "MINUS")];
                ex.inputs = [
                    getValueFn("A", unwrappedRight, numShadowType),
                    getValueFn("B", 1, numShadowType)
                ];
                r.inputs.push(mkValueFn("TO", ex, wholeNumShadowType));
            }
        } else if (op === ts.SyntaxKind.GreaterThanToken) {
            if (unwrappedRight.kind === ts.SyntaxKind.NumericLiteral) {
                const inc = parseFloat((unwrappedRight as ts.LiteralExpression).text) + 1;
                r.inputs.push(mkValueFn("TO", getNumericLiteralFn(inc + ""), numShadowType));
            } else {
                const ex = mkExprFn("math_arithmetic", n);
                ex.fields = [getFieldFn("OP", "ADD")];
                ex.inputs = [
                    getValueFn("A", unwrappedRight, numShadowType),
                    getValueFn("B", 1, numShadowType)
                ];
                r.inputs.push(mkValueFn("TO", ex, numShadowType));
            }
        } else {
            r.inputs.push(getValueFn("TO", condition.right, isNegativeStep(parsedStep) ? numShadowType : wholeNumShadowType));
        }

        // 3. Optional BY input + has_by="true" mutation
        const hasCustomBy = !(parsedStep.isUnitPlusPlus || (!!parsedStep.stepExpr && !parsedStep.negateStepExpr && isOneNumericLiteral(parsedStep.stepExpr)));
        if (hasCustomBy) {
            r.mutation = { ...(r.mutation || {}), has_by: "true" };
            if (parsedStep.isUnitMinusMinus) {
                r.inputs.push(mkValueFn("BY", getNumericLiteralFn("-1"), numShadowType));
            } else if (parsedStep.negateStepExpr && parsedStep.stepExpr) {
                const unwrappedStep = unwrapNodeFn(parsedStep.stepExpr);
                if (unwrappedStep.kind === ts.SyntaxKind.NumericLiteral) {
                    r.inputs.push(mkValueFn("BY", getNumericLiteralFn("-" + (unwrappedStep as ts.LiteralExpression).text), numShadowType));
                } else {
                    r.inputs.push(mkValueFn("BY", negateNumericNodeFn(unwrappedStep), numShadowType));
                }
            } else if (parsedStep.stepExpr) {
                r.inputs.push(getValueFn("BY", parsedStep.stepExpr, numShadowType));
            }
        }
    }
}
