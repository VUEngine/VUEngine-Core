// Virtual C transpiler, Node entry point (development and tests). Builds run the QuickJS version
// in dist/ instead (see README.md); the commands are described in cli.ts.
//
// Run with Node >= 22.18, or VUEngine Studio's Electron with ELECTRON_RUN_AS_NODE=1.

import { main } from "./cli.ts";
import { setHost } from "./host.ts";
import { nodeHost } from "./host-node.ts";

setHost(nodeHost);
process.exitCode = main(process.argv.slice(2));
