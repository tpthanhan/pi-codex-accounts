import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryCredentialStore } from "@earendil-works/pi-ai";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { accountMenu, accountProviderId, registerAccount } from "../extensions/index.ts";

const primary = "openai-codex";
const secondary = accountProviderId("user@example.test");

test("labels normalize and reject invalid input", () => {
  assert.equal(accountProviderId(" User@example.test "), secondary);
  assert.throws(() => accountProviderId("bad"));
});

test("native runtime resolves the selected credential and never falls back to default", async () => {
  const create = (credentials: InMemoryCredentialStore) => ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false });
  const fake = (access: string) => ({ type: "oauth" as const, access, refresh: "fake", expires: Date.now() + 3600000 });
  const store = new InMemoryCredentialStore();
  const main = new InMemoryCredentialStore();
  await store.modify(secondary, async () => fake("second"));
  await main.modify(primary, async () => fake("first"));
  const host = await create(main);
  const vault = await create(store);
  host.registerNativeProvider(registerAccount(vault, secondary));
  const model = host.getModels(primary)[0];
  const target = host.getModel(secondary, model.id);
  assert.ok(target);
  assert.equal(target.provider, secondary);
  assert.ok((await host.getAvailable(secondary)).some(entry => entry.id === model.id));
  assert.equal((await host.getAuth(target))?.auth.apiKey, "second");
  assert.equal((await host.getAuth(model))?.auth.apiKey, "first");
  await store.delete(secondary);
  await assert.rejects(host.getAuth(target));
});

test("account menu switches directly, marks the active login and handles cancellation", async () => {
  const choose = (index: number) => accountMenu([primary, secondary], primary, async (_, options) => {
    assert.match(options[0], /default \(current\)/);
    return options[index];
  });
  assert.equal(await choose(0), undefined);
  assert.equal(await choose(1), "switch user@example.test");
  assert.equal(await choose(2), "add");
  assert.equal(await choose(3), "list");
  assert.equal(await choose(-1), undefined);
  assert.equal(await accountMenu([primary, secondary], secondary, async (_, options) => options[0]), "switch default");
});
