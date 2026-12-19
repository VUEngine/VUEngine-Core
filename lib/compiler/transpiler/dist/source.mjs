// Source transpilation: method definitions get the implicit "this", the class' definition
// macros are emitted before the first method, and calls are translated.

import {
	                                                  isMutation, isSingleton, isStaticClass, parseFile,
} from "./classes.mjs";
import { findClassStatements, findMethodDefinitions, findMethodPrototypes,                       } from "./definitions.mjs";
                                                    
import { rewriteClassStatements } from "./header.mjs";
import { Rewriter } from "./rewriter.mjs";
                                             
import { translateCode } from "./translate.mjs";

                               
	               
	                         
 

export function transpileSource(file        , table            , diags             )               {
	const parsed = parseFile(file, diags);
	const { view, top } = parsed;
	const tokens = view.tokens;
	const rewriter = new Rewriter(tokens);
	const statements = findClassStatements(view, top);
	const allDefinitions = findMethodDefinitions(view, top);
	const at = (i        )                                => tokens[i];

	// Definitions of the functions that Object.h's macros generate (e.g. "void Foo::setVTable(){}"
	// stubs for classes compiled out) are plain functions of some other class.
	const stubs = allDefinitions.filter((d) => MACRO_GENERATED_METHODS.has(d.method));
	const definitions = allDefinitions.filter((d) => !MACRO_GENERATED_METHODS.has(d.method));

	for(const stub of stubs) {
		rewriter.replace(stub.headStart, stub.closeIdx + 1, `${stub.returnType} ${stub.className}_${stub.method}(${stub.params})`);
	}

	// File-level method prototypes: "void Foo::bar(int x);"
	const localMethods = new Set        ();

	for(const proto of findMethodPrototypes(view, top)) {
		const declared = table.get(proto.className);
		const decl = declared ? table.find(declared, proto.method) : null;
		const isStatic = proto.isStatic || (decl ? decl.decl.isStatic : true);
		const params = isStatic ? proto.params : `void* _this${proto.params ? ", " + proto.params : ""}`;
		localMethods.add(`${proto.className}::${proto.method}`);
		rewriter.replace(proto.headStart, proto.closeIdx + 1, `${proto.returnType} ${proto.className}_${proto.method}(${params})`);
	}

	for(const cls of parsed.classes) {
		diags.error(file, cls.line, cls.col, `classes must be declared in headers, not in source files: ${cls.name}`);
	}

	// Which class does this file implement?
	const definedClasses = [...new Set(definitions.map((d) => d.className))];
	const declaredKind = statements.find((s) => s.kind === "extension" || s.kind === "mutation") ?? null;

	if(definedClasses.length > 1) {
		const second = definitions.find((d) => d.className === definedClasses[1]) ;
		diags.error(file, at(second.classIdx).line, at(second.classIdx).col,
			`a source file can only define the methods of one class, but this one defines methods of ${definedClasses.join(", ")}`);
	}

	const className = definedClasses[0] ?? declaredKind?.className ?? null;
	const cls = className ? table.get(className) : null;

	if(className && !cls) {
		const first = definitions[0] ?? null;
		const pos = first ? at(first.classIdx) : { line: 1, col: 1 };
		diags.error(file, pos.line, pos.col, `class ${className} is not declared in any header visible to this component`);
	}

	const isExtensionFile = declaredKind?.kind === "extension" && declaredKind.className === className;
	const isMutationFile = declaredKind?.kind === "mutation" && declaredKind.className === className;

	if(declaredKind && declaredKind.className !== className && className) {
		const pos = at(declaredKind.start);
		diags.error(file, pos.line, pos.col, `"${declaredKind.kind} class ${declaredKind.className};" does not match the methods defined in this file (${className})`);
	}

	if(cls && isMutation(cls) && !isMutationFile) {
		const pos = definitions.length > 0 ? at(definitions[0].classIdx) : { line: 1, col: 1 };
		diags.error(file, pos.line, pos.col, `the source of mutation class ${cls.name} must declare "mutation class ${cls.name};"`);
	}

	if(cls && isMutationFile && !isMutation(cls)) {
		const pos = at(declaredKind .start);
		diags.error(file, pos.line, pos.col, `${cls.name} is not declared as a mutation class`);
	}

	rewriteClassStatements(view, rewriter, statements);

	if(cls && definitions.length > 0) {
		const extensionDecls = isExtensionFile ? table.extensionsOf(cls.name) : [];
		checkDefinitions(file, cls, definitions, extensionDecls, isExtensionFile, view, table, diags);

		const prelude = classPrelude(file, cls, definitions, isExtensionFile, view, table, diags);
		insertPrelude(rewriter, definitions[0], prelude);

		for(const def of definitions) {
			rewriteDefinition(rewriter, def, cls.name);
		}
	}

	const definedMethods = new Set(definitions.filter((d) => d.className === className).map((d) => d.method));
	translateCode({ file, view, rewriter, table, diags, fileClass: cls, localMethods, definedMethods });

	return { output: rewriter.render(), className };
}

const MACRO_GENERATED_METHODS = new Set([
	"setVTable", "checkVTable", "restoreMethods", "getClass", "getObjectSize", "getSize", "getClassName", "getBaseClass",
]);

function checkDefinitions(
	file        , cls           , definitions                    , extensionDecls             , isExtensionFile         ,
	view           , table            , diags             ,
)       {
	const seen = new Set        ();

	for(const def of definitions) {
		const t = view.tokens[def.classIdx];

		if(seen.has(def.method)) {
			diags.error(file, t.line, t.col, `${def.className}::${def.method} is defined more than once`);
		}

		seen.add(def.method);

		let decl                         = isExtensionFile ? undefined : cls.methods.get(def.method);

		for(const ext of extensionDecls) {
			decl = decl ?? ext.methods.get(def.method);
		}

		if(isExtensionFile && !decl && cls.methods.has(def.method)) {
			diags.error(file, t.line, t.col, `${cls.name}::${def.method} is declared in ${cls.name}'s own header; it can't be defined in an extension`);
		}

		if(decl && decl.isStatic !== def.isStatic) {
			diags.error(file, t.line, t.col, decl.isStatic
				? `${cls.name}::${def.method} is declared static; its definition must start with "static"`
				: `${cls.name}::${def.method} is not declared static, but its definition starts with "static"`);
		}

		if(decl && decl.isPure) {
			diags.error(file, t.line, t.col, `${cls.name}::${def.method} is declared pure ("= 0") but has a definition`);
		}

		// A private method (defined here, not declared in the header) can't reuse the name of an inherited
		// method: "Class::method" would mean this definition inside this file and the inherited one
		// everywhere else (the legacy scripts silently called the inherited one), and the base class's own
		// code would keep calling its version on the same object. Rename it, or declare it in the header.
		const base = !decl && !isExtensionFile && cls.name !== "Object" ? table.get(cls.base) : null;
		const inherited = base ? table.find(base, def.method) : null;

		if(inherited && !MACRO_GENERATED_METHODS.has(def.method) && def.method !== "constructor" && def.method !== "destructor") {
			const owner = `${inherited.owner.name}::${def.method}`;
			const fix = inherited.decl.isVirtual || inherited.decl.isOverride
				? `declare it "override" in ${cls.name}'s header (as a private method it could never be called through the vtable)`
				: `give it another name, or declare it in ${cls.name}'s header to hide ${owner} everywhere`;
			diags.error(file, t.line, t.col,
				`${cls.name}::${def.method} is not declared in ${cls.name}'s header but has the name of the inherited ${owner}: ${fix}`);
		}
	}

	if(!isExtensionFile && !isStaticClass(cls) && !isMutation(cls) && !definitions.some((d) => d.method === "destructor")) {
		const t = view.tokens[definitions[0].classIdx];
		diags.error(file, t.line, t.col, `the source file of ${cls.name} must define ${cls.name}::destructor()`);
	}
}

function prototype(className        , def                  )         {
	return `${def.returnType} ${className}_${def.method}(${parameters(def)});`;
}

function parameters(def                  )         {
	if(def.isStatic) {
		return def.params;
	}

	return `void* _this __attribute__((unused))${def.params ? ", " + def.params : ""}`;
}

function classPrelude(
	file        , cls           , definitions                    , isExtensionFile         , view           , table            , diags             ,
)         {
	const C = cls.name;
	const B = cls.base;
	const prototypes = definitions.map((d) => prototype(C, d)).join(" ");

	if(isExtensionFile) {
		return prototypes;
	}

	if(isStaticClass(cls)) {
		return `__CLASS_FUNDAMENTAL_DEFINITION(${C}, ${B}) ${prototypes}`;
	}

	if(isMutation(cls)) {
		return `__MUTATION_CLASS_DEFINITION(${C}, ${B}) ${prototypes}`;
	}

	let prelude = `__CLASS_DEFINITION(${C}, ${B}) ${prototypes}`;

	if(table.isConcrete(cls)) {
		const constructor = definitions.find((d) => d.method === "constructor");

		if(!constructor) {
			const t = view.tokens[definitions[0].classIdx];
			diags.error(file, t.line, t.col, `the source file of ${C} must define ${C}::constructor()`);
			return prelude;
		}

		if(constructor.paramNames.some((n) => n === null || n === "...")) {
			const t = view.tokens[constructor.classIdx];
			diags.error(file, t.line, t.col, `all the parameters of ${C}::constructor must be named, and it can't be variadic`);
		}

		const names = constructor.paramNames.map((n) => `, ${n}`).join("");
		prelude += ` __CLASS_NEW_DEFINITION(${C}, ${constructor.params || "void"})__CLASS_NEW_END(${C}, this${names});`;
	}
	else if(isSingleton(cls)) {
		const custom = customSingletonMacro(view);

		if(custom) {
			prelude += ` ${custom}(${C});`;
		}
		else if(cls.modifiers.has("dynamic_singleton")) {
			prelude += ` __SINGLETON_DYNAMIC(${C});`;
		}
		else if(C.includes("MemoryPool")) {
			prelude += ` __SINGLETON(${C}, __MEMORY_POOL_SECTION_ATTRIBUTE);`;
		}
		else {
			prelude += ` __SINGLETON(${C}, __STATIC_SINGLETONS_DATA_SECTION_ATTRIBUTE);`;
		}
	}

	return prelude;
}

// A file can provide its own singleton definition macro: "#define MY_SINGLETON(ClassName) ..."
function customSingletonMacro(view           )                {
	const tokens = view.tokens;

	for(let i = 0; i < tokens.length; i++) {
		if(tokens[i].directive === "define" && tokens[i].kind === "ident" && tokens[i].text === "define") {
			const name = view.next(i);

			if(view.isIdent(name) && tokens[name].text.includes("SINGLETON") && tokens[name + 1]?.text === "(") {
				return tokens[name].text;
			}
		}
	}

	return null;
}

// The prelude goes on the line of the first method definition, so it shares that definition's
// conditional compilation (tool classes wrap their whole file, includes too, in #ifdef __TOOLS).
function insertPrelude(rewriter          , first                  , prelude        )       {
	rewriter.insert(first.headStart, prelude + " ");
}

function rewriteDefinition(rewriter          , def                  , className        )       {
	rewriter.replace(def.headStart, def.closeIdx + 1, `${def.returnType} ${className}_${def.method}(${parameters(def)})`);

	if(def.isStatic) {
		return;
	}

	const where = `${className}::${def.method}`;
	let prologue =
		`__CHECK_STACK_STATUS NM_ASSERT(!isDeleted(_this), "${where}: null this"); ` +
		`${className} this __attribute__((unused)) = __SAFE_CAST(${className}, _this); ` +
		`ASSERT(!isDeleted(this), "${where}: this failed the cast");`;

	if(def.isSecure) {
		prologue += ` NM_ASSERT(_authorized, "${where}: unauthorized access");`;
	}

	rewriter.insert(def.braceIdx + 1, prologue);
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
