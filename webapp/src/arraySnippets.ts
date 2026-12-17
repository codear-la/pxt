import * as toolbox from "./toolbox";

/**
 * Checks whether pure expression array creation blocks (`lists_create_with` and `lists_create_empty`
 * without `variables_set` assignment wrappers) are enabled.
 * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.pureArrayCreateBlocks: false`.
 */
export function isPureArrayCreateBlocksEnabled(): boolean {
    return !(pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.pureArrayCreateBlocks === false);
}

/**
 * Returns the `Create` group block definitions for `CategoryNameID.Arrays`:
 * - When `pureArrayCreateBlocks` is enabled (default): pure expression `lists_create_with` (3 number shadows)
 *   and `lists_create_empty` (`items="0"` with `+` mutator).
 * - When opted out (`pureArrayCreateBlocks: false`): stock MakeCode `variables_set`-wrapped array presets.
 */
export function getArrayCreateSnippets(): toolbox.BlockDefinition[] {
    if (!isPureArrayCreateBlocksEnabled()) {
        return [
            {
                name: "lists_create_with",
                snippetName: "create array",
                attributes: {
                    blockId: "lists_create_with",
                    group: "Create",
                    weight: 90
                },
                blockXml: `<block type="variables_set" gap="8">
                        <field name="VAR" variabletype="">${lf("{id:var}list")}</field>
                        <value name="VALUE">
                            <block type="lists_create_with">
                                <mutation items="2"></mutation>
                                <value name="ADD0">
                                    <shadow type="math_number">
                                        <field name="NUM">0</field>
                                    </shadow>
                                </value>
                                <value name="ADD1">
                                    <shadow type="math_number">
                                        <field name="NUM">1</field>
                                    </shadow>
                                </value>
                            </block>
                        </value>
                    </block>`
            },
            {
                name: "lists_create_with",
                snippetName: "create array",
                attributes: {
                    blockId: "lists_create_with",
                    group: "Create",
                    weight: 89
                },
                blockXml: `<block type="variables_set">
                        <field name="VAR" variabletype="">${lf("{id:var}text list")}</field>
                        <value name="VALUE">
                            <block type="lists_create_with">
                                <mutation items="3"></mutation>
                                <value name="ADD0">
                                    <shadow type="text">
                                        <field name="TEXT">${lf("a")}</field>
                                    </shadow>
                                </value>
                                <value name="ADD1">
                                    <shadow type="text">
                                        <field name="TEXT">${lf("b")}</field>
                                    </shadow>
                                </value>
                                <value name="ADD2">
                                    <shadow type="text">
                                        <field name="TEXT">${lf("c")}</field>
                                    </shadow>
                                </value>
                            </block>
                        </value>
                    </block>`
            },
            {
                name: "lists_create_with",
                snippetName: "create array",
                attributes: {
                    blockId: "lists_create_with",
                    group: "Create",
                    weight: 5
                },
                blockXml: `<block type="lists_create_with">
                        <mutation items="0"></mutation>
                    </block>`
            }
        ];
    }

    return [
        {
            name: "lists_create_with",
            snippetName: "create array",
            attributes: {
                blockId: "lists_create_with",
                group: "Create",
                weight: 90
            },
            blockXml: `<block type="lists_create_with">
                        <mutation items="3"></mutation>
                        <value name="ADD0">
                            <shadow type="math_number">
                                <field name="NUM">0</field>
                            </shadow>
                        </value>
                        <value name="ADD1">
                            <shadow type="math_number">
                                <field name="NUM">1</field>
                            </shadow>
                        </value>
                        <value name="ADD2">
                            <shadow type="math_number">
                                <field name="NUM">2</field>
                            </shadow>
                        </value>
                    </block>`
        },
        {
            name: "lists_create_empty",
            snippetName: "create empty array",
            attributes: {
                blockId: "lists_create_empty",
                group: "Create",
                weight: 89
            },
            blockXml: `<block type="lists_create_with">
                        <mutation items="0"></mutation>
                    </block>`
        }
    ];
}
