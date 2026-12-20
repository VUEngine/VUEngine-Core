// Class declarations ("[modifiers] class Name : Base { ... }"), the index of the classes
// visible to a component and method resolution across a hierarchy.

import { host } from "./host.mjs";
import * as path from "./paths.mjs";
import { Diagnostics, FatalError } from "./diagnostics.mjs";
import { LexError, tokenize } from "./lexer.mjs";
import { parameterName, scanTopLevel, splitTopLevel, TokenView,                   } from "./syntax.mjs";

export const CLASS_MODIFIERS = new Set(["abstract", "singleton", "dynamic_singleton", "static", "extension", "mutation", "final"]);
const METHOD_QUALIFIERS = new Set(["virtual", "override", "static", "inline", "secure"]);

// Methods every class gets from the macros in Object.h; calls to them are always direct.
export const IMPLICIT_METHODS = new Set([
	"constructor", "destructor", "new", "getBaseClass", "getClassName", "getSize", "getObjectSize",
	"setVTable", "restoreMethods", "getClass", "checkVTable", "secure", "getInstance",
]);

                             
	             
	                   
	                                                                                       
	                                 
	                   
	                    
	                  
	                  
	                  
	                
	             
	            
 

                            
	             
	                                           
	                       
	                 
	                                 
	                         
	             
	             
	            
	                                                                                          
	                                      
	              
	            
	                
 

export function isExtension(c           )          {
	return c.modifiers.has("extension");
}

export function isMutation(c           )          {
	return c.modifiers.has("mutation");
}

export function isStaticClass(c           )          {
	return c.modifiers.has("static");
}

export function isSingleton(c           )          {
	return c.modifiers.has("singleton") || c.modifiers.has("dynamic_singleton");
}

export function isAbstract(c           )          {
	return c.modifiers.has("abstract");
}

// Instantiable with "new"
export function isConcrete(c           )          {
	return !isAbstract(c) && !isSingleton(c) && !isStaticClass(c) && !isExtension(c) && !isMutation(c);
}

// Has a vtable and instances
export function isInstantiable(c           )          {
	return !isStaticClass(c) && !isExtension(c);
}

// Finds "[modifiers] class Name : Base {" at file level. The body is parsed here as well.
export function parseClassDeclarations(view           , top              , file        , diags             )              {
	const classes              = [];
	const tokens = view.tokens;

	for(let i = 0; i < tokens.length; i++) {
		const t = tokens[i];

		if(t.kind !== "ident" || t.text !== "class" || top.depth[i] !== 0) {
			continue;
		}

		const nameIdx = view.next(i);
		const colonIdx = view.next(nameIdx);

		if(!view.isIdent(nameIdx) || !view.is(colonIdx, ":")) {
			continue;
		}

		const baseIdx = view.next(colonIdx);
		const braceIdx = view.next(baseIdx);

		if(!view.isIdent(baseIdx)) {
			diags.error(file, t.line, t.col, `expected a base class name after "class ${view.text(nameIdx)} :"`);
			continue;
		}

		if(!view.is(braceIdx, "{")) {
			diags.error(file, t.line, t.col, `expected "{" after "class ${view.text(nameIdx)} : ${view.text(baseIdx)}"`);
			continue;
		}

		const closeIdx = view.matching(braceIdx);

		if(closeIdx < 0) {
			diags.error(file, t.line, t.col, `class ${view.text(nameIdx)} has no closing "}"`);
			continue;
		}

		// Modifiers precede "class"
		const modifiers = new Set        ();
		let start = i;
		let p = view.prev(i);

		while(p >= 0 && view.isIdent(p) && CLASS_MODIFIERS.has(view.text(p)) && tokens[p].directive === null) {
			modifiers.add(view.text(p));
			start = p;
			p = view.prev(p);
		}

		let end = closeIdx + 1;
		const after = view.next(closeIdx);

		if(view.is(after, ";")) {
			end = after + 1;
		}

		const decl            = {
			name: view.text(nameIdx),
			base: view.text(baseIdx),
			modifiers,
			fields: [],
			methods: new Map(),
			methodList: [],
			file,
			line: tokens[start].line,
			col: tokens[start].col,
			start,
			end,
			view,
		};

		parseClassBody(view, braceIdx + 1, closeIdx, decl, diags);
		classes.push(decl);
		i = closeIdx;
	}

	return classes;
}

function parseClassBody(view           , start        , end        , decl           , diags             )       {
	for(let k = start; k < end; k++) {
		if(view.tokens[k].directive !== null) {
			const t = view.tokens[k];
			diags.error(decl.file, t.line, t.col, `preprocessor directives are not supported inside the declaration of class ${decl.name}`);
			return;
		}
	}

	const members = splitTopLevel(view, start, end, ";");
	const last = members[members.length - 1];

	if(view.significant(last[0], last[1]).length > 0) {
		const t = view.tokens[view.significant(last[0], last[1])[0]];
		diags.error(decl.file, t.line, t.col, `missing ";" after the last member of class ${decl.name}`);
	}

	for(const [s, e] of members.slice(0, -1)) {
		const sig = view.significant(s, e);

		if(sig.length === 0) {
			continue;
		}

		// First top-level "(" decides between a method and a field
		let paren = -1;

		for(let q = 0; q < sig.length; q++) {
			if(view.is(sig[q], "(")) {
				paren = q;
				break;
			}

			if(view.is(sig[q], "[") || view.is(sig[q], ":")) {
				break;
			}
		}

		const isFunctionPointerField = paren >= 0 && view.is(sig[paren + 1], "*");

		if(paren < 0 || isFunctionPointerField) {
			decl.fields.push(view.normalized(sig[0], sig[sig.length - 1] + 1) + ";");
			continue;
		}

		const first = view.tokens[sig[0]];
		const nameIdx = sig[paren - 1];

		if(paren === 0 || !view.isIdent(nameIdx)) {
			diags.error(decl.file, first.line, first.col, `cannot parse member declaration of class ${decl.name}`);
			continue;
		}

		const openIdx = sig[paren];
		const closeIdx = view.matching(openIdx);
		const qualifiers = new Set        ();
		let q = 0;

		while(q < paren - 1 && METHOD_QUALIFIERS.has(view.text(sig[q]))) {
			qualifiers.add(view.text(sig[q]));
			q++;
		}

		const returnType = q < paren - 1 ? view.normalized(sig[q], nameIdx) : "";

		if(returnType === "") {
			diags.error(decl.file, first.line, first.col, `method ${decl.name}::${view.text(nameIdx)} has no return type`);
			continue;
		}

		// Trailing "= 0" marks a pure virtual method
		const rest = sig.filter((k) => k > closeIdx);
		const isPure = rest.length === 2 && view.is(rest[0], "=") && view.text(rest[1]) === "0";

		if(rest.length > 0 && !isPure) {
			const t = view.tokens[rest[0]];
			diags.error(decl.file, t.line, t.col, `unexpected "${t.text}" after the parameters of ${decl.name}::${view.text(nameIdx)}`);
			continue;
		}

		const { params, paramNames } = parseParams(view, openIdx, closeIdx);

		const method             = {
			name: view.text(nameIdx),
			returnType,
			params,
			paramNames,
			isVirtual: qualifiers.has("virtual"),
			isOverride: qualifiers.has("override"),
			isStatic: qualifiers.has("static"),
			isInline: qualifiers.has("inline"),
			isSecure: qualifiers.has("secure"),
			isPure,
			line: first.line,
			col: first.col,
		};

		if(isPure && !method.isVirtual) {
			diags.error(decl.file, first.line, first.col, `only virtual methods can be pure ("= 0"): ${decl.name}::${method.name}`);
		}

		if(method.isStatic && (method.isVirtual || method.isOverride)) {
			diags.error(decl.file, first.line, first.col, `static method ${decl.name}::${method.name} cannot be virtual or override`);
		}

		if(method.isVirtual && method.isOverride) {
			diags.error(decl.file, first.line, first.col, `${decl.name}::${method.name} cannot be both virtual and override`);
		}

		const previous = decl.methods.get(method.name);

		if(previous) {
			const sameSignature = previous.params === method.params && previous.returnType === method.returnType && previous.isStatic === method.isStatic;

			if(!sameSignature) {
				diags.error(decl.file, first.line, first.col, `method ${decl.name}::${method.name} is declared more than once with different signatures (overloading is not supported)`);
				continue;
			}

			diags.warning(decl.file, first.line, first.col, `method ${decl.name}::${method.name} is declared more than once`);
			previous.isVirtual ||= method.isVirtual;
			previous.isOverride ||= method.isOverride;
			previous.isPure &&= method.isPure;
			continue;
		}

		decl.methods.set(method.name, method);
		decl.methodList.push(method);
	}
}

export function parseParams(view           , openIdx        , closeIdx        )                                                       {
	let params = view.normalized(openIdx + 1, closeIdx);

	if(params === "void") {
		params = "";
	}

	const paramNames                       = [];

	if(params !== "") {
		for(const [s, e] of splitTopLevel(view, openIdx + 1, closeIdx, ",")) {
			paramNames.push(parameterName(view, s, e));
		}
	}

	return { params, paramNames };
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————
// Parsed files cache

                             
	             
	               
	                
	                  
	                     
 

const parsedFiles = new Map                    ();

export function parseFile(file        , diags             )             {
	const cached = parsedFiles.get(file);

	if(cached) {
		return cached;
	}

	const source = host().readText(file);
	let tokens;

	try {
		tokens = tokenize(source);
	}
	catch(e) {
		if(e instanceof LexError) {
			diags.error(file, e.line, e.col, e.message);
			throw new FatalError(e.message);
		}

		throw e;
	}

	const view = new TokenView(tokens);
	const top = scanTopLevel(view);
	const classes = parseClassDeclarations(view, top, file, diags);
	const parsed = { file, source, view, top, classes };
	parsedFiles.set(file, parsed);
	return parsed;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————
// Index of the classes declared in a set of source folders

                                
	                                                                                                 
	             
 

                             
	                  
	             
	                         
	                     
 

const CLASS_DECLARATION_PATTERN = /^[ \t]*((?:[a-z_]+[ \t]+)*)class[ \t]+([A-Za-z_]\w*)[ \t]*:/gm;

export class ClassIndex {
	primary = new Map                      ();
	extensions = new Map                      ();

	// Every transpiler run needs to know which header declares which class, for all the game's components
	// (hundreds of headers). With a cache file, a run reads only the headers that changed since the cache was
	// written (by timestamp and size); reading them all is cheap on Linux, but slow on Windows, where every file
	// a new process opens costs a lot. Runs in parallel may each rewrite the cache: they write a temporary file
	// and rename it, and an unreadable cache is simply rebuilt.
	static build(roots                 , cacheFile                = null)             {
		const index = new ClassIndex();
		const cache = cacheFile ? loadIndexCache(cacheFile) : {};
		const fresh             = {};
		let changed = false;

		for(const root of roots) {
			for(const { file, mtimeMs, size } of listFilesWithStats(path.join(root.home, "source"), ".h")) {
				let entry = cache[file];

				if(!entry || entry.mtimeMs !== mtimeMs || entry.size !== size) {
					entry = { mtimeMs, size, classes: scanClassDeclarations(host().readText(file)) };
					changed = true;
				}

				fresh[file] = entry;

				for(const [className, isExt] of entry.classes) {
					const map = isExt ? index.extensions : index.primary;
					const entries = map.get(className) ?? [];

					if(!entries.some((e) => e.file === file)) {
						entries.push({ className, file, component: root, isExtension: isExt });
					}

					map.set(className, entries);
				}
			}
		}

		if(cacheFile && (changed || Object.keys(cache).length !== Object.keys(fresh).length)) {
			saveIndexCache(cacheFile, fresh);
		}

		return index;
	}
}

// file -> timestamp, size and the classes it declares ([name, isExtension])
                                                                                                       

const INDEX_CACHE_VERSION = 1;

function scanClassDeclarations(text        )                           {
	const out                           = [];
	CLASS_DECLARATION_PATTERN.lastIndex = 0;
	let m                        ;

	while((m = CLASS_DECLARATION_PATTERN.exec(text)) !== null) {
		out.push([m[2], /\bextension\b/.test(m[1])]);
	}

	return out;
}

function loadIndexCache(file        )             {
	try {
		const data = JSON.parse(host().readText(file));
		return data && data.version === INDEX_CACHE_VERSION && typeof data.files === "object" ? data.files : {};
	}
	catch {
		return {};
	}
}

function saveIndexCache(file        , files            )       {
	try {
		const temporary = `${file}.${Date.now()}.${Math.floor(Math.random() * 1e9)}.tmp`;
		host().makeDirs(path.dirname(file));
		host().writeText(temporary, JSON.stringify({ version: INDEX_CACHE_VERSION, files }));

		if(!host().rename(temporary, file)) {
			host().remove(temporary);
		}
	}
	catch {
		// The cache is only an optimization
	}
}

export function listFilesWithStats(dir        , extension        )                                                         {
	const out                                                         = [];

	const walk = (d        )       => {
		const entries = host().listDir(d);

		if(entries === null) {
			return;
		}

		entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

		for(const e of entries) {
			const full = path.join(d, e.name);

			if(e.isDirectory) {
				walk(full);
			}
			else if(e.isFile && e.name.endsWith(extension)) {
				out.push({ file: full, mtimeMs: e.mtimeMs, size: e.size });
			}
		}
	};

	walk(dir);
	return out;
}

export function listFiles(dir        , extension        )           {
	return listFilesWithStats(dir, extension).map((f) => f.file);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————
// Class table: lazily parsed classes and method resolution

                               
	                                                                       
	                 
 

export class ClassTable {
	index            ;
	diags             ;
	        reportedDuplicates = new Set        ();

	constructor(index            , diags             ) {
		this.index = index;
		this.diags = diags;
	}

	has(name        )          {
		return this.index.primary.has(name);
	}

	entry(name        )                    {
		const entries = this.index.primary.get(name);

		if(!entries || entries.length === 0) {
			return null;
		}

		if(entries.length > 1 && !this.reportedDuplicates.has(name)) {
			this.reportedDuplicates.add(name);
			this.diags.warning(entries[1].file, 1, 1, `class ${name} is declared in more than one header; using ${entries[0].file}`);
		}

		return entries[0];
	}

	get(name        )                   {
		const entry = this.entry(name);

		if(!entry) {
			return null;
		}

		return parseFile(entry.file, this.diags).classes.find((c) => c.name === name && !isExtension(c)) ?? null;
	}

	extensionsOf(name        )              {
		const out              = [];

		for(const entry of this.index.extensions.get(name) ?? []) {
			for(const c of parseFile(entry.file, this.diags).classes) {
				if(c.name === name && isExtension(c)) {
					out.push(c);
				}
			}
		}

		return out;
	}

	// [cls, base, base's base, ..., Object]; stops at unknown classes and cycles.
	chain(cls           )              {
		const out              = [cls];
		const seen = new Set([cls.name]);
		let current = cls;

		while(current.name !== "Object" && current.base !== current.name) {
			const base = this.get(current.base);

			if(!base || seen.has(base.name)) {
				break;
			}

			out.push(base);
			seen.add(base.name);
			current = base;
		}

		return out;
	}

	// Nearest declaration of a method, starting at the given class
	find(cls           , method        )                      {
		for(const level of this.chain(cls)) {
			const own = level.methods.get(method);

			if(own) {
				return { owner: level, decl: own };
			}

			for(const ext of this.extensionsOf(level.name)) {
				const decl = ext.methods.get(method);

				if(decl) {
					return { owner: level, decl };
				}
			}
		}

		return null;
	}

	// True if the method is declared virtual (or overridden) anywhere in the hierarchy
	isVirtual(cls           , method        )          {
		for(const level of this.chain(cls)) {
			const decl = level.methods.get(method);

			if(decl && (decl.isVirtual || decl.isOverride)) {
				return true;
			}
		}

		return false;
	}

	// Class where the virtual method was introduced (declared "virtual"), or null
	virtualRoot(cls           , method        )                   {
		let root                   = null;

		for(const level of this.chain(cls)) {
			const decl = level.methods.get(method);

			if(decl && decl.isVirtual) {
				root = level;
			}
		}

		return root;
	}

	// Class whose implementation of a virtual method a vtable of "cls" holds, or null if it is
	// still pure (abstract) at that level.
	implementation(cls           , method        )                   {
		for(const level of this.chain(cls)) {
			const decl = level.methods.get(method);

			if(decl && (decl.isVirtual || decl.isOverride)) {
				return decl.isPure ? null : level;
			}
		}

		return null;
	}

	// As in C++, a class is abstract when it says so or when it has pure virtual methods ("= 0") that
	// nothing in its hierarchy implements.
	isAbstract(cls           )          {
		return isAbstract(cls) || (!isStaticClass(cls) && !isExtension(cls) && this.unimplemented(cls).length > 0);
	}

	// Instantiable with "new": gets an allocator and needs a constructor
	isConcrete(cls           )          {
		return isConcrete(cls) && !this.isAbstract(cls);
	}

	// Pure virtual methods that no class in the hierarchy implements
	unimplemented(cls           )           {
		const out           = [];
		const seen = new Set        ();

		for(const level of this.chain(cls)) {
			for(const m of level.methodList) {
				if(seen.has(m.name) || !(m.isVirtual || m.isOverride)) {
					continue;
				}

				seen.add(m.name);

				if(this.implementation(cls, m.name) === null) {
					out.push(m.name);
				}
			}
		}

		return out;
	}
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
