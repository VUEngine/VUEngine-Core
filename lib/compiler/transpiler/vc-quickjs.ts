// Virtual C transpiler, QuickJS entry point. Built into dist/vc.mjs by build.ts and run by the
// makefiles as: qjs dist/vc.mjs <command> <options> (the commands are described in cli.ts).

// @ts-ignore: QuickJS's built-in module
import * as std from "std";
import { main } from "./cli.ts";
import { setHost } from "./host.ts";
import { quickJsHost } from "./host-quickjs.ts";

declare const scriptArgs: string[];

setHost(quickJsHost);
const code = main(scriptArgs.slice(1));
std.out.flush();
std.err.flush();
std.exit(code);
