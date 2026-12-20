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
			return fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
				const st = e.isFile() ? fs.statSync(path.join(dir, e.name)) : null;
				return { name: e.name, isDirectory: e.isDirectory(), isFile: e.isFile(), mtimeMs: st?.mtimeMs ?? 0, size: st?.size ?? 0 };
			});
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

	rename(from: string, to: string): boolean {
		try {
			fs.renameSync(from, to);
			return true;
		}
		catch {
			return false;
		}
	},

	copyFile(from: string, to: string): void {
		fs.copyFileSync(from, to);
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
