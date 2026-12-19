// Host for Node.js (and Electron running as Node), used for development and tests.

import * as fs from "node:fs";
import * as path from "node:path";
import type { DirEntry, Host } from "./host.ts";

export const nodeHost: Host = {
	readText(file: string): string {
		return fs.readFileSync(file, "utf8");
	},

	writeText(file: string, text: string): void {
		fs.writeFileSync(file, text);
	},

	listDir(dir: string): DirEntry[] | null {
		try {
			return fs.readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, isDirectory: e.isDirectory(), isFile: e.isFile() }));
		}
		catch {
			return null;
		}
	},

	makeDirs(dir: string): void {
		fs.mkdirSync(dir, { recursive: true });
	},

	remove(file: string): void {
		fs.rmSync(file, { force: true });
	},

	exists(file: string): boolean {
		return fs.existsSync(file);
	},

	cwd(): string {
		return process.cwd().split(path.sep).join("/");
	},

	print(text: string): void {
		process.stdout.write(text + "\n");
	},

	printError(text: string): void {
		process.stderr.write(text + "\n");
	},
};
