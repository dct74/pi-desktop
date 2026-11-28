/**
 * RPC command names this app can send.
 *
 * Keep in sync with bridge.ts: every entry must be issued somewhere in the
 * bridge, and `tests/rpc-coverage.test.ts` fails when an installed pi release
 * declares a command that is missing here.
 */
export const RPC_COMMAND_TYPES = [
	"abort",
	"abort_bash",
	"abort_retry",
	"bash",
	"clear_queue",
	"clone",
	"compact",
	"cycle_model",
	"cycle_thinking_level",
	"export_html",
	"follow_up",
	"fork",
	"get_available_models",
	"get_available_thinking_levels",
	"get_commands",
	"get_entries",
	"get_fork_messages",
	"get_last_assistant_text",
	"get_messages",
	"get_session_stats",
	"get_state",
	"get_tree",
	"new_session",
	"prompt",
	"set_auto_compaction",
	"set_auto_retry",
	"set_follow_up_mode",
	"set_model",
	"set_session_name",
	"set_steering_mode",
	"set_thinking_level",
	"steer",
	"switch_session",
] as const;

export type RpcCommandType = (typeof RPC_COMMAND_TYPES)[number];
