// Run with: node --test test/*.test.ts   (or ELECTRON_RUN_AS_NODE=1 <VUEngine Studio> --test test/*.test.ts)
// Set VUENGINE_QUICKJS to a qjs executable to also check the QuickJS build in dist/ against Node.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildDist } from "../build.ts";
import { ClassIndex, ClassTable, listFiles } from "../classes.ts";
import { Diagnostics } from "../diagnostics.ts";
import { transpileHeader } from "../header.ts";
import { setHost } from "../host.ts";
import { nodeHost } from "../host-node.ts";
import { sha1 } from "../sha1.ts";
import { tokenize } from "../lexer.ts";
import * as paths from "../paths.ts";
import { transpileSource } from "../source.ts";

setHost(nodeHost);

const here = path.dirname(fileURLToPath(import.meta.url));
const transpilerHome = path.resolve(here, "..");
const engineHome = path.resolve(here, "../../../..");

//——————————————————————————————————————————————————————————————————————————————————————————— runtimes

test("dist/ is up to date with the .ts files (run build.ts)", () => {
	for(const [name, content] of buildDist()) {
		const file = path.join(transpilerHome, "dist", name);
		assert.ok(fs.existsSync(file), `dist/${name} is missing`);
		assert.equal(fs.readFileSync(file, "utf8"), content, `dist/${name} is out of date`);
	}
});

test("paths: POSIX and Windows forms", () => {
	assert.equal(paths.join("a/b", "../c", "./d.h"), "a/c/d.h");
	assert.equal(paths.join("/x", "y"), "/x/y");
	assert.equal(paths.normalize("C:\\Users\\me\\..\\vb\\core"), "C:/Users/vb/core");
	assert.equal(paths.dirname("C:/vb/core.h"), "C:/vb");
	assert.equal(paths.dirname("C:/core.h"), "C:/");
	assert.equal(paths.dirname("/core.h"), "/");
	assert.equal(paths.dirname("core.h"), ".");
	assert.equal(paths.basename("C:\\vb\\core\\Object.h"), "Object.h");
	assert.equal(paths.relative("/vb/core", "/vb/core/source/Object.h"), "source/Object.h");
	assert.equal(paths.relative("/vb/core/x", "/vb/plugins/y"), "../../plugins/y");
	assert.equal(paths.relative("C:/vb/core", "C:/vb/core/source/Object.h"), "source/Object.h");
	assert.ok(paths.isAbsolute("C:/vb") && paths.isAbsolute("c:\\vb") && paths.isAbsolute("/vb") && !paths.isAbsolute("vb/c"));
	assert.equal(paths.forMake("C:/Users/me/game/build/x.h"), "/c/Users/me/game/build/x.h");
	assert.equal(paths.forMake("/home/me/x.h"), "/home/me/x.h");
});

test("QuickJS build (dist/vc.mjs) gives the same output as Node", { skip: !process.env.VUENGINE_QUICKJS && "VUENGINE_QUICKJS not set" }, () => {
	const qjs = process.env.VUENGINE_QUICKJS!;
	const out = fs.mkdtempSync(path.join(os.tmpdir(), "vc-qjs-"));
	const vuengine = path.resolve(engineHome, "..");
	const args = (output: string): string[] => [
		"source", "--input", path.join(engineHome, "source/State/StateMachine.c"), "--output", output,
		"--component", "core", "--home", engineHome, "--engine", engineHome, "--platforms", path.join(vuengine, "platforms"),
		"--plugins", path.join(vuengine, "plugins"), "--user-plugins", path.join(vuengine, "user"),
		"--game-home", out, "--game-name", "Test", "--working", path.join(out, "working"),
	];

	execFileSync(qjs, [path.join(transpilerHome, "dist/vc.mjs"), ...args(path.join(out, "qjs.c"))]);
	execFileSync(process.execPath, [path.join(transpilerHome, "vc.ts"), ...args(path.join(out, "node.c"))]);
	assert.equal(fs.readFileSync(path.join(out, "qjs.c"), "utf8"), fs.readFileSync(path.join(out, "node.c"), "utf8"));
});

// A miniature engine: each test gets its own copy so the parse cache never mixes them up.
const FIXTURE: Record<string, string> = {
	"Object.h": `
abstract class Object : Object
{
	void* vTable;
	static Object getCast(void* object, ClassPointer a, ClassPointer b);
	void constructor();
	bool mutateTo(const void* targetClass);
}
`,
	"Shape.h": `
#include <Object.h>
class Point;
abstract class Shape : Object
{
	int16 x;
	void constructor(int16 x);
	void moveBy(int16 dx);
	virtual int32 area() = 0;
	virtual void draw(bool force);
	static Shape fromSpec(const void* spec);
}
`,
	"Square.h": `
#include <Shape.h>
class Square : Shape
{
	int16 side;
	void constructor(int16 x, int16 side);
	override int32 area();
	override void draw(bool force);
	void grow();
}
`,
	"Registry.h": `
singleton class Registry : Object
{
	int32 count;
	void add(Shape shape);
}
`,
	"Math2.h": `
static class Math2 : Object
{
	static int32 twice(int32 value);
}
static inline int32 Math2::twice(int32 value)
{
	return value << 1;
}
`,
};

function setup(extra: Record<string, string> = {}): { dir: string; table: ClassTable; diags: Diagnostics } {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-test-"));
	fs.mkdirSync(path.join(dir, "source"));

	for(const [name, text] of Object.entries({ ...FIXTURE, ...extra })) {
		fs.writeFileSync(path.join(dir, "source", name), text);
	}

	const diags = new Diagnostics();
	const table = new ClassTable(ClassIndex.build([{ name: "core", home: dir }]), diags);
	return { dir, table, diags };
}

function source(code: string, extra: Record<string, string> = {}): { out: string; diags: Diagnostics } {
	const { dir, table, diags } = setup({ ...extra, "Test.c": code });
	const out = transpileSource(path.join(dir, "source", "Test.c"), table, diags).output;
	return { out, diags };
}

function header(name: string, extra: Record<string, string> = {}): { out: string; diags: Diagnostics } {
	const { dir, table, diags } = setup(extra);
	const out = transpileHeader(path.join(dir, "source", name), table, diags).output;
	return { out, diags };
}

function messages(diags: Diagnostics): string[] {
	return diags.list.map((d) => `${d.severity}: ${d.message}`);
}

test("sha1: test vectors, and the same names as shasum", () => {
	assert.equal(sha1(""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
	assert.equal(sha1("abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
	assert.equal(sha1("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "84983e441c3bd26ebaae4aa1f95129e5e54670f1");
	assert.equal(sha1("a".repeat(1000)), "291e9a6c66994949b57ba5e650361e98fc36b1ba");
	assert.equal(sha1("ü—\n"), execFileSync("sh", ["-c", "printf 'ü—\\n' | shasum"]).toString().split(" ")[0], "non-ASCII (UTF-8)");

	const objectPath = "/build/working/objects/release/vuengine//other/I18n/source/I18n.o";
	const shasum = execFileSync("sh", ["-c", `echo ${objectPath} | shasum`]).toString().split(" ")[0];
	assert.equal(sha1(objectPath + "\n"), shasum);
});

test("cli: object copies to the hashed name and fixes the dependency file", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-object-"));
	const object = path.join(dir, "build/working/objects/release/Game/source/Foo.o");
	const transpiled = object.replace(/\.o$/, ".c");
	fs.mkdirSync(path.dirname(object), { recursive: true });
	fs.writeFileSync(object, Buffer.from([0, 1, 2, 255, 13, 10]));
	fs.writeFileSync(object.replace(/\.o$/, ".dd"), `Foo.o: ${transpiled} \\\n /x/Foo.h \\\n /x/Bar.h\n`);

	const run = (...args: string[]): void => {
		execFileSync(process.execPath, [path.join(transpilerHome, "vc.ts"), "object", ...args]);
	};
	run("--object", object, "--root", dir, "--hashes", path.join(dir, "hashes"),
		"--deps-in", object.replace(/\.o$/, ".dd"), "--deps-out", object.replace(/\.o$/, ".d"), "--drop", transpiled);

	const hashed = path.join(dir, "hashes", `${sha1("/build/working/objects/release/Game/source/Foo.o\n")}.o`);
	assert.deepEqual([...fs.readFileSync(hashed)], [0, 1, 2, 255, 13, 10], "binary copy");
	assert.equal(fs.readFileSync(object.replace(/\.o$/, ".d"), "utf8"), `${path.dirname(object)}/Foo.o:  \\\n /x/Foo.h \\\n /x/Bar.h\n`);
	assert.ok(!fs.existsSync(object.replace(/\.o$/, ".dd")));
});

test("cli: transpiled files start with a #line naming the original file", () => {
	const { dir } = setup({ "Test.c": SQUARE_C });
	const out = path.join(dir, "out.c");
	const vuengine = path.resolve(engineHome, "..");
	execFileSync(process.execPath, [path.join(transpilerHome, "vc.ts"), "source", "--input", path.join(dir, "source", "Test.c"), "--output", out,
		"--component", "core", "--home", dir, "--engine", dir, "--platforms", path.join(vuengine, "platforms"), "--plugins", path.join(vuengine, "plugins"),
		"--user-plugins", path.join(vuengine, "user"), "--game-home", dir, "--game-name", "Test", "--working", path.join(dir, "working")]);
	const text = fs.readFileSync(out, "utf8");
	assert.equal(text.split("\n")[0], `#line 1 "${path.join(dir, "source", "Test.c")}"`);
	assert.equal(text.split("\n").length, SQUARE_C.split("\n").length + 1, "one line added, which #line accounts for");
});

test("class index: the cache gives the same index, notices edits and survives corruption", () => {
	const { dir } = setup();
	const roots = [{ name: "core", home: dir }];
	const cacheFile = path.join(dir, "working", "index-cache.json");
	const summary = (index: ClassIndex): string => JSON.stringify([...index.primary.keys()].sort()) + JSON.stringify([...index.extensions.keys()].sort());

	const fresh = summary(ClassIndex.build(roots));
	assert.equal(summary(ClassIndex.build(roots, cacheFile)), fresh, "first run (writes the cache)");
	assert.ok(fs.existsSync(cacheFile));
	assert.equal(summary(ClassIndex.build(roots, cacheFile)), fresh, "second run (reads the cache)");

	// An edited header (different size) is scanned again
	fs.appendFileSync(path.join(dir, "source", "Math2.h"), "\nclass Extra : Object\n{\n}\n");
	assert.ok(ClassIndex.build(roots, cacheFile).primary.has("Extra"));

	// A new header is found, a removed one forgotten
	fs.writeFileSync(path.join(dir, "source", "Late.h"), "class Late : Object\n{\n\tvoid constructor();\n}\n");
	fs.rmSync(path.join(dir, "source", "Registry.h"));
	const updated = ClassIndex.build(roots, cacheFile);
	assert.ok(updated.primary.has("Late") && !updated.primary.has("Registry"));

	// A broken cache is ignored and rewritten
	fs.writeFileSync(cacheFile, "{ not json");
	assert.equal(summary(ClassIndex.build(roots, cacheFile)), summary(ClassIndex.build(roots)));
	assert.doesNotThrow(() => JSON.parse(fs.readFileSync(cacheFile, "utf8")));
});

//——————————————————————————————————————————————————————————————————————————————————————————— lexer

test("the lexer is lossless on every engine source file", () => {
	const files = [...listFiles(path.join(engineHome, "source"), ".h"), ...listFiles(path.join(engineHome, "source"), ".c")];
	assert.ok(files.length > 100);

	for(const file of files) {
		const text = fs.readFileSync(file, "utf8");
		assert.equal(tokenize(text).map((t) => t.text).join(""), text, file);
	}
});

test("the lexer keeps directives, splices and literals apart", () => {
	const tokens = tokenize("#define A(x) \\\n  Foo::bar(x)\nint s = \"Foo::bar\";\n#include <new/delete.h>\n");
	const end = tokens.findIndex((t) => t.kind === "newline");
	const define = tokens.slice(0, end).map((t) => t.text).join("");
	assert.equal(define, "#define A(x) \\\n  Foo::bar(x)");
	assert.ok(tokens.some((t) => t.kind === "string" && t.text === "\"Foo::bar\""));
	assert.ok(tokens.some((t) => t.kind === "opaque" && t.text === "<new/delete.h>"));
});

//——————————————————————————————————————————————————————————————————————————————————————————— headers

test("headers: class declarations become the class macros, keeping line numbers", () => {
	const { out, diags } = header("Square.h");
	assert.deepEqual(messages(diags), []);
	assert.match(out, /#define Square_METHODS\(ClassName\) Shape_METHODS\(ClassName\)\n/);
	assert.match(out, /#define Square_SET_VTABLE\(ClassName\) Shape_SET_VTABLE\(ClassName\) __VIRTUAL_SET\(ClassName, Square, area\); __VIRTUAL_SET\(ClassName, Square, draw\);/);
	assert.match(out, /#define Square_ATTRIBUTES Shape_ATTRIBUTES int16 side;/);
	assert.match(out, /__CLASS\(Square\);/);
	assert.match(out, /void Square_constructor\(void\* _this, int16 x, int16 side\);/);
	assert.match(out, /int32 Square_area\(void\* _this\);/);
	assert.match(out, /void Square_destructor\(void\* _this\);/);
	assert.match(out, /Square Square_new\(int16 x, int16 side\);/);
});

test("headers: pure virtual methods are declared but not set", () => {
	const { out } = header("Shape.h");
	assert.match(out, /__VIRTUAL_DEC\(ClassName, int32, area, ClassName\);/);
	assert.match(out, /__VIRTUAL_DEC\(ClassName, void, draw, ClassName, bool force\);/);
	assert.doesNotMatch(out, /__VIRTUAL_SET\(ClassName, Shape, area\)/);
	assert.match(out, /Shape Shape_fromSpec\(const void\* spec\);/);
	assert.doesNotMatch(out, /Shape_new/);
});

test("headers: forward declarations are guarded and followed by #line", () => {
	const { out } = header("Shape.h");
	assert.match(out, /#ifndef FORWARD_DECLARE_Point\n#define FORWARD_DECLARE_Point\n__FORWARD_CLASS\(Point\);\n#endif\n#line 3\n/);
});

test("headers: static inline methods", () => {
	const { out, diags } = header("Math2.h");
	assert.deepEqual(messages(diags), []);
	assert.match(out, /__CLASS_FUNDAMENTAL_METHODS\(Math2\);/);
	assert.match(out, /inline int32 Math2_twice\(int32 value\)\n\{/);
});

test("headers: override without a virtual base method is an error", () => {
	const { diags } = header("Bad.h", { "Bad.h": "class Bad : Shape\n{\n\tvoid constructor();\n\toverride void spin();\n\toverride int32 area();\n}\n" });
	assert.deepEqual(messages(diags), ["error: Bad::spin is marked override, but no base class of Bad declares a virtual method spin"]);
});

test("headers: re-declaring a virtual method as virtual is an error", () => {
	const { diags } = header("Bad.h", { "Bad.h": "abstract class Bad : Shape\n{\n\tvirtual void draw(bool force);\n}\n" });
	assert.match(messages(diags)[0], /already virtual in Shape/);
});

test("headers: mutation classes cannot add attributes", () => {
	const { diags } = header("Bad.h", { "Bad.h": "mutation class Bad : Square\n{\n\tint32 extra;\n}\n" });
	assert.match(messages(diags)[0], /mutation class Bad cannot add attributes/);
});

const PURE: Record<string, string> = {
	"Brush.h": "class Brush : Object\n{\n\tvoid constructor();\n\tvirtual void paint() = 0;\n}\n",
	"Pen.h": "class Pen : Brush\n{\n\tvoid constructor();\n}\n",
	"Marker.h": "class Marker : Pen\n{\n\tvoid constructor();\n\toverride void paint();\n}\n",
};

test("headers: pure virtual methods make a class abstract, as in C++", () => {
	for(const name of ["Brush.h", "Pen.h"]) {
		const { out, diags } = header(name, PURE);
		assert.deepEqual(messages(diags), [], name);
		assert.doesNotMatch(out, /_new\(/, `${name} gets no allocator`);
	}

	const { out } = header("Marker.h", PURE);
	assert.match(out, /Marker Marker_new\(void\);/);
});

test("sources: instantiating a class with unimplemented pure virtual methods is an error", () => {
	const { diags } = source("void f(void)\n{\n\tnew Pen();\n\tnew Marker();\n}\n", PURE);
	assert.deepEqual(messages(diags), ["error: cannot instantiate abstract class Pen (it doesn't implement paint)"]);
});

test("headers: concrete classes need a constructor", () => {
	const { diags } = header("Bad.h", { "Bad.h": "class Bad : Object\n{\n}\n" });
	assert.match(messages(diags)[0], /must declare a constructor/);
});

//——————————————————————————————————————————————————————————————————————————————————————————— sources

const SQUARE_C = `#include <Square.h>
friend class Shape;

void Square::constructor(int16 x, int16 side)
{
	Base::constructor(x);
	this->side = side;
}

void Square::destructor()
{
	Base::destructor();
}

int32 Square::area()
{
	return this->side * this->side;
}

void Square::draw(bool force)
{
	Base::draw(this, force);
	Square::moveBy(this, 1);
	Square::grow(this);
	Shape::draw(this, "Square::draw");
}

void Square::grow()
{
	Shape shape = new Square(0, 1);
	delete shape;
	Registry::add(Registry::getInstance(), Math2::twice(2));
}
`;

test("sources: definitions, prelude and allocator", () => {
	const { out, diags } = source(SQUARE_C);
	assert.equal(out.split("\n").length, SQUARE_C.split("\n").length, "line count is preserved");
	assert.match(out, /__CLASS_FRIEND_DEFINITION\(Shape\);/);
	assert.match(out, /__CLASS_DEFINITION\(Square, Shape\) void Square_constructor\(void\* _this __attribute__\(\(unused\)\), int16 x, int16 side\);/);
	assert.match(out, /__CLASS_NEW_DEFINITION\(Square, int16 x, int16 side\)__CLASS_NEW_END\(Square, this, x, side\);/);
	assert.match(out, /\{__CHECK_STACK_STATUS NM_ASSERT\(!isDeleted\(_this\), "Square::area: null this"\); Square this/);
	assert.ok(diags.list.every((d) => d.severity !== "error"), diags.format());
});

test("sources: calls are resolved through the hierarchy", () => {
	const { out } = source(SQUARE_C);
	assert.match(out, /__CONSTRUCT_BASE\(Shape, this, x\)/);
	assert.match(out, /__DESTROY_BASE;/);
	assert.match(out, /__CALL_BASE_METHOD\(Shape, draw, this, force\)/);
	assert.match(out, /Shape_moveBy\(\(Shape\)this, 1\)/);
	assert.match(out, /Square_grow\(this\)/);
	assert.match(out, /Square_new\(0, 1\)/);
	assert.match(out, /__DELETE\( shape\);/);
	assert.match(out, /Registry_add\(Registry_getInstance\(\(ClassPointer\)&Square_getBaseClass\), Math2_twice\(2\)\)/);
});

test("sources: virtual calls go through the vtable; strings are untouched", () => {
	const { out } = source(SQUARE_C);
	assert.match(out, /__VIRTUAL_CALL\(Shape, draw, this, "Square::draw"\)/);
});

test("sources: calling an abstract base method is an error", () => {
	const { diags } = source(SQUARE_C.replace("return this->side * this->side;", "return Base::area(this);"));
	assert.ok(messages(diags).includes("error: Base::area is abstract in Shape: there is no implementation to call"));
});

test("sources: static mismatches between declaration and definition are errors", () => {
	const { diags } = source(SQUARE_C.replace("void Square::grow()", "static void Square::grow()"));
	assert.ok(messages(diags).includes("error: Square::grow is not declared static, but its definition starts with \"static\""));
});

test("sources: instantiating abstract classes is an error", () => {
	const { diags } = source(SQUARE_C.replace("new Square(0, 1)", "new Shape(0)"));
	assert.ok(messages(diags).includes("error: cannot instantiate abstract class Shape"));
});

test("sources: wrong argument counts are reported", () => {
	const { diags } = source(SQUARE_C.replace("Math2::twice(2)", "Math2::twice(2, 3)"));
	assert.ok(messages(diags).includes("warning: static method Math2::twice takes 1 argument, but 2 are passed"));
});

test("sources: constructors and destructors are never inherited, even as addresses", () => {
	const { out } = source(`void* f(void)\n{\n\treturn (void*)Registry::destructor == (void*)&Registry::constructor ? NULL : NULL;\n}\n`);
	assert.match(out, /\(void\*\)Registry_destructor == \(void\*\)&Registry_constructor/);
});

test("sources: a private method can't reuse the name of an inherited one", () => {
	const code = SQUARE_C.replace("void Square::grow()", "void Square::moveBy(int16 dx)\n{\n}\n\nvoid Square::grow()");
	const { diags } = source(code);
	assert.ok(messages(diags).some((m) => m.startsWith("error: Square::moveBy is not declared in Square's header but has the name of the inherited Shape::moveBy")),
		diags.format());
});

test("sources: methods declared in the header hide inherited ones everywhere (C++ name hiding)", () => {
	const square = FIXTURE["Square.h"].replace("\tvoid grow();", "\tvoid grow();\n\tvoid moveBy(int16 dx);");
	const code = SQUARE_C.replace("void Square::grow()", "void Square::moveBy(int16 dx)\n{\n}\n\nvoid Square::grow()");
	const { out, diags } = source(code, { "Square.h": square });
	assert.ok(diags.list.every((d) => d.severity !== "error"), diags.format());
	assert.match(out, /Square_moveBy\(this, 1\)/);
});

test("sources: macros spanning lines keep their line splices", () => {
	const { out } = source(`#define DRAW(s) \\\n\tSquare::draw \\\n\t(s, true)\n`);
	assert.equal(out, `#define DRAW(s) \\\n\t__VIRTUAL_CALL(Square, draw, \\\ns, true)\n`);
});

test("sources: delete inside expressions and plain identifiers", () => {
	const { out } = source(`void f(Shape a, Shape b)\n{\n\tif(a) delete a; else delete (Shape)b;\n\tint delete = 0;\n}\n`);
	assert.match(out, /__DELETE\( a\); else __DELETE\( \(Shape\)b\);/);
	assert.match(out, /int delete = 0;/);
});
