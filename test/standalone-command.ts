import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import type { PanelFactory } from "./helpers.ts";

export function offlineProject(t: TestContext) {
  const base = fileURLToPath(new URL("../.local/package-tests", import.meta.url));
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, "case-")), cwd = join(root, "project"), agentDir = join(root, "profile");
  mkdirSync(join(cwd, ".git"), { recursive: true });
  mkdirSync(agentDir);
  const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR };
  Object.assign(process.env, { HOME: root, USERPROFILE: root, PI_CODING_AGENT_DIR: agentDir });
  t.after(() => {
    for (const [name, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    assert.ok(resolve(root).startsWith(base + sep));
    rmSync(root, { force: true, recursive: true });
  });
  return { cwd, agentDir };
}

export async function standaloneCommand(t: TestContext, entry: URL, name: string, custom?: (create: PanelFactory) => Promise<unknown>) {
  const { cwd, agentDir } = offlineProject(t);
  const settingsManager = SettingsManager.inMemory();
  const modelRuntime = await ModelRuntime.create({ modelsPath: null, refreshOnCreate: false,
    credentials: { async read() {}, async list() { return []; }, async modify() {}, async delete() {} } });
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, additionalExtensionPaths: [fileURLToPath(entry)],
    noExtensions: true, noSkills: true, noContextFiles: true, noPromptTemplates: true, noThemes: true });
  await loader.reload();
  const { extensions, errors } = loader.getExtensions();
  assert.deepEqual(errors, []);
  assert.deepEqual(extensions.flatMap(ext => [...ext.commands.keys()]), [name]);
  assert.ok(extensions.every(ext => !ext.tools.size && !ext.shortcuts.size));
  const { session } = await createAgentSession({ cwd, agentDir, settingsManager, modelRuntime,
    resourceLoader: loader, sessionManager: SessionManager.inMemory(cwd) });
  const notices: string[] = [], failures: string[] = [];
  let reloads = 0;
  t.after(() => { session.dispose(); assert.deepEqual(failures, []); });
  await session.bindExtensions({ mode: custom ? "tui" : "rpc", onError: error => { failures.push(error.error); },
    uiContext: { custom, notify(text: string) { notices.push(text); } } as unknown as ExtensionUIContext });
  t.mock.method(session, "sendUserMessage", async () => assert.fail("This command must not submit a request"));
  return { cwd, agentDir, notices, run: async (args = "") => {
    const ctx = session.extensionRunner.createCommandContext();
    ctx.reload = async () => { reloads++; };
    const command = extensions[0].commands.get(name);
    assert.ok(command);
    await command.handler(args, ctx);
    return reloads;
  } };
}
