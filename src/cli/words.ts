// Import-free on purpose: the server entry reads this file before deciding whether to load the CLI.

export const CLI_WORDS = new Set(['cli', 'auth', 'agents', 'install', 'uninstall', 'doctor', 'help', '--help', '-h', 'version', '--version']);

/** The CLI's prompt library needs it; the server runs on older Node 20. */
export const CLI_MIN_NODE = [20, 12] as const;
