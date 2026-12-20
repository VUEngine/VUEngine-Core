# Virtual C transpiler

Turns VUEngine's Virtual C into the C (plus the macros in `source/Object.h`) that GCC compiles. It
replaces the shell and awk scripts in `../preprocessor`.

It is written in TypeScript with no dependencies, and runs on either of two JavaScript runtimes:

- **QuickJS** (`qjs`), which VUEngine Studio ships for Linux, Windows (MSYS and WSL) and macOS. Builds use
  it. It can't read TypeScript, so it runs the plain JavaScript modules in `dist/`, generated from the
  `.ts` files by `build.ts` and committed. It starts in a few milliseconds, which matters because the
  makefiles run the transpiler once per file.
- **Node.js** >= 22.18, which runs the `.ts` files directly (Node strips the types), for working on the
  transpiler and for the tests. VUEngine Studio's own executable (Electron 42, Node 24) works too, with
  `ELECTRON_RUN_AS_NODE=1`.

Both produce byte-identical output. On Formula-V, transpiling the 183 core files one by one takes about
9 s with QuickJS and 28 s with Electron as Node, and a full build takes 58 s against 1 min 26 s (the shell
scripts: 1 min 48 s), all on Linux.

## Using it

In VUEngine Studio, pick it in the settings under **Build › Virtual C: Transpiler** (`build.virtualC.transpiler`):
**Legacy** (the default) or **New (experimental)**. Do a clean build after switching.

The makefiles pick the transpiler with two variables (see `../make/makefile-transpiler`):

```sh
make ... -e VUENGINE_QUICKJS=<path to qjs>                # this transpiler on QuickJS (what Studio does)
make ... -e VUENGINE_NODE=<path to node>                  # this transpiler on Node, from the .ts files
make ...                                                  # legacy shell scripts
```

Do a clean build (`BUILD_ALL=1` and an empty `build/working`) when switching between them.

With the transpiler, the makefiles (`../make/makefile-compile`) also compile differently, to start as few
programs per file as possible (MSYS on Windows makes each one expensive): an asset is GCC plus one
`object` command, a source is `source`, GCC and `object`. `object` copies the object to its short hashed
name in `hashes/` (the same SHA-1 names as the legacy recipe, which keep Windows' path limits away from the
libraries) and fixes GCC's dependency file. Transpiled headers and sources start with a `#line` directive
naming the original file, so GCC's errors and warnings, and the debug information, point at the original
files and lines without any post-processing (the legacy recipe piped GCC through `processGCCOutput.sh`).

Commands, if you want to run it by hand (`qjs dist/vc.mjs ...` or `node vc.ts ...`; see `cli.ts`):

```sh
header --input Foo.h --output out/Foo.h --deps out/Foo.d <component options>
source --input Foo.c --output out/Foo.c <component options>
setup  --home <component> --name <X>SetupClasses --output X.c --objects <dir> --hierarchy <file>
object --object <file.o> --root <game home> --hashes <dir> --deps-in <file.dd> --deps-out <file.d> [--drop <file>]
```

## Working on it

After changing any `.ts` file, regenerate `dist/` and run the tests (a test fails if `dist/` is out of date):

```sh
node build.ts
VUENGINE_QUICKJS=<path to qjs> node --test test/*.test.ts
```

(`ELECTRON_RUN_AS_NODE=1 <VUEngine Studio's executable>` can stand in for `node`.) With
`VUENGINE_QUICKJS` set, the tests also run the QuickJS build and compare its output with Node's.

The transpiler never touches the runtime directly: `host.ts` is the interface (files, folders,
printing), implemented by `host-node.ts` and `host-quickjs.ts`, and `paths.ts` handles paths, including
Windows drive letters. The entry points are `vc.ts` (Node) and `vc-quickjs.ts` (QuickJS, built as
`dist/vc.mjs`); both call `cli.ts`.

Diagnostics are printed as `file:line:col: error|warning: message`, the format GCC and Studio's
problem matcher use.

## How it works

| File | Role |
|---|---|
| `lexer.ts` | Lossless tokenizer. Comments, whitespace, line splices and directives are kept as tokens, so the output only changes where a rule applies. |
| `syntax.ts` | Bracket matching, file-level scanning, text normalization. |
| `classes.ts` | Parses `class Foo : Base { ... }`, indexes the classes of every visible component, and resolves methods through a hierarchy (with extensions). |
| `components.ts` | Which components a file can see: the game's `config.make` plugin closure plus the engine. |
| `definitions.ts` | Method definitions, file-level method prototypes, `class X;` / `friend class X;`. |
| `translate.ts` | Calls: `X::m(...)`, `Base::...`, `new`, `delete`, `safeCast`, `getInstance`... |
| `header.ts`, `source.ts`, `setup.ts` | The three commands. |
| `cli.ts` | Command-line parsing and output files, shared by both runtimes. |

Every run needs to know which header declares which class across all the game's components (225
headers for Formula-V). `build/working/classes/index-cache.json` records each header's timestamp, size
and classes, so a run only reads the headers that changed: a header run opens about 9 headers instead
of 235. That matters on Windows, where every file a new process opens is expensive. Parallel runs
replace the cache atomically, and a missing or broken cache is rebuilt.

Unlike the shell scripts, it doesn't depend on processing order, shared dictionaries or lock folders.
Each invocation parses the original headers it needs, so headers and sources can be transpiled in
parallel, and the class-table files under `build/working/classes` are no longer written. The
per-component `classesHierarchy.txt` is still written, because the makefiles use it as a stamp.

Line numbers are preserved: replacements keep the newlines they span, and multi-line insertions
(guarded forward declarations, oversized class blocks) are followed by a `#line` directive. GCC's
messages therefore point at the right lines of the original files.

## Differences from the shell scripts

Fixed:

- `::`, `new` and `delete` inside string literals and comments are left alone (asserts used to read
  `" Foo_bar: ..."`).
- A method a class declares itself is called, even if an ancestor has one with the same name (e.g.
  `Sound::getSpec` used to call `Component_getSpec`).
- A private method (defined in a `.c` file, not declared in the header) can't reuse the name of an
  inherited method: that's an error. Otherwise `Class::method` would mean the private method in that
  file and the inherited one everywhere else, and the base class's code would keep calling its own
  version on the same object; for an inherited virtual, the private method could never be called at
  all. The scripts silently called the inherited method. Rename the private method, declare it
  `override` in the header, or declare it in the header to hide the inherited one everywhere (C++
  name hiding: static binding, the same meaning in every file).
- `X::constructor` and `X::destructor` used as addresses are always X's own.
- `delete` ends at its own `;`, not the last `;` on the line. `Base::constructor(...)` and the other
  rewrites are token-based, not `sed` over whole lines.
- `, )` is no longer silently deleted everywhere (it hid two typos).
- Classes are visible game-wide, as the global dictionaries made them, but without the races.

New errors: `override` with no virtual method above it; `virtual` on an already virtual method; a
non-virtual method hiding a virtual one; static/non-static mismatches between a declaration and its
definition; a pure virtual method with a definition; `Base::m` where m is abstract; `new` on
abstract, singleton, static or mutation classes; attributes in mutation, extension or static classes;
missing `;` in class declarations; concrete classes without a constructor; methods of more than
one class in one source file.

New warnings: a method declared twice with the same signature; wrong argument counts in calls to
known methods; calls to methods a class doesn't have; an extension class whose base doesn't match
the extended class. A header's warnings are reported once, when that header is transpiled, not by
every file that reads it.

Abstract classes follow C++: a class is abstract when it is marked `abstract` or when it has pure
virtual methods (`= 0`) that nothing in its hierarchy implements, its own or inherited. Abstract
classes get no allocator (`Foo_new`) and need no constructor, and `new` on one is an error that
names the missing methods. (The scripts only knew the `abstract` keyword and generated allocators
for the rest.)

## Tests

```sh
ELECTRON_RUN_AS_NODE=1 /opt/VUEngine/vuengine-studio --test test/*.test.ts
```
