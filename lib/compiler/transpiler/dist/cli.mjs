// Virtual C transpiler command line, shared by the Node (vc.ts) and QuickJS (vc-quickjs.ts) entry points.
//
//   header --input <file.h> --output <out.h> --deps <out.d> <component options>
//   source --input <file.c> --output <out.c> <component options>
//   setup  --home <dir> --name <XSetupClasses> --output <file.c> --objects <dir> --hierarchy <file>
//
// Component options:
//   --component <NAME> --home <MY_HOME> [--plugin <name>]...
//   --engine <dir> --platforms <dir> --plugins <dir> --user-plugins <dir>
//   --game-home <dir> --game-name <name> --working <dir>

import { ClassIndex, ClassTable,                    } from "./classes.mjs";
import {                  visibleComponents } from "./components.mjs";
import { Diagnostics, FatalError } from "./diagnostics.mjs";
import { transpileHeader } from "./header.mjs";
import { host } from "./host.mjs";
import * as path from "./paths.mjs";
import { writeIfChanged, writeSetup } from "./setup.mjs";
import { transpileSource } from "./source.mjs";

                
	                
	                              
 

function parseArgs(argv          )       {
	const [command = "", ...rest] = argv;
	const values = new Map                  ();

	for(let i = 0; i < rest.length; i++) {
		const key = rest[i];

		if(!key.startsWith("--")) {
			throw new Error(`unexpected argument "${key}"`);
		}

		const value = rest[i + 1];

		if(value === undefined) {
			throw new Error(`missing value for ${key}`);
		}

		values.set(key.slice(2), [...(values.get(key.slice(2)) ?? []), value]);
		i++;
	}

	return { command, values };
}

function get(args      , key        )         {
	const v = args.values.get(key);

	if(!v || v.length === 0) {
		throw new Error(`missing --${key}`);
	}

	return v[v.length - 1];
}

function list(args      , key        )           {
	return (args.values.get(key) ?? []).flatMap((v) => v.split(/\s+/)).filter((v) => v.length > 0);
}

function buildPaths(args      )             {
	return {
		engineHome: get(args, "engine"),
		platformsFolder: get(args, "platforms"),
		pluginsFolder: get(args, "plugins"),
		userPluginsFolder: get(args, "user-plugins"),
		gameHome: get(args, "game-home"),
		gameName: get(args, "game-name"),
		workingFolder: get(args, "working"),
	};
}

function classTable(args      , diags             )                                                                   {
	const paths = buildPaths(args);

	// Classes are visible game-wide: the engine uses the platform's classes without listing it as
	// a plugin, and a game's extensions apply to engine classes.
	const roots = visibleComponents(get(args, "component"), get(args, "home"), list(args, "plugin"), paths);

	for(const root of visibleComponents(paths.gameName, paths.gameHome, [], paths)) {
		if(!roots.some((r) => path.resolve(r.home) === path.resolve(root.home))) {
			roots.push(root);
		}
	}
	const cacheFile = path.join(paths.workingFolder, "classes", "index-cache.json");
	return { table: new ClassTable(ClassIndex.build(roots, cacheFile), diags), roots, paths };
}

function sameContent(file        , content        )          {
	try {
		return host().readText(file) === content;
	}
	catch {
		return false;
	}
}

function writeOutput(file        , content        )       {
	host().makeDirs(path.dirname(file));
	host().writeText(file, content);
}

function runHeader(args      , diags             )       {
	const input = get(args, "input");
	const output = get(args, "output");
	const { table } = classTable(args, diags);
	const result = transpileHeader(input, table, diags);

	if(diags.hasErrors) {
		host().remove(output);
		return;
	}

	// Only rewrite the transpiled header when its content changes. A new timestamp would make make
	// recompile every source and asset that includes it, which is most of a game for an engine header
	// that was saved without changes. The cost: make runs this again on later builds (it's cheap) until
	// the content does change.
	const changed = !sameContent(output, result.output);

	if(changed) {
		writeOutput(output, result.output);
	}

	// Make the transpiled header depend on the original headers it was computed from: its ancestors'
	// and their extensions. Not on the ancestors' transpiled headers, as the shell scripts did: the
	// transpiler never reads them, and since parallel builds don't transpile a base class before its
	// subclasses, a subclass's output could end up older than its base's and be redone on every build.
	const depsFile = args.values.has("deps") ? get(args, "deps") : null;
	const own = result.classes.find((c) => c.name !== "Object") ?? null;

	if(depsFile && own) {
		const deps           = [];

		for(const ancestor of table.chain(table.get(own.name) ?? own).slice(1)) {
			const entry = table.entry(ancestor.name);

			if(entry) {
				deps.push(entry.file);
			}

			for(const extension of table.extensionsOf(ancestor.name)) {
				deps.push(extension.file);
			}
		}

		// MSYS make reads this file: Windows paths are written the MSYS way ("/c/...")
		const rule = `${path.forMake(output)}: \\\n${deps.map((d) => ` ${path.forMake(d)} \\\n`).join("")} ${path.forMake(input)}\n`;
		writeIfChanged(depsFile, rule);
	}

	for(const cls of result.classes) {
		const what = cls.modifiers.has("extension") ? `Preprocessed extension for: ${cls.name}` : `Preprocessed class: ${cls.name}`;
		host().print(changed ? what : `${what} (unchanged)`);
	}
}

function runSource(args      , diags             )       {
	const input = get(args, "input");
	const output = get(args, "output");
	const { table } = classTable(args, diags);
	const result = transpileSource(input, table, diags);

	if(diags.hasErrors) {
		host().remove(output);
		return;
	}

	writeOutput(output, result.output);
	host().print(result.className ? `Compiling class: ${result.className}` : `Compiling file: ${path.basename(input)}`);
}

function runSetup(args      , diags             )       {
	writeSetup({
		home: get(args, "home"),
		name: get(args, "name"),
		output: get(args, "output"),
		objectsFolder: get(args, "objects"),
		hierarchyFile: get(args, "hierarchy"),
	}, diags);

	host().print(`Setting up plugin: ${get(args, "name")}`);
}

export function main(argv          )         {
	const diags = new Diagnostics();
	let args      ;

	try {
		args = parseArgs(argv);
	}
	catch(e) {
		host().printError(`vc: ${(e         ).message}`);
		return 2;
	}

	try {
		switch(args.command) {
			case "header":
				runHeader(args, diags);
				break;

			case "source":
				runSource(args, diags);
				break;

			case "setup":
				runSetup(args, diags);
				break;

			default:
				host().printError(`vc: unknown command "${args.command}" (expected header, source or setup)`);
				return 2;
		}
	}
	catch(e) {
		if(!(e instanceof FatalError)) {
			host().printError(`vc: ${(e         ).stack ?? e}`);
			return 3;
		}
	}

	// Other headers are parsed to know their classes, but their warnings are reported once, when they
	// are transpiled themselves, not by every file that reads them. Errors are always shown.
	if(args.values.has("input")) {
		const input = path.resolve(get(args, "input"));
		diags.list = diags.list.filter((d) => d.severity === "error" || path.resolve(d.file) === input);
	}

	if(diags.list.length > 0) {
		host().printError(diags.format());
	}

	return diags.hasErrors ? 1 : 0;
}


// Generated by build.ts from the .ts file of the same name. Do not edit.
