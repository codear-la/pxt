import * as Blockly from "blockly";
import { getFunctionCallReturnCheck } from "../functions/proceduresAndFunctions";
import { getIfExpressionReturnCheck } from "../logic/ifExpression";

type Shape = Blockly.blockRendering.BaseShape | Blockly.blockRendering.DynamicShape | null;
/**
 * Register custom block shapes
 */
const CUSTOM_SHAPES = {
    FIELD: 0, // special value for fields, not blocks
    OCTAGONAL: 11, // Start from 10 onwards to avoid conflicts
    PUZZLE: 12,
    TRAPEZOIDAL: 13,
    ITRAPEZOIDAL: 14,
    LARROW: 15,
    RARROW: 16
} as const;

/**
 * Returns the Blockly hat style for top-level definition/event blocks
 * based on `runtime.defsTypeShape` ('squared' by default, or 'hatted').
 */
export function getDefsHat(): string {
    return pxt.appTarget?.runtime?.defsTypeShape === 'hatted' ? 'cap' : '';
}

/**
 * Returns whether ending statement blocks (`return`, `break`, `continue`)
 * should expose a bottom continuation notch. Defaults to `true` unless
 * `runtime.endingBlocksNoContinuation` is explicitly set to `true`.
 */
export function shouldAllowEndingBlockContinuation(): boolean {
    return !(pxt.appTarget?.runtime?.endingBlocksNoContinuation === true);
}

export class ConstantProvider extends Blockly.zelos.ConstantProvider {
    declare SHAPES: Blockly.zelos.ConstantProvider['SHAPES'] & typeof CUSTOM_SHAPES;
    OCTAGONAL: Shape = null;
    PUZZLE: Shape = null;
    TRAPEZOIDAL: Shape = null;
    ITRAPEZOIDAL: Shape = null;
    LARROW: Shape = null;
    RARROW: Shape = null;

    /**
     * Data URI of svg for collapsing a block.
     */
    static COLLAPSE_IMAGE_DATAURI = "data:image/svg+xml,%3C%3Fxml version='1.0' encoding='UTF-8'%3F%3E%3Csvg enable-background='new 0 0 24 24' version='1.1' viewBox='0 0 24 24' xml:space='preserve' xmlns='http://www.w3.org/2000/svg'%3E%3Cstyle type='text/css'%3E .st0%7Bfill:%23CF8B17;%7D .st1%7Bfill:%23FFFFFF;%7D%0A%3C/style%3E%3Ctitle%3Erepeat%3C/title%3E%3Ccircle cx='12' cy='12' r='10.503' fill='none' stroke='%23fff' stroke-linecap='square' stroke-linejoin='round' stroke-width='2'/%3E%3Cg transform='matrix(.0086269 0 0 -.0086269 4.8224 17.354)'%3E%3Cpath d='m1611 367.42q0 53-37 90l-651 651q-38 38-91 38-54 0-90-38l-651-651q-38-36-38-90 0-53 38-91l74-75q39-37 91-37 53 0 90 37l486 486 486-486q37-37 90-37 52 0 91 37l75 75q37 39 37 91z' fill='%23fff'/%3E%3C/g%3E%3C/svg%3E%0A";

    /**
    * Data URI of svg for expanding a collapsed block.
    */
    static EXPAND_IMAGE_DATAURI = "data:image/svg+xml,%3C%3Fxml version='1.0' encoding='UTF-8'%3F%3E%3Csvg enable-background='new 0 0 24 24' version='1.1' viewBox='0 0 24 24' xml:space='preserve' xmlns='http://www.w3.org/2000/svg'%3E%3Cstyle type='text/css'%3E .st0%7Bfill:%23CF8B17;%7D .st1%7Bfill:%23FFFFFF;%7D%0A%3C/style%3E%3Ctitle%3Erepeat%3C/title%3E%3Ccircle cx='12' cy='12' r='10.503' fill='none' stroke='%23fff' stroke-linecap='square' stroke-linejoin='round' stroke-width='2'/%3E%3Cg transform='matrix(.0086269 0 0 -.0086269 4.8224 17.654)'%3E%3Cpath d='m1611 832q0-53-37-90l-651-651q-38-38-91-38-54 0-90 38l-651 651q-38 36-38 90 0 53 38 91l74 75q39 37 91 37 53 0 90-37l486-486 486 486q37 37 90 37 52 0 91-37l75-75q37-39 37-91z' fill='%23fff'/%3E%3C/g%3E%3C/svg%3E%0A";

    FIELD_TEXT_FONTFAMILY = '"Consolas", "Monaco", "Menlo", "Ubuntu Mono", "source-code-pro", monospace';
    FIELD_TEXT_FONTWEIGHT = '600';

    /**
     * Color of the glow outline around highlighted blocks.
     */
    HIGHLIGHT_GLOW_COLOUR = '#FFF200';

    ERROR_HIGHLIGHT_GLOW_COLOR = '#FF0000';

    /**
     * The width of the glow outline around highlighted blocks.
     */
    HIGHLIGHT_GLOW_SIZE = 1.1;

    /**
     * Radius of SVG path for ellipses in collapsed blocks.
     */
    ELLIPSES_RADIUS = 6;

    /**
     * Spacing of ellipses in collapsed blocks.
     */
    ELLIPSES_SPACING = 8;

    highlightOutlineFilterId?: string;
    highlightOutlineFilter?: SVGElement;

    errorOutlineFilterId?: string;
    errorOutlineFilter?: SVGElement;

    embossFilterOverride?: SVGElement;

    ellipses = this.makeEllipses();

    constructor() {
        super();

        // Merge the runtime values onto this.SHAPES
        this.SHAPES = {
            ...this.SHAPES,
            ...CUSTOM_SHAPES,
        };

        this.setPaddings(this.SHAPES.OCTAGONAL, {
            [this.SHAPES.FIELD]: 5,
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 5,
            [this.SHAPES.SQUARE]: 5,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 5,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        }, {
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 3,
            [this.SHAPES.SQUARE]: 3,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 3,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        });

        this.setPaddings(this.SHAPES.PUZZLE, {
            [this.SHAPES.FIELD]: 6,
            [this.SHAPES.HEXAGONAL]: 6,
            [this.SHAPES.ROUND]: 6,
            [this.SHAPES.SQUARE]: 6,
            [this.SHAPES.OCTAGONAL]: 6,
            [this.SHAPES.PUZZLE]: 6,
            [this.SHAPES.TRAPEZOIDAL]: 6,
            [this.SHAPES.ITRAPEZOIDAL]: 6,
            [this.SHAPES.LARROW]: 6,
            [this.SHAPES.RARROW]: 6
        }, {
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 3,
            [this.SHAPES.SQUARE]: 2,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 2,
            [this.SHAPES.TRAPEZOIDAL]: 2,
            [this.SHAPES.ITRAPEZOIDAL]: 2,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        });

        this.setPaddings(this.SHAPES.TRAPEZOIDAL, {
            [this.SHAPES.FIELD]: 6,
            [this.SHAPES.HEXAGONAL]: 6,
            [this.SHAPES.ROUND]: 6,
            [this.SHAPES.SQUARE]: 6,
            [this.SHAPES.OCTAGONAL]: 6,
            [this.SHAPES.PUZZLE]: 6,
            [this.SHAPES.TRAPEZOIDAL]: 6,
            [this.SHAPES.ITRAPEZOIDAL]: 6,
            [this.SHAPES.LARROW]: 6,
            [this.SHAPES.RARROW]: 6
        }, {
            [this.SHAPES.HEXAGONAL]: 3,
            [this.SHAPES.ROUND]: 6,
            [this.SHAPES.SQUARE]: 3,
            [this.SHAPES.OCTAGONAL]: 3,
            [this.SHAPES.PUZZLE]: 3,
            [this.SHAPES.TRAPEZOIDAL]: 2,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 3,
            [this.SHAPES.RARROW]: 3
        });

        this.setPaddings(this.SHAPES.ITRAPEZOIDAL, {
            [this.SHAPES.FIELD]: 6,
            [this.SHAPES.HEXAGONAL]: 6,
            [this.SHAPES.ROUND]: 6,
            [this.SHAPES.SQUARE]: 6,
            [this.SHAPES.OCTAGONAL]: 6,
            [this.SHAPES.PUZZLE]: 6,
            [this.SHAPES.TRAPEZOIDAL]: 6,
            [this.SHAPES.ITRAPEZOIDAL]: 6,
            [this.SHAPES.LARROW]: 6,
            [this.SHAPES.RARROW]: 6
        }, {
            [this.SHAPES.HEXAGONAL]: 3,
            [this.SHAPES.ROUND]: 6,
            [this.SHAPES.SQUARE]: 3,
            [this.SHAPES.OCTAGONAL]: 3,
            [this.SHAPES.PUZZLE]: 3,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 2,
            [this.SHAPES.LARROW]: 3,
            [this.SHAPES.RARROW]: 3
        });

        this.setPaddings(this.SHAPES.LARROW, {
            [this.SHAPES.FIELD]: 4,
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 5,
            [this.SHAPES.SQUARE]: 5,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 5,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        }, {
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 4,
            [this.SHAPES.SQUARE]: 3,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 3,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        });

        this.setPaddings(this.SHAPES.RARROW, {
            [this.SHAPES.FIELD]: 4,
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 5,
            [this.SHAPES.SQUARE]: 5,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 5,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        }, {
            [this.SHAPES.HEXAGONAL]: 2,
            [this.SHAPES.ROUND]: 4,
            [this.SHAPES.SQUARE]: 3,
            [this.SHAPES.OCTAGONAL]: 2,
            [this.SHAPES.PUZZLE]: 3,
            [this.SHAPES.TRAPEZOIDAL]: 3,
            [this.SHAPES.ITRAPEZOIDAL]: 3,
            [this.SHAPES.LARROW]: 2,
            [this.SHAPES.RARROW]: 2
        });
    }

    override init(): void {
        super.init();
        this.OCTAGONAL = this.makeOctagonal();
        this.PUZZLE = this.makePuzzle();
        this.TRAPEZOIDAL = this.makeTrapezoidal();
        this.ITRAPEZOIDAL = this.makeITrapezoidal();
        this.LARROW = this.makeLArrow();
        this.RARROW = this.makeRArrow();
    }

    private setPaddings(paddedShape: number, forOthersInside: Record<number, number>, forInsideOthers: Record<number, number>) {
        const allShapes = Object.keys(this.SHAPES) as (keyof typeof this.SHAPES)[];

        for (const shapeName of allShapes) {
            const shape = this.SHAPES[shapeName];
            if (!this.SHAPE_IN_SHAPE_PADDING[paddedShape]) {
                this.SHAPE_IN_SHAPE_PADDING[paddedShape] = {};
            }
            if (!this.SHAPE_IN_SHAPE_PADDING[shape]) {
                this.SHAPE_IN_SHAPE_PADDING[shape] = {};
            }
            this.SHAPE_IN_SHAPE_PADDING[paddedShape][shape] = (forOthersInside[shape] ?? 1) * this.GRID_UNIT;
            this.SHAPE_IN_SHAPE_PADDING[shape][paddedShape] = (forInsideOthers[shape] ?? 1) * this.GRID_UNIT;
        }
    }

    override createDom(svg: SVGElement, selector: string, injectionDivIfIsParent?: HTMLElement,): void {
        super.createDom(svg, selector, injectionDivIfIsParent);

        const defs = Blockly.utils.dom.createSvgElement(Blockly.utils.Svg.DEFS, {}, svg);

        this.highlightOutlineFilter = this.createHighlight(defs, "blocklyHighlightedGlowFilter", this.HIGHLIGHT_GLOW_COLOUR);
        this.highlightOutlineFilterId = this.highlightOutlineFilter.id;

        this.errorOutlineFilter = this.createHighlight(defs, "blocklyErrorHighlightedGlowFilter", this.ERROR_HIGHLIGHT_GLOW_COLOR);
        this.errorOutlineFilterId = this.errorOutlineFilter.id;

        this.embossFilterOverride = this.createOutline(defs, "blocklyBubbleEmbossGlowFilter")
        this.embossFilterId = this.embossFilterOverride.id
    }

    dispose(): void {
        super.dispose();

        if (this.highlightOutlineFilter) {
            Blockly.utils.dom.removeNode(this.highlightOutlineFilter);
        }
    }

    makeEllipses() {
        const r = this.ELLIPSES_RADIUS;
        const spacing = this.ELLIPSES_SPACING;

        let mainPath = "";
        for (let i = 0; i < 3; i++) {
            mainPath += Blockly.utils.svgPaths.moveBy(spacing, 0)
                + Blockly.utils.svgPaths.arc('a', '180 1,1', r,
                    Blockly.utils.svgPaths.point(r * 2, 0));
        }
        for (let i = 0; i < 3; i++) {
            mainPath += Blockly.utils.svgPaths.arc('a', '180 1,1', r,
                Blockly.utils.svgPaths.point(- r * 2, 0))
                + Blockly.utils.svgPaths.moveBy(-spacing, 0);
        }

        return mainPath;
    };

    /**
     * Builds an octagonal dynamic shape with 45-degree chamfered corners and a
     * straight vertical edge in the middle.
     */
    protected makeOctagonal(): Blockly.blockRendering.DynamicShape {
        const maxWidth = this.MAX_DYNAMIC_CONNECTION_SHAPE_WIDTH;

        const makeMainPath = (height: number, up: boolean, right: boolean): string => {
            const halfHeight = height / 2;
            const width = Math.min(halfHeight, maxWidth);
            const bevel = width * 0.6;
            const direction = up ? -1 : 1;
            const xDir = right ? 1 : -1;

            return Blockly.utils.svgPaths.line([
                Blockly.utils.svgPaths.point(xDir * bevel, direction * bevel),
                Blockly.utils.svgPaths.point(0, direction * (height - bevel * 2)),
                Blockly.utils.svgPaths.point(-xDir * bevel, direction * bevel),
            ]);
        };

        return {
            type: this.SHAPES.OCTAGONAL,
            isDynamic: true,
            width(height: number): number {
                const halfHeight = height / 2;
                return Math.min(halfHeight, maxWidth) * 0.6;
            },
            height(height: number): number {
                return height;
            },
            connectionOffsetY(connectionHeight: number): number {
                return connectionHeight / 2;
            },
            connectionOffsetX(connectionWidth: number): number {
                return -connectionWidth;
            },
            pathDown(height: number): string {
                return makeMainPath(height, false, false);
            },
            pathUp(height: number): string {
                return makeMainPath(height, true, false);
            },
            pathRightDown(height: number): string {
                return makeMainPath(height, false, true);
            },
            pathRightUp(height: number): string {
                return makeMainPath(height, true, true);
            },
        };
    }

    /**
     * Builds a puzzle dynamic shape with a centered pointed puzzle tab on the left
     * edge and a semicircular rounded cap on the right edge.
     */
    protected makePuzzle(): Blockly.blockRendering.DynamicShape {
        const maxWidth = this.MAX_DYNAMIC_CONNECTION_SHAPE_WIDTH;
        const maxHeight = maxWidth * 2;

        const makeTabPath = (height: number, up: boolean, right: boolean): string => {
            const halfHeight = height / 2;
            const tabWidth = Math.min(halfHeight, maxWidth * 0.5);
            const shoulder = tabWidth * 0.4;
            const tip = tabWidth * 0.6;
            const tabHalfHeight = Math.min(halfHeight * 0.5, maxWidth * 0.3);
            const straight = halfHeight - tabHalfHeight;
            const direction = up ? -1 : 1;
            const xDir = right ? 1 : -1;

            return Blockly.utils.svgPaths.line([
                Blockly.utils.svgPaths.point(0, direction * straight),
                Blockly.utils.svgPaths.point(xDir * shoulder, 0),
                Blockly.utils.svgPaths.point(xDir * tip, direction * tabHalfHeight),
                Blockly.utils.svgPaths.point(-xDir * tip, direction * tabHalfHeight),
                Blockly.utils.svgPaths.point(-xDir * shoulder, 0),
                Blockly.utils.svgPaths.point(0, direction * straight),
            ]);
        };

        const makeRoundedPath = (height: number, up: boolean, right: boolean): string => {
            const vertical = height > maxHeight ? height - maxHeight : 0;
            const radius = (height > maxHeight ? maxHeight : height) / 2;
            const sweepFlag = right === up ? '0' : '1';

            return (
                Blockly.utils.svgPaths.arc(
                    'a',
                    `0 0,${sweepFlag}`,
                    radius,
                    Blockly.utils.svgPaths.point((right ? 1 : -1) * radius, (up ? -1 : 1) * radius)
                ) +
                Blockly.utils.svgPaths.lineOnAxis('v', (up ? -1 : 1) * vertical) +
                Blockly.utils.svgPaths.arc(
                    'a',
                    `0 0,${sweepFlag}`,
                    radius,
                    Blockly.utils.svgPaths.point((right ? -1 : 1) * radius, (up ? -1 : 1) * radius)
                )
            );
        };

        return {
            type: this.SHAPES.PUZZLE,
            isDynamic: true,
            width(height: number): number {
                const halfHeight = height / 2;
                return Math.min(halfHeight, maxWidth);
            },
            height(height: number): number {
                return height;
            },
            connectionOffsetY(connectionHeight: number): number {
                return connectionHeight / 2;
            },
            connectionOffsetX(connectionWidth: number): number {
                return -connectionWidth;
            },
            pathDown(height: number): string {
                return makeTabPath(height, false, false);
            },
            pathUp(height: number): string {
                return makeTabPath(height, true, false);
            },
            pathRightDown(height: number): string {
                return makeRoundedPath(height, false, true);
            },
            pathRightUp(height: number): string {
                return makeRoundedPath(height, true, true);
            },
        };
    }

    /**
     * Builds a trapezoidal dynamic shape with slanted left and right edges
     * (narrower top, wider bottom).
     */
    protected makeTrapezoidal(): Blockly.blockRendering.DynamicShape {
        return this.buildTrapezoidalShape(this.SHAPES.TRAPEZOIDAL, false);
    }

    /**
     * Builds an inverse trapezoidal dynamic shape with slanted left and right edges
     * (wider top, narrower bottom).
     */
    protected makeITrapezoidal(): Blockly.blockRendering.DynamicShape {
        return this.buildTrapezoidalShape(this.SHAPES.ITRAPEZOIDAL, true);
    }

    private buildTrapezoidalShape(shapeType: number, inverse: boolean): Blockly.blockRendering.DynamicShape {
        const maxWidth = this.MAX_DYNAMIC_CONNECTION_SHAPE_WIDTH;

        const getSlant = (height: number): number => {
            return Math.min(height * 0.35, maxWidth * 0.6);
        };

        const makeMainPath = (height: number, up: boolean, right: boolean): string => {
            const slant = getSlant(height);
            const direction = up ? -1 : 1;
            const xDir = right ? 1 : -1;

            // Zelos expects every dynamic side path to have net dx === 0 so
            // drawFlatTop_, drawFlatBottom_, and the closing 'z' align cleanly.
            const horizontalFirst = inverse ? !up : up;
            if (horizontalFirst) {
                return Blockly.utils.svgPaths.line([
                    Blockly.utils.svgPaths.point(xDir * slant, 0),
                    Blockly.utils.svgPaths.point(-xDir * slant, direction * height),
                ]);
            }
            return Blockly.utils.svgPaths.line([
                Blockly.utils.svgPaths.point(xDir * slant, direction * height),
                Blockly.utils.svgPaths.point(-xDir * slant, 0),
            ]);
        };

        return {
            type: shapeType,
            isDynamic: true,
            width(height: number): number {
                return getSlant(height);
            },
            height(height: number): number {
                return height;
            },
            connectionOffsetY(connectionHeight: number): number {
                return connectionHeight / 2;
            },
            connectionOffsetX(connectionWidth: number): number {
                return -connectionWidth;
            },
            pathDown(height: number): string {
                return makeMainPath(height, false, false);
            },
            pathUp(height: number): string {
                return makeMainPath(height, true, false);
            },
            pathRightDown(height: number): string {
                return makeMainPath(height, false, true);
            },
            pathRightUp(height: number): string {
                return makeMainPath(height, true, true);
            },
        };
    }

    /**
     * Builds a left-pointing arrow shape (pointed hexagonal left edge, squared right edge).
     */
    protected makeLArrow(): Blockly.blockRendering.DynamicShape {
        return this.buildArrowShape(this.SHAPES.LARROW, false);
    }

    /**
     * Builds a right-pointing arrow shape (squared left edge, pointed hexagonal right edge).
     */
    protected makeRArrow(): Blockly.blockRendering.DynamicShape {
        return this.buildArrowShape(this.SHAPES.RARROW, true);
    }

    private buildArrowShape(shapeType: number, pointRight: boolean): Blockly.blockRendering.DynamicShape {
        const maxWidth = this.MAX_DYNAMIC_CONNECTION_SHAPE_WIDTH;

        const makePointedPath = (height: number, up: boolean, right: boolean): string => {
            const halfHeight = height / 2;
            const width = Math.min(halfHeight, maxWidth);
            const direction = up ? -1 : 1;
            const xDir = right ? 1 : -1;

            return Blockly.utils.svgPaths.line([
                Blockly.utils.svgPaths.point(xDir * width, direction * halfHeight),
                Blockly.utils.svgPaths.point(-xDir * width, direction * halfHeight),
            ]);
        };

        const makeSquaredPath = (height: number, up: boolean): string => {
            return Blockly.utils.svgPaths.lineOnAxis('v', (up ? -1 : 1) * height);
        };

        return {
            type: shapeType,
            isDynamic: true,
            width(height: number): number {
                const halfHeight = height / 2;
                return Math.min(halfHeight, maxWidth);
            },
            height(height: number): number {
                return height;
            },
            connectionOffsetY(connectionHeight: number): number {
                return connectionHeight / 2;
            },
            connectionOffsetX(connectionWidth: number): number {
                return -connectionWidth;
            },
            pathDown(height: number): string {
                return pointRight ? makeSquaredPath(height, false) : makePointedPath(height, false, false);
            },
            pathUp(height: number): string {
                return pointRight ? makeSquaredPath(height, true) : makePointedPath(height, true, false);
            },
            pathRightDown(height: number): string {
                return pointRight ? makePointedPath(height, false, true) : makeSquaredPath(height, false);
            },
            pathRightUp(height: number): string {
                return pointRight ? makePointedPath(height, true, true) : makeSquaredPath(height, true);
            },
        };
    }

    override getCSS_(selector: string) {
        const css = super.getCSS_(selector);

        return css.concat([
            // Connection indicator.
            selector + ' .blocklyConnectionIndicator, ' + selector + ' .blocklyInputConnectionIndicator {',
            'fill: #ff0000;',
            'stroke: #ffff00;',
            'stroke-width: 3px;',
            '}',
            selector + ' .blocklyConnectionIndicator {',
            'display: none;',
            '}',
            selector + ' .blocklyBlockDragSurface > g > .blocklyDraggable > .blocklyConnectionIndicator {',
            'display: block;',
            '}',
            selector + ' .blocklyConnectionLine {',
            'stroke: #ffff00;',
            'stroke-width: 4px;',
            '}',
            selector + ' .blocklyConnectionLine.hidden {',
            'display: none;',
            '}',

            // Flyout heading.
            selector + ' .blocklyFlyoutHeading .blocklyFlyoutLabelText {' +
            'font-size: 1.5rem;',
            '}',

            // The rules below are all to work around a chrome bug where the browser isn't respecting
            // the user-select: none css style on blockly SVG text: https://github.com/microsoft/pxt-arcade/issues/6838
            `${selector} .blocklyText::selection {`,
            `fill: #fff;`,
            `}`,
            `${selector} .blocklyNonEditableField>text::selection,`,
            `${selector} .blocklyEditableField>text::selection,`,
            `${selector} .blocklyNonEditableField>g>text::selection,`,
            `${selector} .blocklyEditableField>g>text::selection {`,
            `fill: #575E75;`,
            `}`,

            // Dropdown field.
            `${selector} .blocklyDropdownText::selection {`,
            `fill: #fff !important;`,
            `}`,

        ])
    }

    protected createHighlight(defs: SVGDefsElement, id: string, color: string) {
        const highlightOutlineFilter = Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FILTER,
            {
                'id': id + this.randomIdentifier,
                'height': '160%',
                'width': '180%',
                'y': '-30%',
                'x': '-40%',
            },
            defs,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEGAUSSIANBLUR,
            { 'in': 'SourceGraphic', 'stdDeviation': this.HIGHLIGHT_GLOW_SIZE },
            highlightOutlineFilter,
        );
        // Set all gaussian blur pixels to 1 opacity before applying flood
        const selectedComponentTransfer = Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FECOMPONENTTRANSFER,
            { 'result': 'outBlur' },
            highlightOutlineFilter,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEFUNCA,
            { 'type': 'table', 'tableValues': '0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1' },
            selectedComponentTransfer,
        );
        // Color the highlight
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEFLOOD,
            {
                'flood-color': color,
                'flood-opacity': 1,
                'result': 'outColor',
            },
            highlightOutlineFilter,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FECOMPOSITE,
            {
                'in': 'outColor',
                'in2': 'outBlur',
                'operator': 'in',
                'result': 'outGlow',
            },
            highlightOutlineFilter,
        );

        return highlightOutlineFilter;
    }

    protected createOutline(defs: SVGDefsElement, id: string) {
        const highlightOutlineFilter = Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FILTER,
            {
                'id': id + this.randomIdentifier,
                'height': '160%',
                'width': '180%',
                'y': '-30%',
                'x': '-40%',
            },
            defs,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEGAUSSIANBLUR,
            { 'in': 'SourceGraphic', 'stdDeviation': 0.92 },
            highlightOutlineFilter,
        );
        // Set all gaussian blur pixels to 1 opacity before applying flood
        const selectedComponentTransfer = Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FECOMPONENTTRANSFER,
            { 'result': 'outBlur' },
            highlightOutlineFilter,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEFUNCA,
            { 'type': 'table', 'tableValues': '0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1' },
            selectedComponentTransfer,
        );
        // Flood the blur with an opacity
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FEFLOOD,
            {
                'flood-color': "#000000",
                'flood-opacity': 0.5,
                'result': 'outColor',
            },
            highlightOutlineFilter,
        );
        Blockly.utils.dom.createSvgElement(
            Blockly.utils.Svg.FECOMPOSITE,
            {
                'in': 'outColor',
                'in2': 'outBlur',
                'operator': 'in',
                'result': 'outGlow',
            },
            highlightOutlineFilter,
        );

        // Stack the flooded blur on top of the original blur
        // to create a darkened outline. Then place the original
        // image on top of the darkened outline.
        const merge = Blockly.utils.dom.createSvgElement(
            'feMerge',
            {},
            highlightOutlineFilter,
        );

        Blockly.utils.dom.createSvgElement(
            'feMergeNode',
            {
                'in': 'outBlur'
            },
            merge,
        );

        Blockly.utils.dom.createSvgElement(
            'feMergeNode',
            {
                'in': 'outGlow'
            },
            merge,
        );

        Blockly.utils.dom.createSvgElement(
            'feMergeNode',
            {
                'in': 'SourceGraphic'
            },
            merge,
        );

        return highlightOutlineFilter;
    }

    override shapeFor(connection: Blockly.RenderedConnection) {
        let config = pxt.appTarget.runtime || {};
        let checks = connection.getCheck();
        const sourceBlock = connection.getSourceBlock();
        if (!checks && connection.type === Blockly.ConnectionType.OUTPUT_VALUE) {
            if (sourceBlock?.type === "function_call_output") {
                checks = getFunctionCallReturnCheck(sourceBlock);
            } else if (sourceBlock?.type === "controls_if_expr") {
                checks = getIfExpressionReturnCheck(sourceBlock);
            } else if (connection.targetConnection) {
                checks = connection.targetConnection.getCheck();
            }
        } else if (!checks && connection.targetConnection) {
            checks = connection.targetConnection.getCheck();
        }
        switch (connection.type) {
            case Blockly.ConnectionType.INPUT_VALUE:
            case Blockly.ConnectionType.OUTPUT_VALUE:
                // The default zelos renderer just inherits the shape from
                // the parent if it's set. Instead, respect the type checks.
                // outputShape = connection.getSourceBlock().getOutputShape();
                // if (outputShape !== null) {
                //     switch (outputShape) {
                //         case this.SHAPES.HEXAGONAL:
                //             return this.HEXAGONAL!;
                //         case this.SHAPES.ROUND:
                //             return this.ROUNDED!;
                //         case this.SHAPES.SQUARE:
                //             return this.SQUARED!;
                //     }
                // }
                // Includes doesn't work in IE.
                let shapeToUseName: pxt.RuntimeOptions['otherTypeShape'] = (config.otherTypeShape || 'rounded');
                if (checks && checks.includes('Boolean')) {
                    shapeToUseName = (config.boolTypeShape || 'hexagonal');
                }
                if (checks && checks.includes('Number')) {
                    shapeToUseName = (config.numberTypeShape || 'rounded');
                }
                if (checks && checks.includes('String')) {
                    shapeToUseName = (config.stringTypeShape || 'rounded');
                }
                if (checks && checks.includes('Array')) {
                    shapeToUseName = (config.arrayTypeShape || 'rounded');
                }
                const shapeMap: Record<string, Shape> = {
                    squared: this.SQUARED,
                    rounded: this.ROUNDED,
                    hexagonal: this.HEXAGONAL,
                    octogonal: this.OCTAGONAL,
                    octagonal: this.OCTAGONAL,
                    trapezoidal: this.TRAPEZOIDAL,
                    itrapezoidal: this.ITRAPEZOIDAL,
                    larrow: this.LARROW,
                    rarrow: this.RARROW,
                    puzzle: this.PUZZLE
                };
                return shapeMap[shapeToUseName] || this.ROUNDED!;
            case Blockly.ConnectionType.PREVIOUS_STATEMENT:
            case Blockly.ConnectionType.NEXT_STATEMENT:
                return this.NOTCH!;
            default:
                throw Error('Unknown type');
        }
    }
}
