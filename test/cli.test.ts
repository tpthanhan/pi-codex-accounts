import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { accountProviderId } from "../extensions/index.ts";

test("Pi discovers account models in an isolated offline profile", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-accounts-"));
  try {
    const id = accountProviderId("second@example.test");
    const credential = { type: "oauth", access: "fake", refresh: "fake", expires: Date.now() + 3600000 };
    writeFileSync(join(dir, "auth.json"), JSON.stringify({ "openai-codex": credential }));
    writeFileSync(join(dir, "codex-accounts-auth.json"), JSON.stringify({ [id]: credential }));
    const result = execFileSync(process.execPath, [
      resolve("node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
      "--agent-dir", dir, "--offline", "--no-extensions", "--no-mcp", "-e", resolve("extensions/index.ts"), "--list-models",
    ], { cwd: dir, encoding: "utf8", timeout: 30000 });
    assert.ok(result.includes(id), result);
    assert.ok(result.includes("openai-codex"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
