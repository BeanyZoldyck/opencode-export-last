import { Plugin } from "@opencode/plugin/tui"
import { randomUUID } from "node:crypto"
import { mkdir, rename, rm, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { makeExport, parseOptions } from "./export.ts"

async function save(directory: string, filename: string, markdown: string) {
  const path = resolve(directory, filename)
  const temp = resolve(directory, `.export-${randomUUID()}.tmp`)
  await mkdir(directory, { recursive: true })
  // Replace a previous export atomically without following a destination symlink.
  try {
    await writeFile(temp, markdown, { flag: "wx", mode: 0o600 })
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
  return path
}

export default Plugin.define({
  id: "export-last",
  setup(context) {
    async function exportLast(input: string) {
      try {
        const route = context.ui.router.current()
        if (route.type !== "session") throw new Error("Open a session to export replies.")
        const options = parseOptions(input, context.options)
        const directory = context.options.directory ?? "."
        if (typeof directory !== "string" || !directory.trim()) throw new Error("Invalid export directory in cli.json")

        // Use the same complete, ordered history as OpenCode's full-session export.
        const { info, messages } = await context.client.experimental.session.export({ sessionID: route.sessionID })
        const { filename, markdown } = makeExport(messages, info.title ?? "", options, info.revert?.messageID)
        const path = await save(directory, filename, markdown)
        context.ui.toast.show({ title: "Markdown saved", message: context.ui.format.path(path), variant: "success" })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not export this session."
        context.ui.toast.show({ title: "Export failed", message, variant: "error" })
      }
    }

    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: [
        {
          // Share the native ID so autocomplete has only one /export. Slash commands
          // pass a string (even ""); shortcuts and the palette pass undefined.
          id: "session.export",
          group: "Session",
          title: "Export session transcript",
          description: "Save recent replies as Markdown: /export [N] [true|false]",
          palette: true,
          bind: false,
          slash: { name: "export", arguments: true },
          run: input => input === undefined ? false : exportLast(input),
        },
        {
          id: "session.export.last",
          group: "Session",
          title: "Export recent replies to Markdown",
          palette: true,
          run: () => exportLast(""),
        },
      ],
    }))
  },
})
