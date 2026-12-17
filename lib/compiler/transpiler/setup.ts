// Per-component class setup: a function that initializes the vtables of every class the
// component declares, the game-wide setupClasses() that calls all of them, and the
// component's classesHierarchy.txt (which the makefiles use as a "preprocessed" stamp).

import * as fs from "node:fs";
import * as path from "node:path";
import { isExtension, isStaticClass, listFiles, parseFile } from "./classes.ts";
import type { Diagnostics } from "./diagnostics.ts";

export interface SetupOptions {
	home: string; // component home
	name: string; // e.g. "Formula-VSetupClasses"
	output: string; // <working>/objects/<mode>/<component>/<name>.c
	objectsFolder: string; // <working>/objects/<mode>
	hierarchyFile: string;
}

export function writeSetup(options: SetupOptions, diags: Diagnostics): void {
	const functionName = options.name.replace(/[^A-Za-z0-9]/g, "");
	const headers = [...listFiles(path.join(options.home, "source"), ".h"), ...listFiles(path.join(options.home, "headers"), ".h")];
	const includes: string[] = [];
	const calls: string[] = [];
	const hierarchy: string[] = [];

	for(const header of headers) {
		const text = fs.readFileSync(header, "utf8");

		if(!/\bclass\b/.test(text)) {
			continue;
		}

		for(const cls of parseFile(header, diags).classes) {
			hierarchy.push(`${cls.name}:${cls.base}:${[...cls.modifiers].join(" ")}`);

			if(isStaticClass(cls) || isExtension(cls)) {
				continue;
			}

			includes.push(`#include <${path.basename(header)}>`);
			calls.push(`\t${cls.name}_setVTable(true);`);
		}
	}

	const source = [
		"// Do not modify this file, it is auto-generated",
		"",
		...[...new Set(includes)],
		"",
		`void ${functionName}(void)`,
		"{",
		...calls,
		"}",
		"",
	].join("\n");

	writeIfChanged(options.output, source);
	writeIfChanged(options.hierarchyFile, hierarchy.join("\n") + "\n");
	writeFinalSetup(options.objectsFolder);
}

// setupClasses() calls the setup function of every component built so far.
function writeFinalSetup(objectsFolder: string): void {
	const functions: string[] = [];

	for(const file of listFiles(objectsFolder, "SetupClasses.c")) {
		const m = /void\s+(\w*SetupClasses)\s*\(/.exec(fs.readFileSync(file, "utf8"));

		if(m) {
			functions.push(m[1]);
		}
	}

	const unique = [...new Set(functions)].sort();
	const source = [
		"// Do not modify this file, it is auto-generated",
		"",
		...unique.map((f) => `void ${f}(void);`),
		"",
		"void setupClasses(void)",
		"{",
		...unique.map((f) => `\t${f}();`),
		"}",
		"",
	].join("\n");

	writeIfChanged(path.join(objectsFolder, "setupClasses.c"), source);
}

export function writeIfChanged(file: string, content: string): void {
	try {
		if(fs.readFileSync(file, "utf8") === content) {
			return;
		}
	}
	catch {
		// Doesn't exist yet
	}

	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
}
