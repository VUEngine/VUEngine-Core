// GCC-style diagnostics ("file:line:col: error: message") so that VUEngine Studio's
// problem matcher picks them up like compiler errors.

export type Severity = "error" | "warning" | "note";

export interface Diagnostic {
	severity: Severity;
	file: string;
	line: number;
	col: number;
	message: string;
}

export class Diagnostics {
	list: Diagnostic[] = [];

	error(file: string, line: number, col: number, message: string): void {
		this.list.push({ severity: "error", file, line, col, message });
	}

	warning(file: string, line: number, col: number, message: string): void {
		this.list.push({ severity: "warning", file, line, col, message });
	}

	note(file: string, line: number, col: number, message: string): void {
		this.list.push({ severity: "note", file, line, col, message });
	}

	get hasErrors(): boolean {
		return this.list.some((d) => d.severity === "error");
	}

	format(): string {
		return this.list.map((d) => `${d.file}:${d.line}:${d.col}: ${d.severity}: ${d.message}`).join("\n");
	}
}

// Thrown to abort processing of a file after an unrecoverable error has been recorded.
export class FatalError extends Error {}
