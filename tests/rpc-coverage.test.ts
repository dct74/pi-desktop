import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { RPC_COMMAND_TYPES } from "../src/rpc/rpc-commands.ts";

/**
 * Guards the RPC surface against pi releases.
 *
 * The pi CLI ships its protocol types with the package, so a pi upgrade that
 * adds or renames a command fails here instead of showing up later as a
 * missing feature.
 */

const RPC_TYPES_RELATIVE_PATH = "dist/modes/rpc/rpc-types.d.ts";

function resolvePiPackageRoot(): string | null {
	// A project-local `pi` (node_modules/.bin) can shadow the user's install and
	// is often an old transitive copy, so prefer binaries outside this repo.
	const projectRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
	const isProjectLocal = (candidate: string) => candidate.startsWith(projectRoot + path.sep);

	const candidates: string[] = [];
	const envDir = process.env.PI_PACKAGE_DIR?.trim();
	if (envDir) candidates.push(envDir);

	const binaries: string[] = [];
	try {
		binaries.push(...execFileSync("which", ["-a", "pi"], { encoding: "utf8" }).split("\n"));
	} catch {
		// pi is not on PATH; the well-known global roots below still apply.
	}
	for (const binary of binaries.map((entry) => entry.trim()).filter(Boolean)) {
		if (isProjectLocal(binary)) continue;
		let resolved = binary;
		try {
			resolved = execFileSync("readlink", ["-f", binary], { encoding: "utf8" }).trim() || binary;
		} catch {
			// Keep the unresolved binary path.
		}
		let dir = path.dirname(resolved);
		for (let depth = 0; depth < 6; depth += 1) {
			if (fs.existsSync(path.join(dir, "package.json"))) {
				if (!isProjectLocal(dir)) candidates.push(dir);
				break;
			}
			dir = path.dirname(dir);
		}
	}

	candidates.push(
		"/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent",
		"/usr/local/lib/node_modules/@earendil-works/pi-coding-agent",
		"/usr/lib/node_modules/@earendil-works/pi-coding-agent",
	);

	return candidates.find((dir) => fs.existsSync(path.join(dir, RPC_TYPES_RELATIVE_PATH))) ?? null;
}

/** Command names declared by the `RpcCommand` union of the installed pi. */
export function readPiRpcCommandTypes(source: string): string[] {
	const start = source.indexOf("export type RpcCommand = {");
	assert.ok(start >= 0, "RpcCommand union not found in pi rpc-types.d.ts");
	// The union ends at the next top-level declaration; records such as
	// `response` and `extension_ui_request` are separate types below it.
	// The union is a chain of object literals terminated by a top-level "};".
	const terminator = source.indexOf("\n};", start);
	assert.ok(terminator > start, "RpcCommand union terminator not found");
	const body = source.slice(start, terminator);
	const names = new Set<string>();
	for (const match of body.matchAll(/type:\s*"([a-z_]+)"/g)) {
		names.add(match[1]);
	}
	return [...names].sort();
}

test("app RPC surface covers every command the installed pi exposes", () => {
	const packageRoot = resolvePiPackageRoot();
	if (!packageRoot) {
		// pi not installed on this machine: nothing to compare against.
		return;
	}

	assert.ok(!packageRoot.startsWith(path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")));
	const piVersion = (() => {
		try {
			const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8")) as { version?: string };
			return manifest.version ?? "unknown";
		} catch {
			return "unknown";
		}
	})();
	const source = fs.readFileSync(path.join(packageRoot, RPC_TYPES_RELATIVE_PATH), "utf8");
	const piCommands = readPiRpcCommandTypes(source);
	assert.ok(piCommands.length > 20, `suspiciously few pi commands parsed: ${piCommands.length}`);

	const appCommands = new Set<string>(RPC_COMMAND_TYPES);
	const missing = piCommands.filter((command) => !appCommands.has(command));
	const stale = [...appCommands].filter((command) => !piCommands.includes(command)).sort();

	assert.deepEqual(
		missing,
		[],
		`pi ${piVersion} exposes RPC commands the app does not send yet: ${missing.join(", ")} (add them to RPC_COMMAND_TYPES and bridge.ts)`,
	);
	assert.deepEqual(stale, [], `RPC_COMMAND_TYPES lists commands pi ${piVersion} no longer declares: ${stale.join(", ")}`);
});

test("every listed command is actually issued by the bridge", () => {
	const bridgeSource = fs.readFileSync(new URL("../src/rpc/bridge.ts", import.meta.url), "utf8");
	const notIssued = RPC_COMMAND_TYPES.filter((command) => !bridgeSource.includes(`"${command}"`));
	assert.deepEqual(notIssued, [], `RPC_COMMAND_TYPES entries never sent from bridge.ts: ${notIssued.join(", ")}`);
});

test("parses command names out of a pi type file", () => {
	const sample = [
		"export type RpcCommand = {",
		'    id?: string;',
		'    type: "prompt";',
		'    message: string;',
		"} | {",
		'    type: "get_tree";',
		"} | {",
		'    type: "clear_queue";',
		"};",
		'export type RpcCommandType = RpcCommand["type"];',
	].join("\n");
	assert.deepEqual(readPiRpcCommandTypes(sample), ["clear_queue", "get_tree", "prompt"]);
});
