// What the transpiler needs from the JavaScript runtime it runs on. The transpiler itself never
// imports runtime modules: Node (host-node.ts) and QuickJS (host-quickjs.ts) each provide a Host.

export interface DirEntry {
	name: string;
	isDirectory: boolean;
	isFile: boolean;
	mtimeMs: number; // files only (0 otherwise)
	size: number; // files only (0 otherwise)
}

export interface Host {
	readText(file: string): string; // UTF-8; throws if the file can't be read
	writeText(file: string, text: string): void; // UTF-8, exact bytes (no newline conversion)
	listDir(dir: string): DirEntry[] | null; // null if the folder can't be read
	makeDirs(dir: string): void;
	remove(file: string): void; // no error if it doesn't exist
	rename(from: string, to: string): boolean; // replaces "to" if it exists; false on failure
	copyFile(from: string, to: string): void; // binary; replaces "to"; throws on failure
	exists(file: string): boolean;
	cwd(): string;
	print(text: string): void; // a line to standard output
	printError(text: string): void; // a line to standard error
}

let current: Host | null = null;

export function setHost(host: Host): void {
	current = host;
}

export function host(): Host {
	if(current === null) {
		throw new Error("internal error: no host set");
	}

	return current;
}
