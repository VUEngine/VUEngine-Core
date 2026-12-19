// Path functions that don't depend on the runtime. Paths use "/" (backslashes are read as "/"),
// and Windows drive letters ("C:/") are roots, so the same code works on Linux, macOS, MSYS and WSL.

import { host } from "./host.ts";

const ROOT = /^(?:[A-Za-z]:)?\//;

function slashes(p: string): string {
	return p.replace(/\\/g, "/");
}

export function isAbsolute(p: string): boolean {
	return ROOT.test(slashes(p));
}

export function normalize(p: string): string {
	p = slashes(p);
	const root = ROOT.exec(p)?.[0] ?? "";
	const parts: string[] = [];

	for(const part of p.slice(root.length).split("/")) {
		if(part === "" || part === ".") {
			continue;
		}

		if(part === ".." && parts.length > 0 && parts[parts.length - 1] !== "..") {
			parts.pop();
		}
		else if(part !== ".." || root === "") {
			parts.push(part);
		}
	}

	const joined = root + parts.join("/");
	return joined === "" ? "." : joined;
}

export function join(...parts: string[]): string {
	return normalize(parts.filter((p) => p !== "").join("/"));
}

export function resolve(p: string): string {
	return isAbsolute(p) ? normalize(p) : normalize(host().cwd() + "/" + p);
}

export function dirname(p: string): string {
	p = normalize(p);
	const root = ROOT.exec(p)?.[0] ?? "";
	const i = p.lastIndexOf("/");

	if(i < root.length) {
		return root === "" ? "." : root;
	}

	return p.slice(0, i);
}

export function basename(p: string): string {
	p = normalize(p);
	return p.slice(p.lastIndexOf("/") + 1);
}

export function relative(from: string, to: string): string {
	const a = resolve(from).split("/").filter((s) => s !== "");
	const b = resolve(to).split("/").filter((s) => s !== "");
	let common = 0;

	while(common < a.length && common < b.length && a[common] === b[common]) {
		common++;
	}

	return [...Array(a.length - common).fill(".."), ...b.slice(common)].join("/");
}

// "C:/foo" as MSYS writes it ("/c/foo"), for files that MSYS make reads, where a colon would
// break the syntax. Other paths are returned unchanged.
export function forMake(p: string): string {
	const m = /^([A-Za-z]):\/(.*)$/.exec(slashes(p));
	return m ? `/${m[1].toLowerCase()}/${m[2]}` : p;
}
