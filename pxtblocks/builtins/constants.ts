import * as Blockly from "blockly";
import { createFlyoutGroupLabel, mkVariableFieldBlock } from "../toolbox";
import { setBuiltinHelpInfo } from "../help";
import { getDefsHat } from "../plugins/renderer/constants";
import { GLOBAL_VARIABLE_TYPE, promptCreateVariableWithGlobalToggle } from "./globals";

export const CONSTANT_DEFINITION_BLOCK_TYPE = "constant_definition";
export const CONSTANTS_GET_BLOCK_TYPE = "constants_get";
export const CONSTANT_VARIABLE_TYPE = "constant";

/**
 * Checks whether native constants blocks (`constant_definition`, `constants_get`) are enabled.
 * Enabled by default unless `pxtarget.json` explicitly opts out with `runtime.constantsBlocks: false`.
 */
export function isConstantsBlocksEnabled(): boolean {
    return !(pxt.appTarget && pxt.appTarget.runtime && pxt.appTarget.runtime.constantsBlocks === false);
}

function getConstantBlockColour(): string | undefined {
    const varColor = pxt.toolbox.getNamespaceColor("variables");
    if (!varColor) return undefined;
    const parsed = Blockly.utils.colour.parse(varColor);
    return parsed ? Blockly.utils.colour.blend("#000000", parsed, 0.25) : varColor;
}

/**
 * Registers Blockly block definitions for `constant_definition` and `constants_get`.
 */
export function initConstants(): void {
    const msg = Blockly.Msg;
    const defaultVar = msg.VARIABLES_DEFAULT_NAME || lf("{id:var}item");

    const constDefId = CONSTANT_DEFINITION_BLOCK_TYPE;
    const constDefMeta = pxt.blocks.getBlockDefinition(constDefId);
    const setMsg = (constDefMeta && constDefMeta.block && constDefMeta.block["CONSTANT_DEFINITION"])
        || msg.VARIABLES_SET
        || lf("set %1 to %2");

    Blockly.Blocks[constDefId] = {
        init: function (this: Blockly.BlockSvg) {
            this.jsonInit({
                "type": CONSTANT_DEFINITION_BLOCK_TYPE,
                "message0": setMsg,
                "args0": [
                    {
                        "type": "field_variable",
                        "name": "VAR",
                        "variable": defaultVar,
                        "variableTypes": [CONSTANT_VARIABLE_TYPE],
                        "defaultType": CONSTANT_VARIABLE_TYPE
                    },
                    {
                        "type": "input_value",
                        "name": "VALUE",
                        "ariaLabelText": lf("value to set")
                    }
                ],
                "inputsInline": true,
                "style": "variable_blocks",
                "tooltip": "%{BKY_VARIABLES_SET_TOOLTIP}",
                "helpUrl": "%{BKY_VARIABLES_SET_HELPURL}"
            });
            (this as any).hat = getDefsHat();

            if (constDefMeta) {
                setBuiltinHelpInfo(this, constDefId);
            }
            const constantColor = getConstantBlockColour();
            if (constantColor) {
                this.setColour(constantColor);
            }
        },
        customContextMenu: function (this: Blockly.BlockSvg, options: any[]) {
            if (!(this.workspace?.options?.readOnly) && !this.isInFlyout) {
                const varField = this.getField("VAR");
                if (!varField) return;
                const name = varField.getText();
                const varId = varField.getValue();
                const option: any = {
                    enabled: this.workspace.remainingCapacity() > 0,
                    text: lf("Create 'get {0}'", name)
                };
                const xmlField = Blockly.utils.xml.createElement("field");
                xmlField.textContent = name;
                xmlField.setAttribute("name", "VAR");
                if (varId) xmlField.setAttribute("id", varId);
                xmlField.setAttribute("variabletype", CONSTANT_VARIABLE_TYPE);
                const xmlBlock = Blockly.utils.xml.createElement("block");
                xmlBlock.setAttribute("type", CONSTANTS_GET_BLOCK_TYPE);
                xmlBlock.appendChild(xmlField);
                option.callback = Blockly.ContextMenu.callbackFactory(this, xmlBlock);
                options.push(option);
            }
        }
    };

    const constGetId = CONSTANTS_GET_BLOCK_TYPE;
    const constGetMeta = pxt.blocks.getBlockDefinition(constGetId);

    Blockly.Blocks[constGetId] = {
        init: function (this: Blockly.BlockSvg) {
            this.jsonInit({
                "type": CONSTANTS_GET_BLOCK_TYPE,
                "message0": "%1",
                "args0": [
                    {
                        "type": "field_variable",
                        "name": "VAR",
                        "variable": defaultVar,
                        "variableTypes": [CONSTANT_VARIABLE_TYPE],
                        "defaultType": CONSTANT_VARIABLE_TYPE
                    }
                ],
                "output": null,
                "style": "variable_blocks",
                "tooltip": "%{BKY_VARIABLES_GET_TOOLTIP}",
                "helpUrl": "%{BKY_VARIABLES_GET_HELPURL}"
            });

            if (constGetMeta) {
                setBuiltinHelpInfo(this, constGetId);
            }
            const constantColor = getConstantBlockColour();
            if (constantColor) {
                this.setColour(constantColor);
            }
        },
        customContextMenu: function (this: Blockly.BlockSvg, options: any[]) {
            if (!(this.workspace?.options?.readOnly) && !this.isInFlyout) {
                const varField = this.getField("VAR");
                if (!varField) return;
                const name = varField.getText();
                const varId = varField.getValue();
                const createSetTemplate = msg.VARIABLES_GET_CREATE_SET || lf("Create 'set %1'");
                const option: any = {
                    enabled: this.workspace.remainingCapacity() > 0,
                    text: createSetTemplate.replace("%1", name)
                };
                const xmlField = Blockly.utils.xml.createElement("field");
                xmlField.textContent = name;
                xmlField.setAttribute("name", "VAR");
                if (varId) xmlField.setAttribute("id", varId);
                xmlField.setAttribute("variabletype", CONSTANT_VARIABLE_TYPE);
                const xmlBlock = Blockly.utils.xml.createElement("block");
                xmlBlock.setAttribute("type", CONSTANT_DEFINITION_BLOCK_TYPE);
                xmlBlock.appendChild(xmlField);
                option.callback = Blockly.ContextMenu.callbackFactory(this, xmlBlock);
                options.push(option);
            }
        }
    };
}

/**
 * Opens the Blockly creation dialog for a `"constant"` variable with a localized constant prompt title.
 */
export function promptCreateConstant(workspace: Blockly.WorkspaceSvg, onCreated?: (name?: string) => void): void {
    if (!workspace || !Blockly.Variables) return;
    const prevTitle = Blockly.Msg.NEW_VARIABLE_TITLE;
    Blockly.Msg.NEW_VARIABLE_TITLE = pxt.Util.rlf("New constant name:");
    Blockly.Variables.createVariableButtonHandler(workspace, (name?: string) => {
        if (prevTitle !== undefined) {
            Blockly.Msg.NEW_VARIABLE_TITLE = prevTitle;
        }
        if (onCreated) {
            onCreated(name);
        }
    }, CONSTANT_VARIABLE_TYPE);
}

function isConstantFieldVariable(field: Blockly.FieldVariable): boolean {
    const getVarTypes = (field as any).getVariableTypes;
    const varTypes: string[] = typeof getVarTypes === "function" ? getVarTypes.call(field) : [];
    if (varTypes.length === 1 && varTypes[0] === CONSTANT_VARIABLE_TYPE) {
        return true;
    }
    const sourceType = field.getSourceBlock()?.type;
    return sourceType === CONSTANT_DEFINITION_BLOCK_TYPE || sourceType === CONSTANTS_GET_BLOCK_TYPE;
}

/**
 * Adapts dropdown option labels on `FieldVariable` when bound to `"constant"` variables.
 */
export function customizeConstantVariableDropdown(
    field: Blockly.FieldVariable,
    options: Blockly.MenuOption[]
): Blockly.MenuOption[] {
    if (!isConstantFieldVariable(field)) {
        return options;
    }

    return options.map(opt => {
        if (!Array.isArray(opt)) return opt;
        const id = opt[1];
        if (id === "CREATE_VARIABLE") {
            return [pxt.Util.rlf("New constant..."), id] as Blockly.MenuOption;
        }
        if (id === "RENAME_VARIABLE_ID") {
            return [pxt.Util.rlf("Rename constant..."), id] as Blockly.MenuOption;
        }
        if (id === "DELETE_VARIABLE_ID") {
            const label = pxt.Util.rlf("Delete the \"%1\" constant").replace("%1", field.getText());
            return [label, id] as Blockly.MenuOption;
        }
        return opt;
    });
}

/**
 * Handles `CREATE_VARIABLE`, `RENAME_VARIABLE_ID`, and `DELETE_VARIABLE_ID` selections on `FieldVariable`
 * so constant fields create/rename/delete `"constant"`-typed variables with localized constant dialogs.
 */
export function handleConstantFieldVariableSelection(
    field: Blockly.FieldVariable,
    menu: Blockly.Menu,
    menuItem: Blockly.MenuItem,
    superOnItemSelected: (menu: Blockly.Menu, menuItem: Blockly.MenuItem) => void
): boolean {
    const sourceBlock = field.getSourceBlock();
    if (!sourceBlock || sourceBlock.isDeadOrDying()) {
        return false;
    }

    const isConst = isConstantFieldVariable(field);
    const getVarTypes = (field as any).getVariableTypes;
    const varTypes: string[] = typeof getVarTypes === "function" ? getVarTypes.call(field) : [];
    const defaultType = isConst
        ? CONSTANT_VARIABLE_TYPE
        : (varTypes.length === 1 ? varTypes[0] : "");
    const id = menuItem.getValue();

    if (id === "CREATE_VARIABLE") {
        const ws = sourceBlock.workspace as Blockly.WorkspaceSvg;
        if (isConst) {
            promptCreateConstant(ws, name => {
                if (!name) return;
                const newVar = ws.getVariableMap().getVariable(name, CONSTANT_VARIABLE_TYPE);
                if (newVar) {
                    field.setValue(newVar.getId());
                }
            });
            return true;
        }

        promptCreateVariableWithGlobalToggle(
            ws,
            (_name, _isGlobal, createdVarId) => {
                if (createdVarId) {
                    field.setValue(createdVarId);
                }
            },
            defaultType === GLOBAL_VARIABLE_TYPE,
            sourceBlock
        );
        return true;
    }

    if (isConst && (id === "RENAME_VARIABLE_ID" || id === "DELETE_VARIABLE_ID")) {
        const prevRename = Blockly.Msg.RENAME_VARIABLE_TITLE;
        const prevDelete = Blockly.Msg.DELETE_VARIABLE_CONFIRMATION;
        Blockly.Msg.RENAME_VARIABLE_TITLE = pxt.Util.rlf("Rename all '%1' constants to:");
        Blockly.Msg.DELETE_VARIABLE_CONFIRMATION = pxt.Util.rlf("Delete %1 uses of the \"%2\" constant?");
        try {
            superOnItemSelected(menu, menuItem);
        } finally {
            if (prevRename !== undefined) Blockly.Msg.RENAME_VARIABLE_TITLE = prevRename;
            if (prevDelete !== undefined) Blockly.Msg.DELETE_VARIABLE_CONFIRMATION = prevDelete;
        }
        return true;
    }

    return false;
}

/**
 * Generates the Constants flyout button and dynamic blocks (`constant_definition`, `constants_get`)
 * for the Variables toolbox category when `constantsBlocks` is enabled.
 */
export function createConstantsFlyoutBlocks(workspace: Blockly.WorkspaceSvg): HTMLElement[] {
    if (!isConstantsBlocksEnabled()) {
        return [];
    }

    const xmlList: HTMLElement[] = [];

    const button = document.createElement("button") as HTMLElement;
    button.setAttribute("text", pxt.Util.rlf("Create a constant"));
    button.setAttribute("callbackKey", "CREATE_CONSTANT");

    workspace.registerButtonCallback("CREATE_CONSTANT", function (btn) {
        promptCreateConstant(btn.getTargetWorkspace());
    });

    xmlList.push(button);

    const constantModelList = workspace.getVariableMap().getVariablesOfType(CONSTANT_VARIABLE_TYPE).slice();
    if (constantModelList.length > 0) {
        const mostRecentConstant = constantModelList[constantModelList.length - 1];

        if (Blockly.Blocks[CONSTANT_DEFINITION_BLOCK_TYPE] || Blockly.Blocks[CONSTANTS_GET_BLOCK_TYPE]) {
            xmlList.push(createFlyoutGroupLabel(pxt.Util.rlf("Your Constants")));
        }

        if (Blockly.Blocks[CONSTANT_DEFINITION_BLOCK_TYPE]) {
            const defBlock = mkVariableFieldBlock(
                CONSTANT_DEFINITION_BLOCK_TYPE,
                mostRecentConstant.getId(),
                CONSTANT_VARIABLE_TYPE,
                mostRecentConstant.getName(),
                false
            );
            defBlock.setAttribute("gap", "24");
            const value = Blockly.utils.xml.createElement("value");
            value.setAttribute("name", "VALUE");
            const shadow = Blockly.utils.xml.createElement("shadow");
            shadow.setAttribute("type", "math_number");
            const field = Blockly.utils.xml.createElement("field");
            field.setAttribute("name", "NUM");
            field.appendChild(document.createTextNode("0"));
            shadow.appendChild(field);
            value.appendChild(shadow);
            defBlock.appendChild(value);
            xmlList.push(defBlock);
        }

        constantModelList.sort(Blockly.Variables.compareByName);
        for (let i = 0; i < constantModelList.length; i++) {
            const constant = constantModelList[i];
            if (Blockly.Blocks[CONSTANTS_GET_BLOCK_TYPE]) {
                const getBlock = mkVariableFieldBlock(
                    CONSTANTS_GET_BLOCK_TYPE,
                    constant.getId(),
                    CONSTANT_VARIABLE_TYPE,
                    constant.getName(),
                    false
                );
                getBlock.setAttribute("gap", i === constantModelList.length - 1 ? "24" : "8");
                xmlList.push(getBlock);
            }
        }
    }

    return xmlList;
}
