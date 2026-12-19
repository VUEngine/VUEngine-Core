// Header transpilation: replaces each "class Foo : Base { ... }" declaration with the macros
// that Object.h turns into the class' struct, vtable and method prototypes.

import {
	                                                  isAbstract, isExtension, isMutation, isSingleton, isStaticClass,
	parseFile,
} from "./classes.mjs";
import {                      findClassStatements, findMethodDefinitions } from "./definitions.mjs";
                                                    
import { Rewriter } from "./rewriter.mjs";
                                             
import { translateCode } from "./translate.mjs";

                               
	               
	                     
 

export function transpileHeader(file        , table            , diags             )               {
	const parsed = parseFile(file, diags);
	const { view, top } = parsed;
	const rewriter = new Rewriter(view.tokens);

	for(const cls of parsed.classes) {
		validateClass(cls, table, diags);
		rewriter.replace(cls.start, cls.end, classBlock(cls, view, table), false);
	}

	rewriteClassStatements(view, rewriter, findClassStatements(view, top));

	// Inline method definitions after the class: "static inline void Foo::bar() { ... }"
	for(const def of findMethodDefinitions(view, top)) {
		const t = view.tokens[def.classIdx];

		if(!def.isStatic) {
			diags.error(file, t.line, t.col, `only static methods can be defined in a header: ${def.className}::${def.method}`);
		}

		rewriter.replace(def.headStart, def.closeIdx + 1, `${def.returnType} ${def.className}_${def.method}(${def.params})`);
	}

	const own = parsed.classes[0] ?? null;
	const fileClass = own ? (isExtension(own) ? table.get(own.name) : own) : null;
	translateCode({ file, view, rewriter, table, diags, fileClass });

	return { output: rewriter.render(), classes: parsed.classes };
}

// "class X;" -> guarded __FORWARD_CLASS; "friend class X;" -> __CLASS_FRIEND_DEFINITION.
// Multi-line replacements end with a #line directive so that the following code keeps its
// original line numbers.
export function rewriteClassStatements(view           , rewriter          , statements                  )       {
	for(const s of statements) {
		if(s.kind !== "forward") {
			rewriter.replace(s.start, s.end, `__CLASS_FRIEND_DEFINITION(${s.className});`);
			continue;
		}

		const last = view.tokens[s.end - 1];
		const lineStart = view.lineStart(s.start);
		const atLineStart = view.significant(lineStart, s.start).length === 0;
		const guard =
			`#ifndef FORWARD_DECLARE_${s.className}\n` +
			`#define FORWARD_DECLARE_${s.className}\n` +
			`__FORWARD_CLASS(${s.className});\n` +
			`#endif\n` +
			`#line ${last.line}\n`;

		rewriter.replace(s.start, s.end, (atLineStart ? "" : "\n") + guard, false);
	}
}

function validateClass(cls           , table            , diags             )       {
	const err = (line        , col        , message        )       => diags.error(cls.file, line, col, message);

	if(isSingleton(cls) && isAbstract(cls)) {
		err(cls.line, cls.col, `class ${cls.name} cannot be both singleton and abstract`);
	}

	if(cls.modifiers.has("singleton") && cls.modifiers.has("dynamic_singleton")) {
		err(cls.line, cls.col, `class ${cls.name} cannot be both singleton and dynamic_singleton`);
	}

	if(cls.name === "Object") {
		return;
	}

	if(cls.base === cls.name) {
		err(cls.line, cls.col, `class ${cls.name} cannot inherit from itself`);
		return;
	}

	const base = table.get(cls.base);

	if(!base) {
		err(cls.line, cls.col, `base class ${cls.base} of ${cls.name} is not declared in any header visible to this component`);
		return;
	}

	if(isExtension(cls)) {
		const primary = table.get(cls.name);

		if(!primary) {
			err(cls.line, cls.col, `extension of unknown class ${cls.name}`);
		}
		else if(primary.base !== cls.base) {
			diags.warning(cls.file, cls.line, cls.col, `extension class ${cls.name} : ${cls.base} does not match its declaration ${cls.name} : ${primary.base} in ${primary.file}`);
		}

		if(cls.fields.length > 0) {
			err(cls.line, cls.col, `extension class ${cls.name} cannot add attributes`);
		}

		for(const m of cls.methodList) {
			if(m.isVirtual || m.isOverride) {
				err(m.line, m.col, `extension class ${cls.name} cannot add virtual methods or overrides: ${m.name}`);
			}
		}

		return;
	}

	if(base.modifiers.has("final")) {
		err(cls.line, cls.col, `${cls.name} inherits from ${base.name}, which is final`);
	}

	if(isStaticClass(base) && base.name !== "Object" && !isStaticClass(cls)) {
		err(cls.line, cls.col, `${cls.name} cannot inherit from static class ${base.name}`);
	}

	if(isMutation(cls) && cls.fields.length > 0) {
		err(cls.line, cls.col, `mutation class ${cls.name} cannot add attributes: its instances keep the memory layout of ${cls.base}`);
	}

	if(isStaticClass(cls) && cls.fields.length > 0) {
		err(cls.line, cls.col, `static class ${cls.name} cannot have attributes`);
	}

	for(const m of cls.methodList) {
		const virtualAbove = table.isVirtual(base, m.name);

		if(m.isOverride && !virtualAbove) {
			err(m.line, m.col, `${cls.name}::${m.name} is marked override, but no base class of ${cls.name} declares a virtual method ${m.name}`);
		}
		else if(m.isVirtual && virtualAbove) {
			const root = table.virtualRoot(base, m.name);
			err(m.line, m.col, `${cls.name}::${m.name} is already virtual in ${root?.name ?? cls.base}; declare it with "override" instead of "virtual"`);
		}
		else if(!m.isVirtual && !m.isOverride && !m.isStatic && virtualAbove && m.name !== "constructor" && m.name !== "destructor") {
			err(m.line, m.col, `${cls.name}::${m.name} hides the virtual method ${m.name} of a base class; declare it with "override"`);
		}
	}

	// Abstract classes (explicitly, or with unimplemented pure virtual methods) need no constructor
	if(table.isConcrete(cls) && !cls.methods.has("constructor")) {
		err(cls.line, cls.col, `class ${cls.name} must declare a constructor (or be abstract)`);
	}
}

function prototype(cls           , m            )         {
	const inline = m.isInline ? "inline " : "";

	if(m.isStatic) {
		// "()" rather than "(void)": existing code calls some argument-less static methods with
		// leftover arguments; the transpiler warns about those instead (see translate.ts).
		return `${inline}${m.returnType} ${cls.name}_${m.name}(${m.params});`;
	}

	return `${inline}${m.returnType} ${cls.name}_${m.name}(void* _this${m.params ? ", " + m.params : ""});`;
}

function classBlock(cls           , view           , table            )         {
	const C = cls.name;
	const hasBase = C !== "Object";
	const fixed           = [];

	if(isExtension(cls)) {
		// Only the prototypes of the added methods
	}
	else if(isStaticClass(cls)) {
		fixed.push(`__CLASS_FUNDAMENTAL_METHODS(${C});`);
	}
	else {
		const decs = cls.methodList
			.filter((m) => m.isVirtual)
			.map((m) => `__VIRTUAL_DEC(ClassName, ${m.returnType}, ${m.name}, ClassName${m.params ? ", " + m.params : ""});`);
		const sets = cls.methodList
			.filter((m) => (m.isVirtual || m.isOverride) && !m.isPure)
			.map((m) => `__VIRTUAL_SET(ClassName, ${C}, ${m.name});`);
		const base = cls.base;

		fixed.push([`#define ${C}_METHODS(ClassName)`, hasBase ? `${base}_METHODS(ClassName)` : "", ...decs].filter((s) => s).join(" "));
		fixed.push([`#define ${C}_SET_VTABLE(ClassName)`, hasBase ? `${base}_SET_VTABLE(ClassName)` : "", ...sets].filter((s) => s).join(" "));
		fixed.push([`#define ${C}_ATTRIBUTES`, hasBase ? `${base}_ATTRIBUTES` : "", ...cls.fields].filter((s) => s).join(" "));
		fixed.push(`#ifndef FORWARD_DECLARE_${C}`, `#define FORWARD_DECLARE_${C}`, `__FORWARD_CLASS(${C});`, `#endif`, `__CLASS(${C});`);
	}

	const extras           = [];

	if(isInstantiable(cls) && isSingleton(cls)) {
		extras.push(`void ${C}_secure(ClassPointer const (*requesterClasses)[]);`, `${C} ${C}_getInstance(ClassPointer requesterClass);`);
	}

	if(!isStaticClass(cls) && !isExtension(cls) && !isMutation(cls) && !cls.methods.has("destructor")) {
		extras.push(`void ${C}_destructor(void* _this);`);
	}

	if(table.isConcrete(cls)) {
		const constructor = cls.methods.get("constructor");

		if(constructor) {
			extras.push(`${C} ${C}_new(${constructor.params || "void"});`);
		}
	}

	// Lay the prototypes out on the lines of their declarations so that the rest of the
	// header keeps its line numbers.
	const tokens = view.tokens;
	const firstLine = tokens[cls.start].line;
	const lastLine = tokens[cls.end - 1].line;
	const lines             = fixed.map((f) => [f]);
	let cursor = fixed.length;

	const put = (offset        , text        )       => {
		while(lines.length <= offset) {
			lines.push([]);
		}

		lines[offset].push(text);
	};

	for(const m of cls.methodList) {
		cursor = Math.max(cursor, m.line - firstLine);
		put(cursor, prototype(cls, m));
	}

	for(const extra of extras) {
		put(cursor, extra);
	}

	const atLineStart = view.significant(view.lineStart(cls.start), cls.start).length === 0;
	let text = (atLineStart ? "" : "\n") + lines.map((l) => l.join(" ")).join("\n");
	const used = lines.length - 1 + (atLineStart ? 0 : 1);
	const available = lastLine - firstLine;

	if(used <= available) {
		text += "\n".repeat(available - used);
	}
	else {
		text += `\n#line ${lastLine}\n`;
	}

	return text;
}

function isInstantiable(cls           )          {
	return !isStaticClass(cls) && !isExtension(cls);
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
