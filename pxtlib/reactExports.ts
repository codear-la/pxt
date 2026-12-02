namespace pxt.react {
    /**
     * Returns the host editor's React module instance.
     * Populated at webapp startup so target editor extensions can render JSX natively
     * without bundling duplicate React copies or probing bundler internals.
     */
    export let requireReact: () => any = () =>
        typeof window !== "undefined" ? (window as any).React : undefined;

    /**
     * Returns the host editor's ReactDOM module instance.
     * Populated at webapp startup alongside `requireReact`.
     */
    export let requireReactDOM: () => any = () =>
        typeof window !== "undefined" ? (window as any).ReactDOM : undefined;
}
