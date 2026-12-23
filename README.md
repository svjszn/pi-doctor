# Pi Doctor

Run `/doctor` in a running Pi session for local diagnostics. The report checks Pi's installation, Node.js, the active profile, settings JSON, model selection, project trust and the number of registered extension commands and active tools. With Pi Permissions and Pi Modes, it also checks the session policy and plan state.

Use the arrow keys or Page Up and Page Down to scroll. Esc closes the panel. Outside the terminal UI the command prints a text report.

The checks do not change files, resolve credentials or contact providers. Settings values are omitted. Reports can include local paths. Inspect them before sharing. This extension adds a slash command only. The standalone `pi doctor` executable belongs to Pi Extended.

## Installation

With Pi installed, run the following command.

~~~sh
pi install git:github.com/svjszn/pi-doctor
~~~

Restart Pi or run `/reload`. To uninstall, run `pi remove git:github.com/svjszn/pi-doctor`.

## Development

Use Node.js 22.19.0 or later. Pi loads the TypeScript entry point directly. The tests exercise the compiled output.

~~~sh
npm ci
npm run check
npm test
~~~
