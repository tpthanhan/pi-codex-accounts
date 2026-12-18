import { getAgentDir, ModelRuntime, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { AuthInteraction, Provider } from "@earendil-works/pi-ai";
import { join } from "node:path";

const DEFAULT = "openai-codex";
const PREFIX = "pi-codex-account-";
const STATUS = "pi-codex-accounts";

export function accountProviderId(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(normalized)) throw new Error("Invalid email label");
  return PREFIX + Buffer.from(normalized).toString("base64url");
}

function label(id: string) {
  return id === DEFAULT ? "default" : Buffer.from(id.slice(PREFIX.length), "base64url").toString();
}

function isCodex(id: string) {
  return id === DEFAULT || id.startsWith(PREFIX);
}

export function registerAccount(runtime: ModelRuntime, id: string): Provider {
  const codex = runtime.getProvider(DEFAULT);
  if (!codex?.auth.oauth) throw new Error("Codex OAuth unavailable");
  const alias: Provider = {
    ...codex, id, name: `Codex: ${label(id)}`,
    getModels: () => codex.getModels().map(model => ({ ...model, provider: id })),
    getAllModels: undefined,
  };
  runtime.registerNativeProvider(alias);
  // Resolve before transport selection so Pi derives both account ID and WebSocket identity from the selected JWT.
  return {
    ...alias,
    auth: { apiKey: {
      name: alias.name ?? id,
      check: ({ signal }) => runtime.checkAuth(id, { signal }),
      resolve: async ({ signal }) => {
        const result = await runtime.getAuth(id, { signal });
        if (!result?.auth.apiKey) throw new Error("Codex account unavailable");
        return result;
      },
    } },
  };
}

function loginUI(ctx: ExtensionCommandContext): AuthInteraction {
  return {
    async prompt(prompt) {
      const options = { signal: prompt.signal };
      if (prompt.type === "select") {
        const choice = await ctx.ui.select(prompt.message, prompt.options.map(item => item.label), options);
        const selected = prompt.options.find(item => item.label === choice);
        if (selected) return selected.id;
      } else {
        const value = await ctx.ui.input(prompt.message, prompt.placeholder, options);
        if (value) return value;
      }
      throw new Error("Cancelled");
    },
    notify(event) {
      if (event.type === "auth_url") ctx.ui.notify(`Open in a browser signed into the intended account:\n${event.url}`);
      else if (event.type === "device_code") ctx.ui.notify(`${event.verificationUri}\nCode: ${event.userCode}`);
      else ctx.ui.notify(event.message);
    },
  };
}

export async function accountMenu(ids: string[], active: string | undefined, select: ExtensionCommandContext["ui"]["select"]) {
  const choices = ids.map(id => ({
    title: id === active ? `● ${label(id)} (current)` : `○ ${label(id)}`,
    command: id === active ? undefined : `switch ${label(id)}`,
  }));
  choices.push({ title: "+ Add account", command: "add" }, { title: "List accounts", command: "list" });
  const selected = await select("Codex accounts · Enter to switch · Esc to cancel", choices.map(item => item.title));
  return choices.find(item => item.title === selected)?.command;
}

export default async function accounts(pi: ExtensionAPI) {
  const runtime = await ModelRuntime.create({
    authPath: join(getAgentDir(), "codex-accounts-auth.json"), modelsPath: null, refreshOnCreate: false,
  });
  const ids = [DEFAULT];
  for (const { providerId, type } of await runtime.listCredentials()) {
    if (type !== "oauth" || !providerId.startsWith(PREFIX)) continue;
    pi.registerProvider(registerAccount(runtime, providerId));
    ids.push(providerId);
  }
  function status(ctx: Pick<ExtensionCommandContext, "ui">, id?: string) {
    ctx.ui.setStatus(STATUS, id && ids.includes(id) ? `Codex: ${label(id)}` : undefined);
  }
  pi.on("session_start", (_, ctx) => status(ctx, ctx.model?.provider));
  pi.on("model_select", (event, ctx) => status(ctx, event.model.provider));
  pi.on("session_shutdown", () => runtime.settleCredentialWrites());
  pi.registerCommand("account", {
    description: "Codex accounts: list | add [email] | switch [default|email] | usage",
    async handler(args, ctx) {
      const command = args.trim() || (ctx.hasUI
        ? await accountMenu(ids, ctx.model?.provider, (title, options) => ctx.ui.select(title, options))
        : "list");
      if (!command) return;
      const [action, ...rest] = command.split(/\s+/);
      const input = rest.join(" ").toLowerCase();
      if (action === "list") {
        ctx.ui.notify(ids.map(id => `${ctx.model?.provider === id ? "●" : "○"} ${label(id)}`).join("\n"));
        return;
      }
      if (action === "usage") {
        ctx.ui.notify("Pi 1.10 does not expose Codex 5h/weekly quota. No usage request was made.", "warning");
        return;
      }
      if (action === "add" && ctx.hasUI) {
        const email = input || await ctx.ui.input("Email label for the new Codex login");
        if (!email) return;
        let id: string;
        try { id = accountProviderId(email); }
        catch { return ctx.ui.notify("Invalid email label", "error"); }
        if (ids.includes(id)) return ctx.ui.notify("Account already saved", "warning");
        const provider = registerAccount(runtime, id);
        try {
          await runtime.login(id, "oauth", loginUI(ctx));
          pi.registerProvider(provider);
          ids.push(id);
          ctx.ui.notify(`Added ${label(id)}. Use /account to switch.`);
        } catch {
          ctx.ui.notify("Sign-in cancelled or failed. Check /account after /reload before retrying.", "error");
        }
        return;
      }
      if (action !== "switch") return ctx.ui.notify("Use /account list, add (interactive), switch, or usage.");
      const chosen = input || await ctx.ui.select("Switch Codex account", ids.map(label));
      if (!chosen) return;
      const id = ids.find(candidate => label(candidate) === chosen);
      if (!id) return ctx.ui.notify("Unknown account. Use /account list.", "error");
      await ctx.waitForIdle();
      const current = ctx.model;
      if (!current || !isCodex(current.provider)) return ctx.ui.notify("Select a Codex model first.", "warning");
      await ctx.modelRegistry.refresh({ allowNetwork: false });
      const target = ctx.modelRegistry.find(id, current.id);
      if (!target || !await pi.setModel(target)) return ctx.ui.notify("Account or model unavailable.", "error");
      status(ctx, id);
      ctx.ui.notify(`Codex: ${chosen} · ${current.id}`);
    },
  });
}
