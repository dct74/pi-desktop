import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
	PI_THEME_DESKTOP_META_VAR,
	buildPiThemeDocument,
	readPiThemeDesktopMeta,
} from "../src/theme/pi-theme-document.ts";

/**
 * Regression guard: pi rejects theme documents with unknown top-level keys
 * ("/piDesktop: schema is false"), which made every desktop-written theme fail
 * validation inside the CLI. Validate our output against pi's own schema.
 */

function resolvePiPackageRoot(): string | null {
	const envDir = process.env.PI_PACKAGE_DIR?.trim();
	const candidates: string[] = envDir ? [envDir] : [];
	const projectRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
	try {
		for (const binary of execFileSync("which", ["-a", "pi"], { encoding: "utf8" }).split("\n")) {
			const trimmed = binary.trim();
			if (!trimmed || trimmed.startsWith(projectRoot + path.sep)) continue;
			let resolved = trimmed;
			try {
				resolved = execFileSync("readlink", ["-f", trimmed], { encoding: "utf8" }).trim() || trimmed;
			} catch {
				// Keep the unresolved path.
			}
			let dir = path.dirname(resolved);
			for (let depth = 0; depth < 6; depth += 1) {
				if (fs.existsSync(path.join(dir, "package.json"))) {
					if (!dir.startsWith(projectRoot + path.sep)) candidates.push(dir);
					break;
				}
				dir = path.dirname(dir);
			}
		}
	} catch {
		// pi not installed; the schema check below is skipped.
	}
	candidates.push(
		"/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent",
		"/usr/local/lib/node_modules/@earendil-works/pi-coding-agent",
		"/usr/lib/node_modules/@earendil-works/pi-coding-agent",
	);
	return candidates.find((dir) =>
		fs.existsSync(path.join(dir, "dist/modes/interactive/theme/theme-schema.js")),
	) ?? null;
}

function buildSampleDocument() {
	return buildPiThemeDocument({
		name: "pi-desktop-sample-dark",
		variant: "dark",
		accent: "#3183d8",
		surface: "#191919",
		ink: "#d9d9d8",
		contrast: 60,
		codeThemeId: "github-dark",
		fonts: { ui: null, code: "JetBrains Mono" },
		opaqueWindows: true,
		source: "pi-desktop-theme-v1",
	});
}

test("desktop theme documents keep no keys pi would reject", () => {
	const doc = buildSampleDocument() as unknown as Record<string, unknown>;
	assert.equal(doc.piDesktop, undefined, "desktop metadata must not be a top-level key");
	assert.ok(typeof doc.vars === "object" && doc.vars !== null);
	const metaRaw = (doc.vars as Record<string, unknown>)[PI_THEME_DESKTOP_META_VAR];
	assert.equal(typeof metaRaw, "string");
	assert.deepEqual(JSON.parse(metaRaw as string), {
		source: "pi-desktop-theme-v1",
		variant: "dark",
		contrast: 60,
		codeThemeId: "github-dark",
		fonts: { ui: null, code: "JetBrains Mono" },
		opaqueWindows: true,
	});
});

test("desktop metadata round-trips through the reader", () => {
	const meta = readPiThemeDesktopMeta(buildSampleDocument());
	assert.equal(meta?.variant, "dark");
	assert.equal(meta?.contrast, 60);
	assert.equal(meta?.codeThemeId, "github-dark");
});

test("the reader still understands legacy documents", () => {
	const legacy = { piDesktop: { variant: "light", contrast: 30 } };
	assert.deepEqual(readPiThemeDesktopMeta(legacy), { variant: "light", contrast: 30 });
	assert.equal(readPiThemeDesktopMeta({}), null);
	assert.equal(readPiThemeDesktopMeta(null), null);
});

test("generated documents pass pi's own schema", async () => {
	const packageRoot = resolvePiPackageRoot();
	if (!packageRoot) return; // pi not installed here
	const schemaModule = await import(
		pathToFileURL(path.join(packageRoot, "dist/modes/interactive/theme/theme-schema.js")).href
	);
	const { validateThemeJson } = schemaModule as {
		validateThemeJson: (label: string, json: unknown) => unknown;
	};

	const variants = ["dark", "light"] as const;
	for (const variant of variants) {
		const minimal = buildPiThemeDocument({
			name: `pi-desktop-minimal-${variant}`,
			variant,
			accent: "#3183d8",
			surface: variant === "light" ? "#ffffff" : "#191919",
			ink: variant === "light" ? "#1f2328" : "#d9d9d8",
		});
		assert.doesNotThrow(
			() => validateThemeJson(`minimal-${variant}`, minimal),
			`pi rejected a ${variant} document with default options`,
		);

		const full = buildPiThemeDocument({
			name: `pi-desktop-full-${variant}`,
			variant,
			accent: "#3183d8",
			surface: variant === "light" ? "#ffffff" : "#191919",
			ink: variant === "light" ? "#1f2328" : "#d9d9d8",
			skill: "#8250df",
			diffAdded: "#1a7f37",
			diffRemoved: "#cf222e",
			contrast: 60,
			codeThemeId: "github-dark",
			fonts: { ui: null, code: "JetBrains Mono" },
			opaqueWindows: true,
			source: "pi-desktop-theme-v1",
		});
		assert.doesNotThrow(
			() => validateThemeJson(`full-${variant}`, full),
			`pi rejected a ${variant} document with desktop metadata`,
		);
	}
});
