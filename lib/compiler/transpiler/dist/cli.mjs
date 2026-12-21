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

import { ClassIndex, ClassTable,                     listFilesWithStats } from "./classes.mjs";
import {                  visibleComponents } from "./components.mjs";
import { Diagnostics, FatalError } from "./diagnostics.mjs";
import { transpileHeader } from "./header.mjs";
import { host } from "./host.mjs";
import * as path from "./paths.mjs";
import { writeIfChanged, writeSetup } from "./setup.mjs";
import { sha1 } from "./sha1.mjs";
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
	const text = lineDirective(input) + result.output;
	const changed = !sameContent(output, text);

	if(changed) {
		writeOutput(output, text);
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

	// The object about to be rebuilt: removed first, so that a failed build can't leave the old one behind
	if(args.values.has("object")) {
		host().remove(get(args, "object"));
	}

	const { table } = classTable(args, diags);
	const result = transpileSource(input, table, diags);

	if(diags.hasErrors) {
		host().remove(output);
		return;
	}

	writeOutput(output, lineDirective(input) + result.output);
	host().print(result.className ? `Compiling class: ${result.className}` : `Compiling file: ${path.basename(input)}`);
}

// The folder GCC searches: <working>/includes, with a copy of every transpiled header. With one -I per
// folder of transpiled headers (about 200 for a game), GCC looked for each #include in folder after folder:
// some 8,000 failed lookups per compiled source, nothing on Linux but most of a compile on Windows.
//
// Run once per build, after every component's headers are transpiled: it doesn't depend on which header
// rules ran (with incremental builds, most don't). Headers are included by name only, so one folder is
// enough; when components have headers with the same name, the game's wins (as when the game's folders came
// first), otherwise the first in path order. A copy is only written when its content differs, so its timestamp
// doesn't trigger recompiles; copies of vanished headers are removed.
//
//   includes --working <working folder> --game-name <game>
function runIncludes(args      )       {
	const working = get(args, "working");
	const headers = path.join(working, "headers");
	const gamePrefix = path.join(headers, get(args, "game-name")) + "/";
	const folder = path.join(working, "includes");
	const winners = new Map                          ();

	for(const header of listFilesWithStats(headers, ".h")) {
		const name = path.basename(header.file);
		const current = winners.get(name);
		const isGame = header.file.startsWith(gamePrefix);

		if(!current || (isGame && !current.file.startsWith(gamePrefix))) {
			winners.set(name, header);
		}
	}

	host().makeDirs(folder);
	const existing = new Map(listFilesWithStats(folder, ".h").map((f) => [path.basename(f.file), f]));
	let copied = 0;

	for(const [name, winner] of winners) {
		const copy = existing.get(name);
		const text = host().readText(winner.file);

		if(!copy || host().readText(copy.file) !== text) {
			writeOutput(path.join(folder, name), text);
			copied++;
		}
	}

	for(const [name, copy] of existing) {
		if(!winners.has(name)) {
			host().remove(copy.file);
		}
	}

	host().print(`Include folder: ${winners.size} headers${copied > 0 ? `, ${copied} updated` : ""}`);
}

// Transpiled files start with "#line 1" naming the original file (line numbers already match): GCC then
// reports errors, warnings and "included from" lines against the original files, and debug information
// names them, with no need to map GCC's output afterwards.
function lineDirective(input        )         {
	return `#line 1 "${path.resolve(input).replace(/\\/g, "/").replace(/"/g, "\\\"")}"\n`;
}

// After GCC compiled an object: copy it to a short name in the hashes folder (the libraries are built from
// those copies, which keeps Windows' path limits away) and turn GCC's dependency file into the one make reads.
//
//   object --object <file.o> --root <game home> --hashes <folder> --deps-in <file.dd> --deps-out <file.d>
//          [--drop <file>]...
function runObject(args      )       {
	const object = get(args, "object");

	// The legacy recipe's name: sha1 of "echo <object path without the game home> | shasum"
	const relative = object.split(get(args, "root")).join("");
	const hashes = get(args, "hashes");
	host().makeDirs(hashes);
	host().copyFile(object, path.join(hashes, `${sha1(relative + "\n")}.o`));

	// GCC names the target after the source's file name: prefix the object's folder (as "sed 1s#^#<dir>#" did),
	// drop the given files (the transpiled source, which a partial clean deletes) and the lines left empty
	const depsIn = get(args, "deps-in");
	const drop = args.values.get("drop") ?? [];
	const lines = host().readText(depsIn).replace(/\r/g, "").split("\n");

	if(lines.length > 0 && lines[0] !== "") {
		lines[0] = `${path.dirname(object)}/${lines[0]}`;
	}

	const kept = lines
		.map((line) => drop.reduce((l, file) => l.replace(file, ""), line))
		.filter((line) => !/^[ \t\\]*$/.test(line));

	writeIfChanged(get(args, "deps-out"), kept.join("\n") + "\n");
	host().remove(depsIn);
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

			case "object":
				runObject(args);
				break;

			case "includes":
				runIncludes(args);
				break;

			default:
				host().printError(`vc: unknown command "${args.command}" (expected header, source, object, includes or setup)`);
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
