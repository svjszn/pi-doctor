import { accessSync, constants, existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { DoctorCheck, DoctorReport } from "./doctor.ts";

const MAX_JSON_BYTES = 256_000;
/** Never follow JSON file links: a settings/pointer link must not read credentials. */
export function checkJsonFile(file: string, optional = false) {
  try {
    const info = lstatSync(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_JSON_BYTES || basename(file).toLowerCase() === "auth.json") throw new Error("Unsupported diagnostic file");
    return true;
  } catch (error) {
    if (optional && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
export function readObject(file: string): Record<string, unknown> {
  checkJsonFile(file);
  const value: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid JSON object");
  return value as Record<string, unknown>;
}
function safeLocation(file: string, home: string) {
  const location = resolve(file), rel = relative(resolve(home), location);
  const value = !rel ? "~" : rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel) ? `~/${rel.split(sep).join("/")}` : location;
  return value.replace(/[\x00-\x1f\x7f-\x9f]/g, "");
}

export function finishDoctorReport(options: {
  agentDir: string; cwd: string; projectTrusted?: boolean; sessionChecks?: DoctorCheck[]; home?: string; signal?: AbortSignal;
}, root: string, runtimeDir: string, checks: DoctorCheck[]): DoctorReport {
  const add = (check: DoctorCheck) => { options.signal?.throwIfAborted(); checks.push(check); };
  try {
    if (!existsSync(options.agentDir)) add({ id: "profile", title: "Profile", status: "warn", message: "The profile directory has not been created yet. No directory was created by doctor." });
    else {
      if (!statSync(options.agentDir).isDirectory()) throw new Error("Not a directory");
      accessSync(options.agentDir, constants.R_OK | constants.W_OK);
      add({ id: "profile", title: "Profile", status: "ok", message: "The OS reports read/write access. No write was attempted." });
    }
  } catch { add({ id: "profile", title: "Profile", status: "error", message: "The profile path is not an accessible read/write directory.", action: "Check the selected profile directory and its filesystem permissions." }); }
  const settings = (file: string, id: string, title: string) => {
    try {
      if (existsSync(file) && lstatSync(file).isSymbolicLink()) {
        add({ id, title, status: "warn", message: "Settings are a file link; content validation was skipped.", action: "Inspect the linked settings locally." }); return;
      }
      if (!checkJsonFile(file, true)) { add({ id, title, status: "ok", message: "No settings file; defaults apply." }); return; }
      readObject(file); add({ id, title, status: "ok", message: "Valid JSON object. Setting values were not included in the report." });
    } catch { add({ id, title, status: "error", message: "Settings are invalid, unreadable, oversized or a file link.", action: "Inspect the settings file locally; no settings were changed." }); }
  };
  settings(join(options.agentDir, "settings.json"), "settings.global", "Profile settings");
  if (options.projectTrusted) settings(join(options.cwd, ".pi", "settings.json"), "settings.project", "Project settings");
  checks.push(...options.sessionChecks ?? []);
  const summary = { ok: 0, warnings: 0, errors: 0 };
  for (const check of checks) summary[check.status === "ok" ? "ok" : check.status === "warn" ? "warnings" : "errors"]++;
  const home = options.home ?? homedir();
  return { schemaVersion: 1, platform: process.platform, architecture: process.arch,
    locations: { package: safeLocation(root, home), profile: safeLocation(options.agentDir, home), runtime: safeLocation(runtimeDir, home) }, checks, summary };
}
