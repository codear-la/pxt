/// <reference path="../built/pxtlib.d.ts"/>

import * as fs from "fs";
import * as path from "path";
import * as nodeutil from "./nodeutil";

const LANGUAGES_ROOT = "languages";
const BUILT_LANGUAGES_BUNDLE = path.join("built", "languages.js");

function findLanguageSourceFile(langDir: string, stem: string | undefined): string | undefined {
    if (!stem) return undefined;
    const cleanStem = stem.replace(/\.(ts|js)$/i, "");
    for (const ext of [".ts", ".tsx", ".js"]) {
        const candidate = path.join(langDir, cleanStem + ext);
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return undefined;
}

function collectOrderedTsFiles(langDir: string, ts2langStem: string, lang2tsStem?: string): string[] {
    const allTs = nodeutil.allFiles(langDir, { maxDepth: 4, allowMissing: true })
        .filter(f => /\.tsx?$/i.test(f) && !/\.d\.ts$/i.test(f));

    const entrySet = new Set<string>();
    const ts2File = findLanguageSourceFile(langDir, ts2langStem);
    const lang2File = findLanguageSourceFile(langDir, lang2tsStem);
    if (ts2File) entrySet.add(path.resolve(ts2File));
    if (lang2File) entrySet.add(path.resolve(lang2File));

    const helpers: string[] = [];
    const entries: string[] = [];
    for (const f of allTs) {
        if (entrySet.has(path.resolve(f))) {
            entries.push(f);
        } else {
            helpers.push(f);
        }
    }
    return helpers.concat(entries);
}

async function buildSingleLanguageFolderAsync(
    lang: pxt.customLanguages.NormalizedCustomLanguage,
    dirsToWatch?: string[]
): Promise<string | undefined> {
    const langDir = path.join(LANGUAGES_ROOT, lang.id);
    if (!fs.existsSync(langDir)) {
        pxt.log(`custom language '${lang.id}': directory '${langDir}' not found, skipping CLI bundle`);
        return undefined;
    }

    const ts2File = findLanguageSourceFile(langDir, lang.ts2lang);
    if (!ts2File) {
        pxt.U.userError(`custom language '${lang.id}': required translator file '${lang.ts2lang}.ts' not found in '${langDir}'`);
    }

    const lang2File = findLanguageSourceFile(langDir, lang.lang2ts || `${lang.id}2ts`);
    if (lang2File) {
        pxt.debug(`custom language '${lang.id}': detected reverse translator '${path.basename(lang2File)}'`);
    }

    const tscBin = path.resolve("node_modules", "typescript", "bin", "tsc");
    if (!fs.existsSync(tscBin)) {
        pxt.U.userError("Oops, typescript does not seem to be installed, did you run 'npm install'?");
    }

    nodeutil.mkdirP(path.join("built", "languages"));
    const outJs = path.resolve("built", "languages", `${lang.id}.js`);
    const tsConfigPath = path.join(langDir, "tsconfig.json");

    pxt.log(`building custom language '${lang.id}' (${langDir})...`);
    if (dirsToWatch && dirsToWatch.indexOf(langDir) === -1) {
        dirsToWatch.push(langDir);
    }

    if (fs.existsSync(tsConfigPath)) {
        const tsConfig = JSON.parse(fs.readFileSync(tsConfigPath, "utf8"));
        const args = ["-p", "tsconfig.json", "--outFile", outJs];
        await nodeutil.spawnAsync({
            cmd: "node",
            args: [tscBin, ...args],
            cwd: langDir
        });
        if (Array.isArray(tsConfig.prepend) && tsConfig.prepend.length) {
            let bundled = "";
            for (const f of tsConfig.prepend) {
                bundled += fs.readFileSync(path.resolve(langDir, f), "utf8") + "\n";
            }
            bundled += fs.readFileSync(outJs, "utf8");
            fs.writeFileSync(outJs, bundled, "utf8");
        }
    } else {
        const files = collectOrderedTsFiles(langDir, lang.ts2lang, lang.lang2ts || `${lang.id}2ts`)
            .map(f => path.relative(langDir, f));

        const dtsCandidates = [
            path.resolve("node_modules", "pxt-core", "built", "pxtlib.d.ts"),
            nodeutil.pxtCoreDir ? path.resolve(nodeutil.pxtCoreDir, "built", "pxtlib.d.ts") : ""
        ];
        const pxtlibDts = dtsCandidates.find(p => !!p && fs.existsSync(p));
        const args: string[] = [
            "--target", "es2017",
            "--noImplicitAny", "false",
            "--skipLibCheck", "true",
            "--newLine", "LF",
            "--outFile", outJs
        ];
        if (pxtlibDts) {
            args.push(pxtlibDts);
        }
        args.push(...files);

        await nodeutil.spawnAsync({
            cmd: "node",
            args: [tscBin, ...args],
            cwd: langDir
        });
    }

    return fs.existsSync(outJs) ? outJs : undefined;
}

/**
 * Compiles all custom languages configured in `pxtarget.json` (`languages/<id>/`)
 * and emits `built/languages.js` for automatic serving and static packaging.
 */
export async function buildCustomLanguagesAsync(dirsToWatch?: string[]): Promise<void> {
    if (!pxt.customLanguages?.hasCustomLanguages()) {
        return;
    }

    const languages = pxt.customLanguages.getCustomLanguages();
    const compiledOutputs: string[] = [];

    for (const lang of languages) {
        const outJs = await buildSingleLanguageFolderAsync(lang, dirsToWatch);
        if (outJs) {
            compiledOutputs.push(outJs);
        }
    }

    if (compiledOutputs.length > 0) {
        nodeutil.mkdirP("built");
        const combined = compiledOutputs
            .map(f => `// --- language bundle: ${path.basename(f)} ---\n` + fs.readFileSync(f, "utf8"))
            .join("\n\n");
        fs.writeFileSync(BUILT_LANGUAGES_BUNDLE, combined, "utf8");
        pxt.log(`bundled ${compiledOutputs.length} custom language(s) -> ${BUILT_LANGUAGES_BUNDLE}`);
    }
}
