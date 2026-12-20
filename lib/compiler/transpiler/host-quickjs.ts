// Host for QuickJS (qjs), which VUEngine Studio ships for every platform.

// @ts-ignore: QuickJS's built-in modules
import * as std from "std";
// @ts-ignore: QuickJS's built-in modules
import * as os from "os";
import type { DirEntry, Host } from "./host.ts";

function statMode(file: string): number | null {
	const [st, err] = os.stat(file);
	return err === 0 ? st.mode & os.S_IFMT : null;
}

function stat(file: string): { mode: number; mtime: number; size: number } | null {
	const [st, err] = os.stat(file);
	return err === 0 ? { mode: st.mode & os.S_IFMT, mtime: st.mtime, size: st.size } : null;
}

export const quickJsHost: Host = {
	readText(file: string): string {
		const text = std.loadFile(file);

		if(text === null) {
			throw new Error(`cannot read ${file}`);
		}

		return text;
	},

	writeText(file: string, text: string): void {
		// Binary mode: no "\n" to "\r\n" conversion on Windows
		const f = std.open(file, "wb");

		if(!f) {
			throw new Error(`cannot write ${file}`);
		}

		f.puts(text);
		f.close();
	},

	listDir(dir: string): DirEntry[] | null {
		const [names, err] = os.readdir(dir);

		if(err !== 0) {
			return null;
		}

		const out: DirEntry[] = [];

		for(const name of names as string[]) {
			if(name === "." || name === "..") {
				continue;
			}

			const st = stat(`${dir}/${name}`);
			const isFile = st?.mode === os.S_IFREG;
			out.push({ name, isDirectory: st?.mode === os.S_IFDIR, isFile, mtimeMs: isFile ? st!.mtime : 0, size: isFile ? st!.size : 0 });
		}

		return out;
	},

	makeDirs(dir: string): void {
		const p = dir.replace(/\\/g, "/");
		const root = /^(?:[A-Za-z]:)?\//.exec(p)?.[0] ?? "";
		let current = root;

		for(const part of p.slice(root.length).split("/")) {
			if(part === "") {
				continue;
			}

			current += (current === "" || current.endsWith("/") ? "" : "/") + part;

			if(statMode(current) === null) {
				os.mkdir(current, 0o777);
			}
		}

		if(statMode(p) !== os.S_IFDIR) {
			throw new Error(`cannot create folder ${dir}`);
		}
	},

	remove(file: string): void {
		os.remove(file);
	},

	rename(from: string, to: string): boolean {
		// Windows' rename() doesn't replace an existing file
		if(os.rename(from, to) === 0) {
			return true;
		}

		os.remove(to);
		return os.rename(from, to) === 0;
	},

	exists(file: string): boolean {
		return statMode(file) !== null;
	},

	cwd(): string {
		return (os.getcwd()[0] as string).replace(/\\/g, "/");
	},

	print(text: string): void {
		std.out.puts(text + "\n");
	},

	printError(text: string): void {
		std.err.puts(text + "\n");
	},
};
