/// <reference path="../built/pxtlib.d.ts" />

import * as Blockly from "blockly";

function resolveLocalized(primaryKey: string, fallbackKey?: string): string {
    const strings = pxt.Util?.getLocalizedStrings?.();
    if (strings && strings[primaryKey]) {
        return pxt.Util.rlf(primaryKey);
    }
    if (fallbackKey && strings && strings[fallbackKey]) {
        return pxt.Util.rlf(fallbackKey);
    }
    return pxt.Util.rlf(primaryKey);
}

/**
 * Synchronizes active PXT localized strings into `Blockly.Msg` and Blockly context menu items,
 * covering built-in function, variable, and workspace messages across all theme locales.
 */
export function syncBlocklyTranslations(): void {
    if (typeof pxt === "undefined" || !pxt.Util) return;

    // Ensure cached PXT block definitions reflect the latest localized string map
    pxt.blocks?.clearBlockDefinitionsCache?.();

    const msg = Blockly?.Msg as pxt.Map<string> | undefined;
    if (msg) {
        // Functions & procedures
        msg.FUNCTION_CREATE_NEW = resolveLocalized("Make a Function...");
        msg.FUNCTION_WARNING_DUPLICATE_ARG = resolveLocalized("Functions cannot use the same argument name more than once.");
        msg.FUNCTION_WARNING_ARG_NAME_IS_FUNCTION_NAME = resolveLocalized("Argument names must not be the same as the function name.");
        msg.FUNCTION_WARNING_EMPTY_NAME = resolveLocalized("Function and argument names cannot be empty.");
        msg.FUNCTIONS_DEFAULT_FUNCTION_NAME = resolveLocalized("doSomething");
        msg.FUNCTIONS_DEFAULT_BOOLEAN_ARG_NAME = resolveLocalized("bool");
        msg.FUNCTIONS_DEFAULT_STRING_ARG_NAME = resolveLocalized("text");
        msg.FUNCTIONS_DEFAULT_NUMBER_ARG_NAME = resolveLocalized("num");
        msg.FUNCTIONS_DEFAULT_ARRAY_ARG_NAME = resolveLocalized("{id:var}list", "list");
        msg.FUNCTIONS_DEFAULT_CUSTOM_ARG_NAME = resolveLocalized("arg");
        msg.FUNCTION_FLYOUT_LABEL = resolveLocalized("Your Functions");

        const strings = pxt.Util.getLocalizedStrings?.() || {};
        if (strings["Create 'call %1'"]) {
            msg.FUNCTIONS_CREATE_CALL_OPTION = pxt.Util.rlf("Create 'call %1'");
        } else {
            msg.FUNCTIONS_CREATE_CALL_OPTION = pxt.Util.rlf("Create 'call {0}'", "%1");
        }

        msg.FUNCTIONS_DEFNORETURN_TITLE = resolveLocalized("function");
        msg.FUNCTIONS_DELETE_PARAMETER_BUTTON = resolveLocalized("{id:delete-function-parameter}Delete", "Delete");
        msg.FUNCTIONS_EDIT_OPTION = resolveLocalized("Edit Function");
        msg.FUNCTIONS_CALL_TITLE = resolveLocalized("call");
        msg.FUNCTIONS_GO_TO_DEFINITION_OPTION = resolveLocalized("Go to Definition");

        // Variables
        msg.NEW_VARIABLE_TITLE = resolveLocalized("New variable name:");
        msg.RENAME_VARIABLE = resolveLocalized("Rename variable...");
        msg.RENAME_VARIABLE_TITLE = resolveLocalized("Rename all '%1' variables to:");

        // Standard Blockly context menu & workspace actions
        msg.DUPLICATE_BLOCK = resolveLocalized("{id:block}Duplicate", "Duplicate");
        msg.DUPLICATE_COMMENT = resolveLocalized("Duplicate Comment");
        msg.REMOVE_COMMENT = resolveLocalized("Remove Comment");
        msg.ADD_COMMENT = resolveLocalized("Add Comment");
        msg.EXTERNAL_INPUTS = resolveLocalized("External Inputs");
        msg.INLINE_INPUTS = resolveLocalized("Inline Inputs");
        msg.EXPAND_BLOCK = resolveLocalized("Expand Block");
        msg.COLLAPSE_BLOCK = resolveLocalized("Collapse Block");
        msg.ENABLE_BLOCK = resolveLocalized("Enable Block");
        msg.DISABLE_BLOCK = resolveLocalized("Disable Block");
        msg.DELETE_BLOCK = resolveLocalized("Delete Block");
        msg.DELETE_X_BLOCKS = resolveLocalized("Delete Blocks");
        msg.DELETE_ALL_BLOCKS = resolveLocalized("Delete All Blocks");
        msg.HELP = resolveLocalized("Help");
        msg.CLEAN_UP = resolveLocalized("Format Code", "Format code");
        msg.UNDO = resolveLocalized("Undo");
        msg.REDO = resolveLocalized("Redo");

        // Generic override pass for any Blockly.Msg value or key explicitly customized in strings.json
        for (const key of Object.keys(msg)) {
            const current = msg[key];
            if (typeof current === "string" && strings[current] !== undefined) {
                msg[key] = strings[current];
            } else if (strings[key] !== undefined) {
                msg[key] = strings[key];
            }
        }
    }

    const reg = Blockly?.ContextMenuRegistry?.registry;
    if (reg && typeof reg.getItem === "function") {
        const fmtItem = reg.getItem("pxtFormatCode");
        if (fmtItem) {
            fmtItem.displayText = () => resolveLocalized("Format Code", "Format code");
        }
        const findItem = reg.getItem("pxtWorkspaceFind");
        if (findItem) {
            findItem.displayText = () => resolveLocalized("Find…", "Find...");
        }
    }
}
