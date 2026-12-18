# pi-codex-accounts

Switch Codex logins in Pi 1.10.0 without restarting the conversation. Independent of Orca. From this directory run `npm ci`, then `pi -e ./extensions/index.ts` to try it, or `pi install .` and `/reload` to install it persistently.

- Select a model under `openai-codex` with `/model`. Use Pi's `/login` first if necessary.
- `/account` opens a menu. Use ↑/↓ and Enter to switch directly, add a login, or list accounts. Esc cancels.
- `/account list` shows `default` (Pi's original login) and saved email labels. The filled circle marks the selected provider.
- `/account add user@example.com` starts official Codex OAuth. Choose browser or device code and sign in to the intended account. The email is a **label**, not verified identity. Prefer a private browser window to avoid signing back into your first account. Never paste credentials into chat.
- `/account switch` opens the picker. `/account switch user@example.com` selects directly; `/account switch default` switches back. Pi waits for idle and selects the same model ID under the target provider. `/model` can also select account-specific models. Session history stays intact: **future prompts may send earlier conversation content to the selected account/workspace**. Start a fresh session when changing trust boundaries.
- `/account usage` reports that 5h/weekly quota is unavailable, not actual usage.

## Storage and scope

Extra logins use Pi's ModelRuntime with a separate `<agent-dir>/codex-accounts-auth.json` (normally `~/.pi/agent/codex-accounts-auth.json`). Treat this plaintext file like a password; never commit it. Pi handles locking and OAuth refresh. Labels are base64url encoded in provider IDs and can appear in session logs. No tokens are imported from Orca or copied from Pi's default login.

The extension registers native provider aliases backed by the bundled Codex model catalog. The aliases do not inherit custom `openai-codex` overrides or proxies. Model availability depends on the account. The selected provider follows Pi's normal session restore behavior. Switching does not change other sessions or the global default. Status uses Pi's extension status area; custom footers may hide it. Reload other running Pi instances after adding accounts.

To remove all extra logins locally, close Pi instances and remove only `codex-accounts-auth.json` in the relevant agent directory. This does not revoke tokens server-side. Reopen with the original provider. Do not delete Pi's `auth.json`.

## Development

Run `npm run typecheck` and `npm test`. Tests use fake credentials and do not contact OpenAI.
