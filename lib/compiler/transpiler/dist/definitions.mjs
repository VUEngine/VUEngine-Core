// File-level constructs found in both headers and sources:
//   [static|secure|inline] ReturnType Class::method(params) { ... }
//   class X;  friend class X;  extension class X;  mutation class X;

                                                           
import { parseParams } from "./classes.mjs";

                                   
	                  
	               
	                                                                                    
	                 
	                  
	                
	                 
	                 
	                               
	                                            
	                  
	                  
	               
	                                 
 

                                 
	                                                      
	                  
	                                                             
	                                
 

const HEAD_BOUNDARIES = new Set([";", "}", "{"]);
const STORAGE_QUALIFIERS = new Set(["static", "secure"]);

export function findMethodDefinitions(view           , top              )                     {
	const tokens = view.tokens;
	const out                     = [];

	for(let i = 0; i < tokens.length; i++) {
		if(top.depth[i] !== 0 || tokens[i].kind !== "ident") {
			continue;
		}

		const colons = view.next(i);

		if(!view.is(colons, "::")) {
			continue;
		}

		const methodIdx = view.next(colons);
		const openIdx = view.next(methodIdx);

		if(!view.isIdent(methodIdx) || !view.is(openIdx, "(")) {
			continue;
		}

		const closeIdx = view.matching(openIdx);

		if(closeIdx < 0) {
			continue;
		}

		const braceIdx = view.next(closeIdx);

		if(!view.is(braceIdx, "{") || tokens[braceIdx].directive !== null) {
			continue;
		}

		// Walk back over the declaration head
		let headStart = i;
		let p = view.prev(i);

		while(p >= 0 && tokens[p].directive === null && !(tokens[p].kind === "punct" && HEAD_BOUNDARIES.has(tokens[p].text))) {
			headStart = p;
			p = view.prev(p);
		}

		const headIdx = view.significant(headStart, i);
		const isStatic = headIdx.some((k) => view.text(k) === "static");
		const isSecure = headIdx.some((k) => view.text(k) === "secure");
		const returnType = view.normalized(headStart, i, STORAGE_QUALIFIERS);

		const { params, paramNames } = parseParams(view, openIdx, closeIdx);

		out.push({
			className: tokens[i].text,
			method: tokens[methodIdx].text,
			headStart,
			classIdx: i,
			methodIdx,
			openIdx,
			closeIdx,
			braceIdx,
			bodyEnd: view.matching(braceIdx),
			returnType,
			isStatic,
			isSecure,
			params,
			paramNames,
		});

		i = Math.max(i, view.matching(braceIdx));
	}

	return out;
}

                                  
	                  
	               
	                  
	                 
	                   
	                  
	               
 

// File-level declarations of methods: "[static] ReturnType Class::method(params);"
export function findMethodPrototypes(view           , top              )                    {
	const tokens = view.tokens;
	const out                    = [];

	for(let i = 0; i < tokens.length; i++) {
		if(top.depth[i] !== 0 || tokens[i].kind !== "ident") {
			continue;
		}

		const colons = view.next(i);
		const methodIdx = view.next(colons);
		const openIdx = view.next(methodIdx);

		if(!view.is(colons, "::") || !view.isIdent(methodIdx) || !view.is(openIdx, "(") || tokens[openIdx].directive !== null) {
			continue;
		}

		const closeIdx = view.matching(openIdx);

		if(closeIdx < 0 || !view.is(view.next(closeIdx), ";")) {
			continue;
		}

		let headStart = i;
		let p = view.prev(i);

		while(p >= 0 && tokens[p].directive === null && !(tokens[p].kind === "punct" && HEAD_BOUNDARIES.has(tokens[p].text))) {
			headStart = p;
			p = view.prev(p);
		}

		const returnType = view.normalized(headStart, i, STORAGE_QUALIFIERS);

		// Without a return type this is an expression, not a declaration
		if(returnType === "" || /[=(,]/.test(returnType)) {
			continue;
		}

		out.push({
			className: tokens[i].text,
			method: tokens[methodIdx].text,
			headStart,
			closeIdx,
			returnType,
			isStatic: view.significant(headStart, i).some((k) => view.text(k) === "static"),
			params: parseParams(view, openIdx, closeIdx).params,
		});

		i = closeIdx;
	}

	return out;
}

export function findClassStatements(view           , top              )                   {
	const tokens = view.tokens;
	const out                   = [];

	for(let i = 0; i < tokens.length; i++) {
		if(top.depth[i] !== 0 || tokens[i].kind !== "ident" || tokens[i].text !== "class") {
			continue;
		}

		const nameIdx = view.next(i);
		const semi = view.next(nameIdx);

		if(!view.isIdent(nameIdx) || !view.is(semi, ";")) {
			continue;
		}

		const p = view.prev(i);
		const prefix = p >= 0 && tokens[p].directive === null ? view.text(p) : "";
		let kind                         = "forward";

		if(prefix === "friend" || prefix === "extension" || prefix === "mutation") {
			kind = prefix;
		}

		out.push({ kind, className: tokens[nameIdx].text, start: kind === "forward" ? i : p, end: semi + 1 });
	}

	return out;
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
