import { getAgentDir, getPackageDir, VERSION } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DoctorCheck, DoctorReport } from "./lib/doctor.ts";
import { reportCommand } from "./ui/report-command.ts";

export default function piDoctor(pi: ExtensionAPI) {
  const register = reportCommand(pi);
  register<DoctorReport>("doctor", "Check Pi, settings and the current session locally", async () => {
    const [{ finishDoctorReport, readObject }, { sessionDoctorChecks }, { renderDoctor }] = await Promise.all([
      import("./lib/doctor-files.ts"), import("./lib/doctor.ts"), import("./ui/doctor-view.ts"),
    ]);
    return {
      title: "Doctor",
      renderBody: (report, width, theme, measure) => renderDoctor(report, width, theme, measure, true),
      load(ctx, signal) {
        signal?.throwIfAborted();
        const agentDir = getAgentDir(), runtime = getPackageDir();
        const checks: DoctorCheck[] = [];
        try {
          const manifest = readObject(join(runtime, "package.json"));
          const current = manifest.name === "@earendil-works/pi-coding-agent" && manifest.version === VERSION;
          checks.push({ id: "pi", title: "Pi installation", status: current ? "ok" : "warn",
            message: current ? `Running Pi ${VERSION}.` : "The installed Pi package differs from the running session. Restart Pi and check again." });
        } catch {
          checks.push({ id: "pi", title: "Pi installation", status: "warn", message: "Could not verify the installed Pi manifest." });
        }
        const [major, minor] = process.versions.node.split(".").map(Number);
        const supported = major > 22 || major === 22 && minor >= 19;
        checks.push({ id: "node", title: "Node.js", status: supported ? "ok" : "warn",
          message: `Running ${process.version} on ${process.platform} / ${process.arch}.`,
          ...(!supported && { action: "Use Node.js 22.19.0 or newer for these packages." }) });
        const commands = new Set(pi.getCommands().filter(command => command.source === "extension").map(command => command.name));
        checks.push({ id: "resources", title: "Session resources", status: "ok",
          message: `${commands.size} extension command${commands.size === 1 ? "" : "s"}, ${pi.getActiveTools().length} active tools.` });
        const sessionChecks = sessionDoctorChecks(ctx, agentDir, { permissions: commands.has("permissions"), plan: commands.has("plan") });
        return finishDoctorReport({ agentDir, cwd: ctx.cwd, projectTrusted: ctx.isProjectTrusted(), sessionChecks, signal },
          fileURLToPath(new URL("../", import.meta.url)), runtime, checks);
      },
    };
  });
}
