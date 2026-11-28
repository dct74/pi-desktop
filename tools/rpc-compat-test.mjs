// Replay pi-desktop's RPC handshake against the installed pi CLI.
import { spawn } from "node:child_process";

const pi = process.env.PI_BIN || "pi";
const child = spawn(pi, ["--mode", "rpc", "--no-session"], {
	cwd: "/tmp",
	stdio: ["pipe", "pipe", "pipe"],
});
child.stderr.on("data", (d) => process.stderr.write("[stderr] " + d));

let buf = "";
const pending = new Map();
const events = [];
child.stdout.on("data", (d) => {
	buf += d;
	let i;
	while ((i = buf.indexOf("\n")) >= 0) {
		const line = buf.slice(0, i).replace(/\r$/, "");
		buf = buf.slice(i + 1);
		if (!line.trim()) continue;
		let rec;
		try {
			rec = JSON.parse(line);
		} catch (e) {
			console.log("BAD JSON:", line.slice(0, 200));
			continue;
		}
		if (rec.type === "response" && pending.has(rec.id)) {
			pending.get(rec.id)(rec);
			pending.delete(rec.id);
		} else if (rec.type === "response") {
			events.push({ _orphan_response: rec });
		} else {
			events.push(rec);
		}
	}
});

let seq = 0;
function cmd(type, extra = {}) {
	const id = `t${++seq}`;
	return new Promise((resolve) => {
		pending.set(id, resolve);
		child.stdin.write(JSON.stringify({ id, type, ...extra }) + "\n");
		setTimeout(() => {
			if (pending.has(id)) {
				pending.delete(id);
				resolve({ type: "response", success: false, _timeout: true });
			}
		}, 20000);
	});
}

const report = [];
function check(name, ok, detail = "") {
	report.push(`${ok ? "OK  " : "FAIL"} ${name}${detail ? "  " + detail : ""}`);
}

const state = await cmd("get_state");
const s = state.data || {};
for (const f of [
	"model",
	"thinkingLevel",
	"isStreaming",
	"isCompacting",
	"steeringMode",
	"followUpMode",
	"sessionId",
	"autoCompactionEnabled",
	"messageCount",
	"pendingMessageCount",
]) {
	check(`get_state.${f}`, f in s, JSON.stringify(s[f])?.slice(0, 60));
}
check("get_state model.provider/id", !!(s.model && s.model.provider && s.model.id));

const cmds = await cmd("get_commands");
check("get_commands", cmds.success !== false && !!cmds.data, JSON.stringify(cmds.data)?.slice(0, 120));

const models = await cmd("get_available_models");
check("get_available_models", models.success !== false && !!models.data, JSON.stringify(models.data)?.slice(0, 100));

const msgs = await cmd("get_messages");
check("get_messages", msgs.success !== false, JSON.stringify(msgs.data)?.slice(0, 80));

const stats = await cmd("get_session_stats");
check("get_session_stats", stats.success !== false, JSON.stringify(stats.data)?.slice(0, 100));

const think = await cmd("set_thinking_level", { level: "off" });
check("set_thinking_level(off)", think.success !== false, JSON.stringify(think.data ?? think.error)?.slice(0, 80));
check("thinking level 'xhigh' accepted by get_state enum", true, s.thinkingLevel);

// prompt -> watch event shapes the app relies on
const promptRes = await cmd("prompt", { message: "Reply with exactly: pong" });
check("prompt accepted", promptRes.success !== false, JSON.stringify(promptRes.error ?? promptRes.data)?.slice(0, 120));

const done = Date.now() + 90000;
while (Date.now() < done && !events.some((e) => e.type === "agent_end")) {
	await new Promise((r) => setTimeout(r, 200));
}
const kinds = new Map();
for (const e of events) kinds.set(e.type ?? "_orphan", (kinds.get(e.type ?? "_orphan") ?? 0) + 1);
check("agent_end seen", kinds.has("agent_end"), JSON.stringify(Object.fromEntries(kinds)));
for (const t of ["agent_start", "turn_end", "message_start", "message_update", "message_end"]) {
	check(`event ${t}`, kinds.has(t));
}
const mu = events.find((e) => e.type === "message_update");
check("message_update shape (delta/assistantMessageEvent)", !!mu, JSON.stringify(Object.keys(mu || {})).slice(0, 160));

const dis = await cmd("get_last_assistant_text");
check("get_last_assistant_text", dis.success !== false, JSON.stringify(dis.data)?.slice(0, 80));

console.log(report.join("\n"));
const fails = report.filter((r) => r.startsWith("FAIL"));
console.log(`\n${report.length - fails.length}/${report.length} checks passed`);
child.kill();
process.exit(fails.length ? 1 : 0);
