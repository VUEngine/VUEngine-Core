// Lossless C tokenizer: concatenating every token's text gives back the input exactly.
// Whitespace, newlines, comments and line splices are kept as trivia tokens so that the
// output of the transpiler keeps the same line layout as its input.

                       
	         
	          
	          
	        
	         
	      
	           
	           
	            // the untranslated rest of an #include/#pragma/#error/#warning/#line directive

                        
	                
	             
	                        
	                       
	                                                                                       
	                                                                       
	                         
 

export class LexError extends Error {
	line        ;
	col        ;

	constructor(message        , line        , col        ) {
		super(message);
		this.line = line;
		this.col = col;
	}
}

const PUNCTUATORS = [
	"...", "<<=", ">>=",
	"::", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
	"+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "##",
];

const OPAQUE_DIRECTIVES = new Set(["include", "include_next", "pragma", "error", "warning", "line", "import", "ident"]);

function isIdentStart(c        )          {
	return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || c === "$";
}

function isIdentChar(c        )          {
	return isIdentStart(c) || (c >= "0" && c <= "9");
}

function isDigit(c        )          {
	return c >= "0" && c <= "9";
}

export function isTrivia(token       )          {
	return token.kind === "ws" || token.kind === "newline" || token.kind === "comment";
}

export function tokenize(source        )          {
	const tokens          = [];
	let i = 0;
	let line = 1;
	let col = 1;
	// Directive state
	let directive                = null;
	let atLineStart = true; // only whitespace/comments seen on the current logical line so far
	let expectDirectiveName = false;

	const push = (kind           , text        )       => {
		tokens.push({ kind, text, line, col, directive });

		for(const c of text) {
			if(c === "\n") {
				line++;
				col = 1;
			}
			else {
				col++;
			}
		}
	};

	const n = source.length;

	while(i < n) {
		const c = source[i];

		// Line splice: backslash-newline. Inside a directive it keeps the directive going.
		if(c === "\\" && (source[i + 1] === "\n" || (source[i + 1] === "\r" && source[i + 2] === "\n"))) {
			const len = source[i + 1] === "\r" ? 3 : 2;
			push("ws", source.slice(i, i + len));
			i += len;
			continue;
		}

		if(c === "\n" || (c === "\r" && source[i + 1] === "\n")) {
			directive = null;
			expectDirectiveName = false;
			atLineStart = true;
			const len = c === "\r" ? 2 : 1;
			push("newline", source.slice(i, i + len));
			i += len;
			continue;
		}

		if(c === " " || c === "\t" || c === "\f" || c === "\v" || c === "\r") {
			let j = i + 1;

			while(j < n && (source[j] === " " || source[j] === "\t" || source[j] === "\f" || source[j] === "\v" || (source[j] === "\r" && source[j + 1] !== "\n"))) {
				j++;
			}

			push("ws", source.slice(i, j));
			i = j;
			continue;
		}

		if(c === "/" && source[i + 1] === "/") {
			let j = i + 2;

			while(j < n && source[j] !== "\n") {
				// A spliced line comment continues on the next physical line
				if(source[j] === "\\" && (source[j + 1] === "\n" || (source[j + 1] === "\r" && source[j + 2] === "\n"))) {
					j += source[j + 1] === "\r" ? 3 : 2;
					continue;
				}

				if(source[j] === "\r" && source[j + 1] === "\n") {
					break;
				}

				j++;
			}

			push("comment", source.slice(i, j));
			i = j;
			continue;
		}

		if(c === "/" && source[i + 1] === "*") {
			const end = source.indexOf("*/", i + 2);

			if(end < 0) {
				throw new LexError("unterminated comment", line, col);
			}

			push("comment", source.slice(i, end + 2));
			i = end + 2;
			continue;
		}

		// Start of a preprocessor directive
		if(c === "#" && atLineStart && directive === null) {
			directive = "";
			expectDirectiveName = true;
			atLineStart = false;
			push("punct", "#");
			i++;
			continue;
		}

		atLineStart = false;

		// Opaque rest of directives whose contents must not be translated
		if(directive !== null && directive !== "" && OPAQUE_DIRECTIVES.has(directive)) {
			let j = i;

			while(j < n && source[j] !== "\n") {
				if(source[j] === "\\" && (source[j + 1] === "\n" || (source[j + 1] === "\r" && source[j + 2] === "\n"))) {
					j += source[j + 1] === "\r" ? 3 : 2;
					continue;
				}

				if(source[j] === "\r" && source[j + 1] === "\n") {
					break;
				}

				j++;
			}

			push("opaque", source.slice(i, j));
			i = j;
			continue;
		}

		if(isIdentStart(c)) {
			let j = i + 1;

			while(j < n && isIdentChar(source[j])) {
				j++;
			}

			const text = source.slice(i, j);

			// String/char literal prefixes
			if((text === "L" || text === "u" || text === "U" || text === "u8") && (source[j] === "\"" || source[j] === "'")) {
				const end = scanQuoted(source, j, line, col + (j - i));
				push(source[j] === "\"" ? "string" : "char", source.slice(i, end));
				i = end;
				continue;
			}

			if(expectDirectiveName) {
				directive = text;
				expectDirectiveName = false;
			}

			push("ident", text);
			i = j;
			continue;
		}

		expectDirectiveName = false;

		if(isDigit(c) || (c === "." && isDigit(source[i + 1] ?? ""))) {
			let j = i + 1;

			while(j < n) {
				const d = source[j];

				if((d === "+" || d === "-") && "eEpP".includes(source[j - 1])) {
					j++;
				}
				else if(isIdentChar(d) || d === ".") {
					j++;
				}
				else {
					break;
				}
			}

			push("number", source.slice(i, j));
			i = j;
			continue;
		}

		if(c === "\"" || c === "'") {
			const end = scanQuoted(source, i, line, col);
			push(c === "\"" ? "string" : "char", source.slice(i, end));
			i = end;
			continue;
		}

		let matched = false;

		for(const p of PUNCTUATORS) {
			if(source.startsWith(p, i)) {
				push("punct", p);
				i += p.length;
				matched = true;
				break;
			}
		}

		if(!matched) {
			push("punct", c);
			i++;
		}
	}

	return tokens;
}

function scanQuoted(source        , start        , line        , col        )         {
	const quote = source[start];
	let j = start + 1;

	while(j < source.length) {
		const d = source[j];

		if(d === "\\") {
			j += 2;
			continue;
		}

		if(d === quote) {
			return j + 1;
		}

		if(d === "\n") {
			break;
		}

		j++;
	}

	throw new LexError(quote === "\"" ? "unterminated string literal" : "unterminated character literal", line, col);
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
