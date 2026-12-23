import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import test from "node:test";
import { stripVTControlCharacters } from "node:util";
import { standaloneCommand } from "./test/standalone-command.ts";

const entry = new URL("./dist/index.js", import.meta.url);

test("doctor checks stock Pi without exposing settings or assuming other packages", async t => {
  const f = await standaloneCommand(t, entry, "doctor");
  const path = join(f.agentDir, "settings.json");
  writeFileSync(path, '{"color":"private-setting-value"}');
  const before = readdirSync(f.agentDir);
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("doctor must stay offline"));
  await f.run();
  const output = f.notices.join("\n");
  assert.match(output, /Pi installation/);
  assert.match(output, /Valid JSON object/);
  assert.doesNotMatch(output, /private-setting-value|Agent installation|Bundled Pi|pi doctor --json|Permissions|Plan state/);
  writeFileSync(path, "{broken-setting");
  await f.run();
  assert.match(f.notices.at(-1)!, /ERROR.*Profile settings/);
  assert.doesNotMatch(f.notices.at(-1)!, /broken-setting/);
  assert.equal(readFileSync(path, "utf8"), "{broken-setting");
  assert.deepEqual(readdirSync(f.agentDir), before);
  assert.equal(fetch.mock.callCount(), 0);
});

test("doctor opens an interactive panel without the UI package", async t => {
  let opened = false;
  const f = await standaloneCommand(t, entry, "doctor", async create => {
    const panel = create({ terminal: { rows: 24 }, requestRender() {}, children: [] },
      { fg: (_role, s) => s, bold: s => s }, {}, () => { opened = true; });
    try {
      await panel.ready;
      assert.match(stripVTControlCharacters(panel.render(80).join("\n")), /Pi installation/);
      panel.handleInput("\x1b");
    } finally { panel.dispose(); }
  });
  await f.run();
  assert.ok(opened);
});
