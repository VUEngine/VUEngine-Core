// Applies non-overlapping edits to a token list and renders the result.

import type { Token } from "./lexer.ts";

interface Edit {
	start: number; // first token index replaced
	end: number; // one past the last token index replaced (start === end for insertions)
	text: string;
	// When true, the newlines contained in the replaced tokens are appended after the
	// replacement so that the following code stays on the same lines.
	keepNewlines: boolean;
	order: number;
}

export class Rewriter {
	tokens: Token[];
	private edits: Edit[] = [];
	private claimed: Int32Array; // token index -> 1 if inside a replaced range

	constructor(tokens: Token[]) {
		this.tokens = tokens;
		this.claimed = new Int32Array(tokens.length + 1);
	}

	isClaimed(index: number): boolean {
		return this.claimed[index] === 1;
	}

	replace(start: number, end: number, text: string, keepNewlines = true): void {
		for(let k = start; k < end; k++) {
			if(this.claimed[k]) {
				throw new Error(`internal error: overlapping edits at token ${k} (${JSON.stringify(this.tokens[k].text)})`);
			}
		}

		for(let k = start; k < end; k++) {
			this.claimed[k] = 1;
		}

		this.edits.push({ start, end, text, keepNewlines, order: this.edits.length });
	}

	insert(index: number, text: string): void {
		this.edits.push({ start: index, end: index, text, keepNewlines: false, order: this.edits.length });
	}

	render(): string {
		const edits = [...this.edits].sort((a, b) => a.start - b.start || (a.end - a.start) - (b.end - b.start) || a.order - b.order);
		const out: string[] = [];
		let t = 0;

		for(const edit of edits) {
			while(t < edit.start) {
				out.push(this.tokens[t++].text);
			}

			out.push(edit.text);

			if(edit.keepNewlines) {
				for(let k = edit.start; k < edit.end; k++) {
					const token = this.tokens[k];

					// Line splices must stay splices, or a macro body would end early
					if(token.kind === "ws" && token.text.startsWith("\\")) {
						out.push(token.text);
					}
					else {
						out.push("\n".repeat(countNewlines(token.text)));
					}
				}
			}

			t = Math.max(t, edit.end);
		}

		while(t < this.tokens.length) {
			out.push(this.tokens[t++].text);
		}

		return out.join("");
	}
}

export function countNewlines(text: string): number {
	let n = 0;

	for(let k = 0; k < text.length; k++) {
		if(text.charCodeAt(k) === 10) {
			n++;
		}
	}

	return n;
}
