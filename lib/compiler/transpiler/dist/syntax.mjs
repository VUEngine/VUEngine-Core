// Structural helpers over a token list: significant-token navigation, bracket matching,
// top-level scanning and text normalization.

import { isTrivia,            } from "./lexer.mjs";

export class TokenView {
	tokens         ;
	        match            ; // index of the matching bracket, or -1

	constructor(tokens         ) {
		this.tokens = tokens;
		this.match = new Int32Array(tokens.length).fill(-1);
		this.computeMatches();
	}

	// Brackets are matched separately inside and outside directives so that an unbalanced
	// macro body can't confuse the structure of the code around it.
	        computeMatches()       {
		const stack           = [];
		let directiveStack           = [];
		let inDirective = false;

		for(let i = 0; i < this.tokens.length; i++) {
			const t = this.tokens[i];

			if(t.directive !== null) {
				if(!inDirective) {
					inDirective = true;
					directiveStack = [];
				}
			}
			else if(inDirective && t.kind !== "newline") {
				inDirective = false;
			}

			if(t.kind !== "punct") {
				continue;
			}

			const s = inDirective ? directiveStack : stack;

			if(t.text === "(" || t.text === "[" || t.text === "{") {
				s.push(i);
			}
			else if(t.text === ")" || t.text === "]" || t.text === "}") {
				const open = s.pop();

				if(open !== undefined) {
					this.match[open] = i;
					this.match[i] = open;
				}
			}
		}
	}

	matching(i        )         {
		return this.match[i];
	}

	isSignificant(i        )          {
		return i >= 0 && i < this.tokens.length && !isTrivia(this.tokens[i]);
	}

	next(i        )         {
		let j = i + 1;

		while(j < this.tokens.length && isTrivia(this.tokens[j])) {
			j++;
		}

		return j < this.tokens.length ? j : -1;
	}

	prev(i        )         {
		let j = i - 1;

		while(j >= 0 && isTrivia(this.tokens[j])) {
			j--;
		}

		return j;
	}

	text(i        )         {
		return i >= 0 && i < this.tokens.length ? this.tokens[i].text : "";
	}

	is(i        , text        )          {
		return i >= 0 && i < this.tokens.length && this.tokens[i].text === text && this.tokens[i].kind !== "string" && this.tokens[i].kind !== "char";
	}

	isIdent(i        )          {
		return i >= 0 && i < this.tokens.length && this.tokens[i].kind === "ident";
	}

	// Normalized source text of [start, end): comments dropped, runs of trivia collapsed to
	// one space, line splices removed.
	normalized(start        , end        , skip              )         {
		let out = "";
		let pendingSpace = false;

		for(let i = start; i < end; i++) {
			const t = this.tokens[i];

			if(isTrivia(t) || (skip && t.kind === "ident" && skip.has(t.text))) {
				pendingSpace = true;
				continue;
			}

			if(pendingSpace && out.length > 0) {
				out += " ";
			}

			pendingSpace = false;
			out += t.text;
		}

		return out;
	}

	// Indices of the significant tokens in [start, end)
	significant(start        , end        )           {
		const out           = [];

		for(let i = start; i < end; i++) {
			if(!isTrivia(this.tokens[i])) {
				out.push(i);
			}
		}

		return out;
	}

	// Start index of the physical line that contains token i
	lineStart(i        )         {
		let j = i;

		while(j > 0 && this.tokens[j - 1].kind !== "newline") {
			j--;
		}

		return j;
	}
}

// Information about each token at file level: brace depth outside directives and the
// stack of open conditional directives (#if/#ifdef/#ifndef) enclosing it.
                               
	                                                                           
	                                                                                       
 

export function scanTopLevel(view           )               {
	const tokens = view.tokens;
	const depth = new Int32Array(tokens.length);
	const outermostConditional = new Int32Array(tokens.length).fill(-1);
	const conditionals           = [];
	let d = 0;

	for(let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		outermostConditional[i] = conditionals.length > 0 ? conditionals[0] : -1;

		if(t.directive !== null) {
			depth[i] = -1;

			// Track conditionals at the "#" token
			if(t.text === "#" && t.kind === "punct") {
				const name = t.directive === "" ? tokens[view.next(i)]?.directive ?? "" : t.directive;

				if(name === "if" || name === "ifdef" || name === "ifndef") {
					conditionals.push(i);
				}
				else if(name === "endif") {
					conditionals.pop();
				}
			}

			continue;
		}

		depth[i] = d;

		if(t.kind === "punct") {
			if(t.text === "{") {
				d++;
			}
			else if(t.text === "}") {
				d = Math.max(0, d - 1);
			}
		}
	}

	return { depth, outermostConditional };
}

// Splits [start, end) on top-level commas (outside parentheses/brackets/braces).
export function splitTopLevel(view           , start        , end        , separator        )                          {
	const parts                          = [];
	let partStart = start;
	let i = start;

	while(i < end) {
		const t = view.tokens[i];

		if(t.kind === "punct" && (t.text === "(" || t.text === "[" || t.text === "{")) {
			const m = view.matching(i);

			if(m > i && m < end) {
				i = m + 1;
				continue;
			}
		}

		if(t.kind === "punct" && t.text === separator) {
			parts.push([partStart, i]);
			partStart = i + 1;
		}

		i++;
	}

	parts.push([partStart, end]);
	return parts;
}

const TYPE_QUALIFIERS = new Set(["const", "volatile", "struct", "union", "enum", "register", "restrict", "__restrict"]);

// The parameter name of one parameter declaration in [start, end), or null when unnamed.
export function parameterName(view           , start        , end        )                {
	const sig = view.significant(start, end);

	if(sig.length === 0) {
		return null;
	}

	if(sig.length === 1 && view.text(sig[0]) === "...") {
		return "...";
	}

	// Function pointer: type (*name)(args)
	for(let k = 0; k + 2 < sig.length; k++) {
		if(view.is(sig[k], "(") && view.is(sig[k + 1], "*") && view.isIdent(sig[k + 2])) {
			return view.text(sig[k + 2]);
		}
	}

	// Otherwise the last identifier before any array declarator
	let last                = null;

	for(const k of sig) {
		if(view.is(k, "[")) {
			break;
		}

		if(view.isIdent(k)) {
			last = view.text(k);
		}
	}

	// A lone type ("Foo" or "const char*") has no name
	if(sig.filter((k) => view.isIdent(k) && !TYPE_QUALIFIERS.has(view.text(k))).length < 2) {
		return null;
	}

	return last;
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
