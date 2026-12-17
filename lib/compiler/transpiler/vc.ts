// Virtual C transpiler command line.
//
//   vc.ts header --input <file.h> --output <out.h> --deps <out.d> <component options>
//   vc.ts source --input <file.c> --output <out.c> <component options>
//   vc.ts setup  --home <dir> --name <XSetupClasses> --output <file.c> --objects <dir> --hierarchy <file>
//
// Component options:
//   --component <NAME> --home <MY_HOME> [--plugin <name>]...
//   --engine <dir> --platforms <dir> --plugins <dir> --user-plugins <dir>
//   --game-home <dir> --game-name <name> --working <dir>
//
// Run with Node >= 22.18 (or VUEngine Studio's Electron with ELECTRON_RUN_AS_NODE=1).

import * as fs from "node:fs";
import * as path from "node:path";
import { ClassIndex, ClassTable, type ComponentRoot } from "./classes.ts";
import { type BuildPaths, transpiledHeaderPath, visibleComponents } from "./components.ts";
import { Diagnostics, FatalError } from "./diagnostics.ts";
import { transpileHeader } from "./header.ts";
import { writeIfChanged, writeSetup } from "./setup.ts";
import { transpileSource } from "./source.ts";

interface Args {
	command: string;
	values: Map<string, string[]>;
}

function parseArgs(argv: string[]): Args {
	const [command = "", ...rest] = argv;
	const values = new Map<string, string[]>();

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

function get(args: Args, key: string): string {
	const v = args.values.get(key);

	if(!v || v.length === 0) {
		throw new Error(`missing --${key}`);
	}

	return v[v.length - 1];
}

function list(args: Args, key: string): string[] {
	return (args.values.get(key) ?? []).flatMap((v) => v.split(/\s+/)).filter((v) => v.length > 0);
}

function buildPaths(args: Args): BuildPaths {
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

function classTable(args: Args, diags: Diagnostics): { table: ClassTable; roots: ComponentRoot[]; paths: BuildPaths } {
	const paths = buildPaths(args);

	// Classes are visible game-wide: the engine uses the platform's classes without listing it as
	// a plugin, and a game's extensions apply to engine classes.
	const roots = visibleComponents(get(args, "component"), get(args, "home"), list(args, "plugin"), paths);

	for(const root of visibleComponents(paths.gameName, paths.gameHome, [], paths)) {
		if(!roots.some((r) => path.resolve(r.home) === path.resolve(root.home))) {
			roots.push(root);
		}
	}
	return { table: new ClassTable(ClassIndex.build(roots), diags), roots, paths };
}

function writeOutput(file: string, content: string): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
}

function runHeader(args: Args, diags: Diagnostics): void {
	const input = get(args, "input");
	const output = get(args, "output");
	const { table, roots, paths } = classTable(args, diags);
	const result = transpileHeader(input, table, diags);

	if(diags.hasErrors) {
		fs.rmSync(output, { force: true });
		return;
	}

	writeOutput(output, result.output);

	// Make the transpiled header depend on its ancestors' headers (original and transpiled)
	const depsFile = args.values.has("deps") ? get(args, "deps") : null;
	const own = result.classes.find((c) => c.name !== "Object") ?? null;

	if(depsFile && own) {
		const deps: string[] = [];

		for(const ancestor of table.chain(table.get(own.name) ?? own).slice(1)) {
			const entry = table.entry(ancestor.name);
			const root = entry ? roots.find((r) => r.name === entry.component.name) : undefined;

			if(entry && root) {
				deps.push(entry.file, transpiledHeaderPath(entry.file, root, paths));
			}
		}

		const rule = `${output}: \\\n${deps.map((d) => ` ${d} \\\n`).join("")} ${input}\n`;
		writeIfChanged(depsFile, rule);
	}

	for(const cls of result.classes) {
		console.log(cls.modifiers.has("extension") ? `Preprocessed extension for: ${cls.name}` : `Preprocessed class: ${cls.name}`);
	}
}

function runSource(args: Args, diags: Diagnostics): void {
	const input = get(args, "input");
	const output = get(args, "output");
	const { table } = classTable(args, diags);
	const result = transpileSource(input, table, diags);

	if(diags.hasErrors) {
		fs.rmSync(output, { force: true });
		return;
	}

	writeOutput(output, result.output);
	console.log(result.className ? `Compiling class: ${result.className}` : `Compiling file: ${path.basename(input)}`);
}

function runSetup(args: Args, diags: Diagnostics): void {
	writeSetup({
		home: get(args, "home"),
		name: get(args, "name"),
		output: get(args, "output"),
		objectsFolder: get(args, "objects"),
		hierarchyFile: get(args, "hierarchy"),
	}, diags);

	console.log(`Setting up plugin: ${get(args, "name")}`);
}

function main(): number {
	const diags = new Diagnostics();
	let args: Args;

	try {
		args = parseArgs(process.argv.slice(2));
	}
	catch(e) {
		console.error(`vc: ${(e as Error).message}`);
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
				console.error(`vc: unknown command "${args.command}" (expected header, source or setup)`);
				return 2;
		}
	}
	catch(e) {
		if(!(e instanceof FatalError)) {
			console.error(`vc: ${(e as Error).stack ?? e}`);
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
		console.error(diags.format());
	}

	return diags.hasErrors ? 1 : 0;
}

process.exitCode = main();
