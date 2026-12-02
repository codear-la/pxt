import * as React from "react";
import * as ReactDOM from "react-dom";

/**
 * Exposes the host webapp's React and ReactDOM instances on the global scope
 * (`window.React`, `window.ReactDOM`) and via `pxt.react.requireReact()` /
 * `pxt.react.requireReactDOM()` so any target editor extension (`editor.js`)
 * can author and mount React components directly.
 */
export function registerReactExports(): void {
    const globalScope: any = typeof window !== "undefined"
        ? window
        : (typeof globalThis !== "undefined" ? globalThis : self);

    if (globalScope) {
        globalScope.React = React;
        globalScope.ReactDOM = ReactDOM;
    }

    if (typeof pxt !== "undefined") {
        if (!pxt.react) {
            (pxt as any).react = {};
        }
        pxt.react.requireReact = () => React;
        pxt.react.requireReactDOM = () => ReactDOM;
    }
}
