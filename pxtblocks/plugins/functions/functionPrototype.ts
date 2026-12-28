import * as Blockly from "blockly";
import { CommonFunctionBlock } from "./commonFunctionMixin";
import {
    FUNCTION_CALL_BLOCK_TYPE,
    FUNCTION_CALL_OUTPUT_BLOCK_TYPE,
    FUNCTION_DEFINITION_BLOCK_TYPE,
} from "./constants";
import {
    FUNCTION_RETURN_INPUT_NAME,
    getFunctionDefinitionReturnCheck,
    isProcedureBlock,
    isSeparateProceduresAndFunctionsEnabled,
} from "./proceduresAndFunctions";
import { ConstantProvider } from "../renderer/constants";
import type { RenderInfo } from "../renderer/info";
import { DuplicateOnDragStrategy } from "../duplicateOnDrag/dragStrategy";

const PROTOTYPE_PATH_CLASS = "pxtFunctionPrototypeOutline";
const DOTTED_OUTLINE_HOVER_CLASS = "blockly-dotted-outline-on-hover";
const HOVER_CLASS = "hover";

const OUTER_LEFT_MARGIN = 10;
const OUTER_RIGHT_MARGIN = 12;
const STATEMENT_INNER_SIDE_PAD = 10;
const STATEMENT_INNER_TOP_PAD = 9;
const STATEMENT_INNER_BOTTOM_PAD = 7;
const EXPRESSION_INNER_VERT_PAD = 6;
const MIN_EXPRESSION_SIDE_PAD = 10;

export interface PrototypeBounds {
    left: number;
    top: number;
    width: number;
    height: number;
}

interface PrototypeHostBlock extends Blockly.BlockSvg {
    __pxtProtoPath?: SVGPathElement;
    __pxtProtoBounds?: PrototypeBounds;
    __pxtProtoDragArmed?: boolean;
    __pxtProtoEventsBound?: boolean;
    __pxtHasProtoDragStrategy?: boolean;
}

interface DragStrategyInternals {
    block: Blockly.BlockSvg;
}

/**
 * Returns whether procedure and function definitions should render an outlined,
 * draggable call-block prototype inside their header.
 * Enabled by default unless `pxtarget.json` explicitly sets `runtime.draggablePrototypeInDefinitions: false`.
 */
export function isDraggablePrototypeEnabled(): boolean {
    return !(pxt.appTarget?.runtime?.draggablePrototypeInDefinitions === false);
}

function isEligibleDefinitionBlock(
    block: Blockly.Block | null | undefined,
    isCollapsed?: boolean
): block is PrototypeHostBlock & CommonFunctionBlock {
    if (!block || block.type !== FUNCTION_DEFINITION_BLOCK_TYPE) return false;
    if (!isDraggablePrototypeEnabled()) return false;
    if (isCollapsed ?? block.isCollapsed()) return false;
    return !!block.getField("function_name");
}

function isPrototypeMeasurable(elem: Blockly.blockRendering.Measurable | null | undefined): boolean {
    if (!elem) return false;
    if (Blockly.blockRendering.Types.isField(elem)) {
        const fieldElem = elem as Blockly.blockRendering.Field;
        return fieldElem.parentInput?.name === "function_name" || fieldElem.field?.name === "function_name";
    }
    if (Blockly.blockRendering.Types.isInlineInput(elem)) {
        const inputElem = elem as Blockly.blockRendering.InlineInput;
        return inputElem.input?.name !== FUNCTION_RETURN_INPUT_NAME;
    }
    return false;
}

function getFunctionOutputDynamicShape(
    constants: ConstantProvider,
    defBlock?: Blockly.Block | null
): Blockly.blockRendering.DynamicShape {
    const config = pxt.appTarget?.runtime || {};
    const checks = getFunctionDefinitionReturnCheck(defBlock);
    let shapeName: pxt.RuntimeOptions["otherTypeShape"] = config.otherTypeShape || "rounded";
    if (checks && checks.includes("Boolean")) {
        shapeName = config.boolTypeShape || "hexagonal";
    } else if (checks && checks.includes("Number")) {
        shapeName = config.numberTypeShape || "rounded";
    } else if (checks && checks.includes("String")) {
        shapeName = config.stringTypeShape || "rounded";
    } else if (checks && checks.includes("Array")) {
        shapeName = config.arrayTypeShape || "rounded";
    }
    const shapeMap: Record<string, Blockly.blockRendering.BaseShape | Blockly.blockRendering.DynamicShape | null> = {
        squared: constants.SQUARED,
        rounded: constants.ROUNDED,
        hexagonal: constants.HEXAGONAL,
        octogonal: constants.OCTAGONAL,
        octagonal: constants.OCTAGONAL,
        trapezoidal: constants.TRAPEZOIDAL,
        puzzle: constants.PUZZLE,
    };
    const resolved = shapeMap[shapeName] || constants.ROUNDED;
    return resolved as Blockly.blockRendering.DynamicShape;
}

function getDynamicSidePadding(
    constants: ConstantProvider,
    outerShape: Blockly.blockRendering.DynamicShape,
    innerShapeType: number,
    isLeftSide: boolean
): number {
    // Puzzle expressions have a pointed tab on the left and a rounded cap on the right.
    const effectiveOuterType = (!isLeftSide && outerShape.type === constants.SHAPES.PUZZLE)
        ? constants.SHAPES.ROUND
        : outerShape.type;
    const matrixPad = constants.SHAPE_IN_SHAPE_PADDING?.[effectiveOuterType]?.[innerShapeType] ?? 0;
    const minPad = (effectiveOuterType === constants.SHAPES.ROUND && innerShapeType !== constants.SHAPES.ROUND)
        ? 16
        : MIN_EXPRESSION_SIDE_PAD;
    return Math.max(minPad, matrixPad);
}

function estimatePrototypeContentMetrics(
    block: Blockly.BlockSvg,
    constants: ConstantProvider
): { contentWidth: number; contentHeight: number; lastShapeType: number } {
    const nameField = block.getField("function_name");
    const nameSize = nameField ? nameField.getSize() : { width: 0, height: constants.DUMMY_INPUT_MIN_HEIGHT };
    let contentWidth = nameSize.width;
    let contentHeight = nameSize.height;
    let lastShapeType: number = constants.SHAPES.ROUND;

    for (const input of block.inputList) {
        if (input.type !== Blockly.inputs.inputTypes.VALUE || input.name === FUNCTION_RETURN_INPUT_NAME) {
            continue;
        }
        if (!input.isVisible()) continue;
        const target = input.connection?.targetBlock() as Blockly.BlockSvg | null;
        const argSize = target
            ? target.getHeightWidth()
            : {
                width: constants.EMPTY_INLINE_INPUT_PADDING,
                height: constants.EMPTY_INLINE_INPUT_HEIGHT,
            };
        contentWidth += constants.MEDIUM_PADDING + argSize.width;
        contentHeight = Math.max(contentHeight, argSize.height);
        if (input.connection) {
            const connShape = constants.shapeFor(input.connection as Blockly.RenderedConnection);
            if (connShape) {
                lastShapeType = connShape.type;
            }
        }
    }

    return { contentWidth, contentHeight, lastShapeType };
}

/**
 * Computes custom in-row horizontal spacing around the inner call prototype in `RenderInfo`.
 */
export function getFunctionPrototypeInRowSpacing(
    info: RenderInfo,
    prev: Blockly.blockRendering.Measurable | null,
    next: Blockly.blockRendering.Measurable | null
): number | undefined {
    const block = info.block_;
    if (!isEligibleDefinitionBlock(block, info.isCollapsed)) return undefined;

    const prevIsProto = isPrototypeMeasurable(prev);
    const nextIsProto = isPrototypeMeasurable(next);

    if (prevIsProto === nextIsProto) {
        return undefined;
    }

    const constants = info.constants_ as ConstantProvider;
    const isProc = isProcedureBlock(block);
    const metrics = estimatePrototypeContentMetrics(block, constants);

    if (isProc) {
        const innerLeft = STATEMENT_INNER_SIDE_PAD;
        const innerRight = STATEMENT_INNER_SIDE_PAD;
        if (!prevIsProto && nextIsProto) {
            return OUTER_LEFT_MARGIN + innerLeft;
        }
        const minStatementWidth = constants.NOTCH_OFFSET_LEFT + constants.NOTCH_WIDTH + constants.CORNER_RADIUS * 2;
        const rawProtoWidth = innerLeft + metrics.contentWidth + innerRight;
        const extraMinWidth = Math.max(0, minStatementWidth - rawProtoWidth);
        return innerRight + extraMinWidth + OUTER_RIGHT_MARGIN;
    }

    const shape = getFunctionOutputDynamicShape(constants, block);
    const protoHeight = metrics.contentHeight + EXPRESSION_INNER_VERT_PAD * 2;
    const innerLeft = getDynamicSidePadding(constants, shape, constants.SHAPES.ROUND, true);
    const lastShapeType = Blockly.blockRendering.Types.isInlineInput(prev)
        ? ((prev as Blockly.blockRendering.InlineInput).shape?.type ?? metrics.lastShapeType)
        : constants.SHAPES.ROUND;
    const innerRight = getDynamicSidePadding(constants, shape, lastShapeType, false);

    if (!prevIsProto && nextIsProto) {
        return OUTER_LEFT_MARGIN + innerLeft;
    }

    const minExprWidth = shape.width(protoHeight) * 2 + 8;
    const rawProtoWidth = innerLeft + metrics.contentWidth + innerRight;
    const extraMinWidth = Math.max(0, minExprWidth - rawProtoWidth);
    return innerRight + extraMinWidth + OUTER_RIGHT_MARGIN;
}

/**
 * Computes vertical spacer row heights above and below `function_definition`'s header row
 * so the inner call prototype (including top/bottom statement notches on procedures) fits cleanly.
 */
export function getFunctionPrototypeSpacerRowHeight(
    info: RenderInfo,
    prev: Blockly.blockRendering.Row,
    next: Blockly.blockRendering.Row
): number | undefined {
    const block = info.block_;
    if (!isEligibleDefinitionBlock(block, info.isCollapsed)) return undefined;
    if (!info.inputRows || info.inputRows.length === 0) return undefined;

    const headerRow = info.inputRows[0];
    const isProc = isProcedureBlock(block);

    if (prev === info.topRow && next === headerRow) {
        return isProc ? 13 : 10;
    }
    if (prev === headerRow) {
        return isProc ? 23 : 14;
    }
    return undefined;
}

function buildStatementPrototypePath(
    constants: ConstantProvider,
    left: number,
    top: number,
    width: number,
    height: number
): string {
    const r = constants.CORNER_RADIUS;
    const notchOffset = constants.NOTCH_OFFSET_LEFT;
    const notchWidth = constants.NOTCH_WIDTH;
    const tailHoriz = Math.max(0, width - notchOffset - notchWidth - r);
    const vertSide = Math.max(0, height - 2 * r);

    return (
        Blockly.utils.svgPaths.moveTo(left, top) +
        constants.OUTSIDE_CORNERS.topLeft +
        Blockly.utils.svgPaths.lineOnAxis("h", notchOffset - r) +
        constants.NOTCH.pathLeft +
        Blockly.utils.svgPaths.lineOnAxis("h", tailHoriz) +
        constants.OUTSIDE_CORNERS.topRight +
        Blockly.utils.svgPaths.lineOnAxis("v", vertSide) +
        constants.OUTSIDE_CORNERS.bottomRight +
        Blockly.utils.svgPaths.lineOnAxis("h", -tailHoriz) +
        constants.NOTCH.pathRight +
        Blockly.utils.svgPaths.lineOnAxis("h", -(notchOffset - r)) +
        constants.OUTSIDE_CORNERS.bottomLeft +
        Blockly.utils.svgPaths.lineOnAxis("v", -vertSide) +
        "z"
    );
}

function buildExpressionPrototypePath(
    shape: Blockly.blockRendering.DynamicShape,
    left: number,
    top: number,
    width: number,
    height: number
): string {
    const capWidth = shape.width(height);
    const flatLeftX = left + capWidth;
    const flatWidth = Math.max(0, width - 2 * capWidth);

    return (
        Blockly.utils.svgPaths.moveTo(flatLeftX, top) +
        Blockly.utils.svgPaths.lineOnAxis("h", flatWidth) +
        shape.pathRightDown(height) +
        Blockly.utils.svgPaths.lineOnAxis("h", -flatWidth) +
        shape.pathUp(height) +
        "z"
    );
}

function calculateLuminance(hexColor: string): number {
    const rgb = Blockly.utils.colour.hexToRgb(hexColor);
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

/**
 * Updates the fill and outline stroke colors of a definition block's inner call prototype.
 */
export function updateFunctionPrototypeColour(block: Blockly.BlockSvg): void {
    const host = block as PrototypeHostBlock;
    const protoPath = host.__pxtProtoPath;
    if (!protoPath) return;

    const primary = block.style?.colourPrimary || block.getColour();
    if (!primary || !primary.startsWith("#")) return;

    const fill = Blockly.utils.colour.blend("#000000", primary, 0.18);
    const luminance = calculateLuminance(primary);
    const stroke = luminance < 0.38
        ? Blockly.utils.colour.blend("#ffffff", primary, 0.48)
        : Blockly.utils.colour.blend("#000000", primary, 0.36);

    protoPath.setAttribute("fill", fill);
    protoPath.setAttribute("stroke", stroke);
}

/**
 * Renders or updates the SVG call-prototype outline inside `function_definition` after `Drawer.draw()`.
 */
export function renderFunctionPrototypeOutline(
    block: Blockly.BlockSvg,
    info: Blockly.blockRendering.RenderInfo,
    constants: ConstantProvider
): void {
    const host = block as PrototypeHostBlock;
    if (!isEligibleDefinitionBlock(block, info.isCollapsed) || block.isInsertionMarker()) {
        if (host.__pxtProtoPath) {
            host.__pxtProtoPath.setAttribute("display", "none");
            host.__pxtProtoPath.classList.remove(HOVER_CLASS);
        }
        host.__pxtProtoBounds = undefined;
        return;
    }

    const headerRow = info.inputRows?.[0];
    if (!headerRow) return;

    const protoElems = headerRow.elements.filter(e => isPrototypeMeasurable(e));
    if (protoElems.length === 0) return;

    const firstElem = protoElems[0];
    const lastElem = protoElems[protoElems.length - 1];
    const contentLeft = firstElem.xPos;
    const contentRight = lastElem.xPos + lastElem.width;
    let contentTop = Infinity;
    let contentBottom = -Infinity;
    for (const elem of protoElems) {
        contentTop = Math.min(contentTop, elem.centerline - elem.height / 2);
        contentBottom = Math.max(contentBottom, elem.centerline + elem.height / 2);
    }

    const isProc = isProcedureBlock(block);
    let protoLeft: number;
    let protoTop: number;
    let protoWidth: number;
    let protoHeight: number;
    let pathData: string;

    if (isProc) {
        const innerLeft = STATEMENT_INNER_SIDE_PAD;
        const innerRight = STATEMENT_INNER_SIDE_PAD;
        const minStatementWidth = constants.NOTCH_OFFSET_LEFT + constants.NOTCH_WIDTH + constants.CORNER_RADIUS * 2;
        protoLeft = contentLeft - innerLeft;
        protoTop = contentTop - STATEMENT_INNER_TOP_PAD;
        protoWidth = Math.max((contentRight - contentLeft) + innerLeft + innerRight, minStatementWidth);
        protoHeight = (contentBottom - contentTop) + STATEMENT_INNER_TOP_PAD + STATEMENT_INNER_BOTTOM_PAD;
        pathData = buildStatementPrototypePath(constants, protoLeft, protoTop, protoWidth, protoHeight);
    } else {
        const shape = getFunctionOutputDynamicShape(constants, block);
        protoTop = contentTop - EXPRESSION_INNER_VERT_PAD;
        protoHeight = (contentBottom - contentTop) + EXPRESSION_INNER_VERT_PAD * 2;
        const innerLeft = getDynamicSidePadding(constants, shape, constants.SHAPES.ROUND, true);
        const lastShapeType = Blockly.blockRendering.Types.isInlineInput(lastElem)
            ? ((lastElem as Blockly.blockRendering.InlineInput).shape?.type ?? constants.SHAPES.ROUND)
            : constants.SHAPES.ROUND;
        const innerRight = getDynamicSidePadding(constants, shape, lastShapeType, false);
        const minExprWidth = shape.width(protoHeight) * 2 + 8;
        protoLeft = contentLeft - innerLeft;
        protoWidth = Math.max((contentRight - contentLeft) + innerLeft + innerRight, minExprWidth);
        pathData = buildExpressionPrototypePath(shape, protoLeft, protoTop, protoWidth, protoHeight);
    }

    const svgRoot = block.getSvgRoot();
    if (!svgRoot) return;

    let protoPath = host.__pxtProtoPath;
    if (!protoPath) {
        protoPath = Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.PATH,
            {
                class: `${PROTOTYPE_PATH_CLASS} ${DOTTED_OUTLINE_HOVER_CLASS}`,
            },
            svgRoot
        );
        host.__pxtProtoPath = protoPath;
    }

    // Keep the prototype path directly above the outer block background so
    // `function_name` and all `argument_reporter_*` blocks render on top of it.
    const mainBgPath = block.pathObject?.svgPath;
    if (mainBgPath && mainBgPath.parentNode === svgRoot && mainBgPath.nextSibling !== protoPath) {
        svgRoot.insertBefore(protoPath, mainBgPath.nextSibling);
    }

    protoPath.setAttribute("d", pathData);
    protoPath.removeAttribute("display");
    if (info.RTL) {
        protoPath.setAttribute("transform", "scale(-1 1)");
    } else {
        protoPath.removeAttribute("transform");
    }

    host.__pxtProtoBounds = {
        left: protoLeft,
        top: protoTop,
        width: protoWidth,
        height: protoHeight,
    };

    updateFunctionPrototypeColour(block);
    ensurePrototypeDragStrategy(host);
    bindPrototypeDomEvents(host);
}

function isTargetInsidePrototype(host: PrototypeHostBlock, target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    const svgRoot = host.getSvgRoot();
    if (!svgRoot) return false;

    // Exclude events on child blocks (e.g., parameter `argument_reporter_*` pills,
    // blocks inside `STACK`, or blocks inside `RETURN_VALUE`).
    const closestBlock = target.closest(".blocklyDraggable");
    if (closestBlock && closestBlock !== svgRoot) {
        return false;
    }

    if (host.__pxtProtoPath && target === host.__pxtProtoPath) {
        return true;
    }

    const nameFieldRoot = host.getField("function_name")?.getSvgRoot();
    if (nameFieldRoot && nameFieldRoot.contains(target)) {
        return true;
    }

    return false;
}

function bindPrototypeDomEvents(host: PrototypeHostBlock): void {
    if (host.__pxtProtoEventsBound) return;
    const svgRoot = host.getSvgRoot();
    if (!svgRoot) return;
    host.__pxtProtoEventsBound = true;

    const canInteractWithPrototype = () =>
        isEligibleDefinitionBlock(host)
        && !host.isInFlyout
        && !host.workspace?.options?.readOnly;

    svgRoot.addEventListener("pointerdown", (e: PointerEvent) => {
        if (e.button && e.button !== 0) {
            host.__pxtProtoDragArmed = false;
            return;
        }
        const nameField = host.getField("function_name") as any;
        if (!canInteractWithPrototype() || nameField?.isBeingEdited_) {
            host.__pxtProtoDragArmed = false;
            return;
        }
        host.__pxtProtoDragArmed = isTargetInsidePrototype(host, e.target);
    }, true);

    svgRoot.addEventListener("pointerover", (e: PointerEvent) => {
        if (!host.__pxtProtoPath) return;
        if (canInteractWithPrototype() && isTargetInsidePrototype(host, e.target)) {
            host.__pxtProtoPath.classList.add(HOVER_CLASS);
        } else {
            host.__pxtProtoPath.classList.remove(HOVER_CLASS);
        }
    });

    svgRoot.addEventListener("pointerout", (e: PointerEvent) => {
        if (!host.__pxtProtoPath) return;
        if (!canInteractWithPrototype() || !isTargetInsidePrototype(host, e.relatedTarget)) {
            host.__pxtProtoPath.classList.remove(HOVER_CLASS);
        }
    });
}

/**
 * Drag strategy for newly spawned prototype call blocks so reverting (e.g. Escape)
 * during the initial drag-out disposes the uncommitted call block cleanly.
 */
class SpawnedPrototypeCallDragStrategy extends Blockly.dragging.BlockDragStrategy {
    private initialSpawnDrag = true;

    constructor(
        block: Blockly.BlockSvg,
        private readonly sourceDefinition: Blockly.BlockSvg
    ) {
        super(block);
    }

    override drag(newLoc: Blockly.utils.Coordinate, e?: PointerEvent | KeyboardEvent): void {
        super.drag(newLoc, e);
        // Workaround for https://github.com/RaspberryPiFoundation/blockly/issues/9898
        if (!e || e instanceof PointerEvent) {
            const self = this as unknown as DragStrategyInternals;
            self.block.moveDuringDrag(newLoc);
        }
    }

    override revertDrag(): void {
        if (this.initialSpawnDrag) {
            this.initialSpawnDrag = false;
            const self = this as unknown as DragStrategyInternals;
            self.block.setDragging(false);
            self.block.dispose(false);
            if (!this.sourceDefinition.isDisposed()) {
                Blockly.getFocusManager().focusNode(this.sourceDefinition);
            }
            return;
        }
        super.revertDrag();
    }

    override endDrag(e: PointerEvent | KeyboardEvent | undefined, disposition: Blockly.DragDisposition): void {
        super.endDrag(e, disposition);
        this.initialSpawnDrag = false;
    }
}

function spawnCallBlockFromDefinition(defBlock: PrototypeHostBlock & CommonFunctionBlock): Blockly.BlockSvg {
    const workspace = defBlock.workspace;
    const isProc = isProcedureBlock(defBlock);
    const callBlockType = (!isProc && isSeparateProceduresAndFunctionsEnabled())
        ? FUNCTION_CALL_OUTPUT_BLOCK_TYPE
        : FUNCTION_CALL_BLOCK_TYPE;

    const blockDom = Blockly.utils.xml.createElement("block");
    blockDom.setAttribute("type", callBlockType);

    const mutation = Blockly.utils.xml.createElement("mutation");
    mutation.setAttribute("name", defBlock.getName());
    if (defBlock.getFunctionId()) {
        mutation.setAttribute("functionid", defBlock.getFunctionId());
    }
    for (const arg of defBlock.getArguments()) {
        const argNode = Blockly.utils.xml.createElement("arg");
        argNode.setAttribute("name", arg.name);
        argNode.setAttribute("id", arg.id);
        argNode.setAttribute("type", arg.type);
        mutation.appendChild(argNode);
    }
    blockDom.appendChild(mutation);

    const callBlock = Blockly.Xml.domToBlock(blockDom, workspace) as Blockly.BlockSvg;
    const defXY = defBlock.getRelativeToSurfaceXY();
    const bounds = defBlock.__pxtProtoBounds;
    const offsetX = bounds ? (defBlock.RTL ? -bounds.left : bounds.left) : 0;
    const offsetY = bounds ? bounds.top : 0;

    callBlock.moveTo(new Blockly.utils.Coordinate(defXY.x + offsetX, defXY.y + offsetY));
    callBlock.setDragStrategy(new SpawnedPrototypeCallDragStrategy(callBlock, defBlock));
    Blockly.getFocusManager().focusNode(callBlock);
    return callBlock;
}

/**
 * Custom drag strategy on `function_definition` that delegates drags initiated on
 * the inner call prototype to a freshly spawned `function_call` / `function_call_output` block,
 * while drags initiated elsewhere move `function_definition` normally.
 */
class FunctionDefinitionDragStrategy extends DuplicateOnDragStrategy {
    protected override getTargetBlock(): Blockly.BlockSvg {
        const self = this as unknown as DragStrategyInternals;
        const host = self.block as PrototypeHostBlock & CommonFunctionBlock;

        if (host.__pxtProtoDragArmed) {
            host.__pxtProtoDragArmed = false;
            host.__pxtProtoPath?.classList.remove(HOVER_CLASS);

            if (
                isEligibleDefinitionBlock(host)
                && !host.isInFlyout
                && !host.workspace?.options?.readOnly
                && host.workspace.remainingCapacity() > 0
            ) {
                return spawnCallBlockFromDefinition(host);
            }
        }

        return super.getTargetBlock();
    }
}

function ensurePrototypeDragStrategy(host: PrototypeHostBlock): void {
    if ((host as any).dragStrategy instanceof FunctionDefinitionDragStrategy) return;
    host.setDragStrategy(new FunctionDefinitionDragStrategy(host));
}

/**
 * Initializes the draggable call-prototype behavior on a `function_definition` block.
 */
export function initFunctionPrototype(block: Blockly.Block): void {
    if (block instanceof Blockly.BlockSvg) {
        const host = block as PrototypeHostBlock;
        ensurePrototypeDragStrategy(host);
        bindPrototypeDomEvents(host);
    }
}

Blockly.Css.register(`
.${PROTOTYPE_PATH_CLASS} {
    stroke-width: 1.5px;
    cursor: grab;
}
.${PROTOTYPE_PATH_CLASS}:active {
    cursor: grabbing;
}
`);
