// Resolves which components (engine, platforms, plugins, game) a component can see, following
// the PLUGINS lists of their config.make files transitively.

import * as fs from "node:fs";
import * as path from "node:path";
import type { ComponentRoot } from "./classes.ts";

export interface BuildPaths {
	engineHome: string;
	platformsFolder: string;
	pluginsFolder: string;
	userPluginsFolder: string;
	gameHome: string;
	gameName: string;
	workingFolder: string;
}

export function componentHome(name: string, paths: BuildPaths): string {
	if(name === "core") {
		return paths.engineHome;
	}

	if(name === paths.gameName) {
		return paths.gameHome;
	}

	const m = /^(platforms|user|vuengine)\/\/(.*)$/.exec(name);

	if(m) {
		const folder = m[1] === "platforms" ? paths.platformsFolder : m[1] === "user" ? paths.userPluginsFolder : paths.pluginsFolder;
		return path.join(folder, m[2]);
	}

	// Unprefixed names: try the same folders the old scripts tried
	for(const folder of [paths.platformsFolder, paths.pluginsFolder, paths.userPluginsFolder]) {
		const candidate = path.join(folder, name);

		if(fs.existsSync(candidate)) {
			return candidate;
		}
	}

	return path.join(paths.pluginsFolder, name);
}

// Reads "PLUGINS = a \ b \ c" from a config.make (including backslash continuations).
export function readPluginList(home: string): string[] {
	const file = path.join(home, "config.make");
	let text: string;

	try {
		text = fs.readFileSync(file, "utf8");
	}
	catch {
		return [];
	}

	const lines = text.replace(/\r/g, "").replace(/\\\n/g, " ").split("\n");
	const plugins: string[] = [];

	for(const line of lines) {
		const m = /^\s*PLUGINS\s*(\+?[:?]?=)\s*(.*)$/.exec(line.replace(/#.*$/, ""));

		if(!m) {
			continue;
		}

		if(!m[1].startsWith("+")) {
			plugins.length = 0;
		}

		plugins.push(...m[2].split(/\s+/).filter((s) => s.length > 0));
	}

	return plugins;
}

// The component itself, its plugins (transitively) and the engine.
export function visibleComponents(component: string, home: string, directPlugins: string[], paths: BuildPaths): ComponentRoot[] {
	const roots: ComponentRoot[] = [];
	const seen = new Set<string>();

	const add = (name: string, componentHomePath: string, plugins: string[]): void => {
		const key = path.resolve(componentHomePath);

		if(seen.has(key)) {
			return;
		}

		seen.add(key);
		roots.push({ name, home: componentHomePath });

		for(const plugin of plugins) {
			const pluginHome = componentHome(plugin, paths);
			add(plugin, pluginHome, readPluginList(pluginHome));
		}
	};

	add(component, home, directPlugins.length > 0 ? directPlugins : readPluginList(home));
	add("core", paths.engineHome, []);
	return roots;
}

// Path of the transpiled copy of an original header, as the makefiles lay them out:
// <working>/headers/<component name with "//" as "/">/<path relative to the component home>
export function transpiledHeaderPath(file: string, root: ComponentRoot, paths: BuildPaths): string {
	const relative = path.relative(root.home, file);
	return path.join(paths.workingFolder, "headers", root.name.replace(/\/\//g, "/"), relative);
}
