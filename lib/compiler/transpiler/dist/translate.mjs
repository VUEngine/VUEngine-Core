// Translation of Virtual C expressions inside code:
//
//   X::m(o, ...)        -> __VIRTUAL_CALL(X, m, o, ...)   when m is virtual in X's hierarchy
//                       -> A_m((A)o, ...)                 when m is a non-virtual method inherited from A
//                       -> X_m(...)                       when m is X's own or static
//   X::m                -> X_m (or the class that implements/declares m)
//   Base::constructor(...) / Base::destructor() / Base::m(this, ...)
//   X::safeCast(o) / X::overrides(o, m) / X::mutateMethod(m, f) / X::getInstance()
//   new X(...) / new Struct; / delete expression;
//
// String literals, character literals and comments are never touched.

import {
	                                 IMPLICIT_METHODS, isAbstract, isExtension, isMutation, isSingleton, isStaticClass,                 
} from "./classes.mjs";
                                                    
                                        
                                              
import { splitTopLevel,                } from "./syntax.mjs";

                                     
	             
	                
	                   
	                  
	                   
	                                                                   
	                            
	                                                                                       
	                           
	                                            
	                             
 

// Name of the base class that "Base::" refers to in a file implementing the given class.
export function baseClassName(cls           )         {
	return cls.base;
}

export function translateCode(ctx                    , start = 0, end = ctx.view.tokens.length)       {
	const { view, rewriter } = ctx;
	const tokens = view.tokens;

	for(let i = start; i < end; i++) {
		const t = tokens[i];

		if(t.kind !== "ident" || rewriter.isClaimed(i)) {
			continue;
		}

		const next = view.next(i);

		if(t.text === "new" && !isMemberAccess(view, i)) {
			translateNew(ctx, i);
			continue;
		}

		if(t.text === "delete" && !isMemberAccess(view, i)) {
			translateDelete(ctx, i);
			continue;
		}

		if(view.is(next, "::") && !view.is(view.prev(i), "::") && !isMemberAccess(view, i)) {
			const method = view.next(next);

			if(!view.isIdent(method)) {
				error(ctx, tokens[next], `expected a method name after "${t.text}::"`);
				continue;
			}

			if(rewriter.isClaimed(next) || rewriter.isClaimed(method)) {
				continue;
			}

			translateScoped(ctx, i, method);
		}
	}
}

function isMemberAccess(view           , i        )          {
	const p = view.prev(i);
	return view.is(p, ".") || view.is(p, "->");
}

function error(ctx                    , t       , message        )       {
	ctx.diags.error(ctx.file, t.line, t.col, message);
}

function warning(ctx                    , t       , message        )       {
	ctx.diags.warning(ctx.file, t.line, t.col, message);
}

// Index of the ")" closing a call whose "(" is at openIdx, and whether it has no arguments.
function callArguments(view           , openIdx        )                                    {
	const close = view.matching(openIdx);
	return { close, empty: view.next(openIdx) === close };
}

function translateScoped(ctx                    , classIdx        , methodIdx        )       {
	const { view, rewriter, table } = ctx;
	const tokens = view.tokens;
	const className = tokens[classIdx].text;
	const method = tokens[methodIdx].text;
	const openIdx = view.next(methodIdx);
	const isCall = view.is(openIdx, "(");
	const callEnd = isCall ? openIdx + 1 : methodIdx + 1;
	const args = isCall ? callArguments(view, openIdx) : { close: -1, empty: true };
	const at = tokens[classIdx];

	const replaceCallHead = (text        )       => rewriter.replace(classIdx, callEnd, text);

	if(isCall && args.close < 0) {
		error(ctx, at, `unbalanced parentheses in call to ${className}::${method}`);
		return;
	}

	//———————————————————————————————————————— Base::
	if(className === "Base") {
		const cls = ctx.fileClass;

		if(!cls) {
			error(ctx, at, `"Base::${method}" can only be used in the methods of a class`);
			replaceCallHead(isCall ? `Base_${method}(` : `Base_${method}`);
			return;
		}

		const baseName = baseClassName(cls);
		const base = table.get(baseName);

		if(method === "constructor" && isCall) {
			replaceCallHead(`__CONSTRUCT_BASE(${baseName}, this${args.empty ? "" : ", "}`);
			return;
		}

		if(method === "destructor" && isCall) {
			if(!args.empty) {
				error(ctx, at, `Base::destructor() takes no arguments`);
			}

			const prefix = isSingleton(cls) ? "_singletonConstructed = __SINGLETON_NOT_CONSTRUCTED; " : "";
			rewriter.replace(classIdx, args.close + 1, `${prefix}__DESTROY_BASE`);
			return;
		}

		if(!base) {
			error(ctx, at, `base class ${baseName} of ${cls.name} is not declared in any visible header`);
			replaceCallHead(isCall ? `${baseName}_${method}(` : `${baseName}_${method}`);
			return;
		}

		if(table.isVirtual(base, method)) {
			const implementation = table.implementation(base, method);

			if(!implementation) {
				error(ctx, at, `Base::${method} is abstract in ${baseName}: there is no implementation to call`);
			}

			if(!isCall) {
				rewriter.replace(classIdx, methodIdx + 1, `${implementation?.name ?? baseName}_${method}`);
				return;
			}

			if(args.empty) {
				error(ctx, at, `Base::${method}() must be passed the object ("this") as its first argument`);
			}

			replaceCallHead(`__CALL_BASE_METHOD(${baseName}, ${method}, `);
			return;
		}

		translateResolved(ctx, base, classIdx, methodIdx, openIdx, isCall, args.empty, `Base::${method}`);
		return;
	}

	//———————————————————————————————————————— Special pseudo-methods
	if(isCall) {
		switch(method) {
			case "safeCast":
				replaceCallHead(`__SAFE_CAST(${className}, `);
				return;

			case "overrides":
				replaceCallHead(`__OVERRIDES_METHOD(${className}, `);
				return;

			case "mutateMethod":
				replaceCallHead(`__CLASS_MUTATE_METHOD(${className}, `);
				return;
		}
	}

	const cls = table.get(className);

	if(!cls) {
		// Not a Virtual C class (or not visible): plain name mangling
		rewriter.replace(classIdx, methodIdx + 1, `${className}_${method}`);
		return;
	}

	if(method === "getInstance" && isSingleton(cls) && isCall) {
		if(!args.empty) {
			error(ctx, at, `${className}::getInstance() takes no arguments`);
		}

		const requester = ctx.fileClass ? `(ClassPointer)&${ctx.fileClass.name}_getBaseClass` : "NULL";
		replaceCallHead(`${className}_getInstance(${requester}`);
		return;
	}

	translateResolved(ctx, cls, classIdx, methodIdx, openIdx, isCall, args.empty, `${className}::${method}`);
}

// X::m where X is a known class (or Base:: for a non-virtual method of the base class)
function translateResolved(
	ctx                    , cls           , classIdx        , methodIdx        , openIdx        ,
	isCall         , emptyArgs         , spelled        ,
)       {
	const { view, rewriter, table } = ctx;
	const tokens = view.tokens;
	const method = tokens[methodIdx].text;
	const at = tokens[classIdx];
	const callEnd = isCall ? openIdx + 1 : methodIdx + 1;
	const replace = (name        , cast = "")       => {
		rewriter.replace(classIdx, callEnd, isCall ? `${name}(${cast}` : name);
	};

	// Constructors, destructors and the other macro-generated methods are never inherited
	if(IMPLICIT_METHODS.has(method)) {
		replace(`${cls.name}_${method}`);
		return;
	}

	if(table.isVirtual(cls, method)) {
		if(!isCall) {
			// The address of the implementation that cls's vtable holds
			const implementation = table.implementation(cls, method);

			if(!implementation) {
				error(ctx, at, `${spelled} is abstract: it has no implementation whose address could be taken`);
			}

			replace(`${(implementation ?? cls).name}_${method}`);
			return;
		}

		if(emptyArgs) {
			error(ctx, at, `virtual method ${spelled}() must be passed the object as its first argument`);
		}
		else {
			const found = table.find(cls, method);

			if(found) {
				checkArity(ctx, at, spelled, found.decl, openIdx);
			}
		}

		rewriter.replace(classIdx, callEnd, `__VIRTUAL_CALL(${cls.name}, ${method}, `);
		return;
	}

	// Non-virtual methods defined in this file for its own class shadow inherited ones
	if(ctx.fileClass?.name === cls.name && ctx.definedMethods?.has(method) && !cls.methods.has(method)) {
		replace(`${cls.name}_${method}`);
		return;
	}

	const found = table.find(cls, method);

	if(!found) {
		if(IMPLICIT_METHODS.has(method) || (ctx.fileClass && ctx.fileClass.name === cls.name) || ctx.localMethods?.has(`${cls.name}::${method}`)) {
			// Implicit methods and private methods of the class being implemented
			replace(`${cls.name}_${method}`);
			return;
		}

		warning(ctx, at, `class ${cls.name} has no method "${method}" in its hierarchy`);
		replace(`${cls.name}_${method}`);
		return;
	}

	const { owner, decl } = found;

	if(isCall) {
		checkArity(ctx, at, spelled, decl, openIdx);
	}

	if(decl.isStatic || owner.name === cls.name || !isCall) {
		replace(`${owner.name}_${method}`);
		return;
	}

	// Inherited non-virtual method: call the owner's implementation with a cast
	if(emptyArgs) {
		error(ctx, at, `method ${spelled}() must be passed the object as its first argument`);
		replace(`${owner.name}_${method}`);
		return;
	}

	replace(`${owner.name}_${method}`, `(${owner.name})`);
}

// Warns when a call passes a different number of arguments than the method declares. C can't
// catch this for argument-less static methods, whose prototypes are "()".
function checkArity(ctx                    , at       , spelled        , decl            , openIdx        )       {
	const { view } = ctx;
	const close = view.matching(openIdx);

	if(decl.paramNames.includes("...")) {
		return;
	}

	const passed = view.next(openIdx) === close ? 0 : splitTopLevel(view, openIdx + 1, close, ",").length;
	const expected = decl.paramNames.length + (decl.isStatic ? 0 : 1);

	if(passed !== expected) {
		const what = decl.isStatic ? "static method" : "method";
		warning(ctx, at, `${what} ${spelled} takes ${expected} argument${expected === 1 ? "" : "s"}${decl.isStatic ? "" : " (including the object)"}, but ${passed} ${passed === 1 ? "is" : "are"} passed`);
	}
}

function translateNew(ctx                    , newIdx        )       {
	const { view, rewriter, table } = ctx;
	const tokens = view.tokens;
	const typeIdx = view.next(newIdx);

	// "new" is only an operator when followed by a type name starting with an uppercase letter
	if(!view.isIdent(typeIdx) || !/^[A-Z]/.test(tokens[typeIdx].text) || rewriter.isClaimed(typeIdx)) {
		return;
	}

	const typeName = tokens[typeIdx].text;
	const after = view.next(typeIdx);
	const cls = table.get(typeName);

	if(view.is(after, "(")) {
		if(cls) {
			if(table.isAbstract(cls)) {
				const missing = isAbstract(cls) ? [] : table.unimplemented(cls);
				error(ctx, tokens[newIdx], `cannot instantiate abstract class ${typeName}` +
					(missing.length > 0 ? ` (it doesn't implement ${missing.join(", ")})` : ""));
			}
			else if(isSingleton(cls)) {
				error(ctx, tokens[newIdx], `cannot instantiate singleton class ${typeName}; use ${typeName}::getInstance()`);
			}
			else if(isStaticClass(cls)) {
				error(ctx, tokens[newIdx], `cannot instantiate static class ${typeName}`);
			}
			else if(isMutation(cls) || isExtension(cls)) {
				error(ctx, tokens[newIdx], `cannot instantiate ${typeName}: mutation classes are applied with mutateTo()`);
			}
		}

		rewriter.replace(newIdx, typeIdx + 1, `${typeName}_new`);
		return;
	}

	// "new Vector3D;" allocates the struct even though a static class shares its name
	if(cls && !isStaticClass(cls)) {
		error(ctx, tokens[newIdx], `missing constructor arguments: use "new ${typeName}(...)"`);
	}

	if(!view.is(after, ";")) {
		error(ctx, tokens[newIdx], `"new ${typeName}" without arguments allocates a struct and must end a statement`);
	}

	rewriter.replace(newIdx, typeIdx + 1, `__NEW_BASIC(${typeName})`);
}

function translateDelete(ctx                    , deleteIdx        )       {
	const { view, rewriter } = ctx;
	const tokens = view.tokens;
	const first = view.next(deleteIdx);

	// Not the operator: "delete" used as a plain identifier
	if(first < 0 || [";", ",", ")", "=", "]", "}"].some((s) => view.is(first, s))) {
		return;
	}

	const inDirective = tokens[deleteIdx].directive !== null;
	let i = first;

	while(i >= 0 && i < tokens.length) {
		const t = tokens[i];

		if(inDirective && t.directive === null) {
			break;
		}

		if(t.kind === "punct" && (t.text === "(" || t.text === "[" || t.text === "{")) {
			const m = view.matching(i);

			if(m < 0) {
				break;
			}

			i = m + 1;
			continue;
		}

		if(t.kind === "punct" && (t.text === ";" || t.text === "}" || t.text === ")" || t.text === ",")) {
			break;
		}

		i++;
	}

	const terminator = i >= 0 && i < tokens.length && view.is(i, ";");

	if(!terminator && !inDirective) {
		error(ctx, tokens[deleteIdx], `"delete" must be used as a statement ("delete expression;")`);
		return;
	}

	// End of the expression: the ";" or, in a macro body, the end of the directive
	let end = i;

	if(!terminator) {
		end = view.prev(i < 0 ? tokens.length : i) + 1;
	}

	rewriter.replace(deleteIdx, deleteIdx + 1, "__DELETE(");
	rewriter.insert(end, ")");
}

// Generated by build.ts from the .ts file of the same name. Do not edit.
