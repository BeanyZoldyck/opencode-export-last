import type { SessionMessageAssistant, SessionMessageAssistantTool, SessionMessageInfo } from "@opencode/client"
import { redact } from "./redact.ts"

const defaults = {
  count: 5,
  includeUser: false,
  includeTools: false,
  includeReasoning: false,
  redactSecrets: true,
}
type Options = typeof defaults

const flags = {
  "--tools": { includeTools: true },
  "--no-tools": { includeTools: false },
  "--reasoning": { includeReasoning: true },
  "--no-reasoning": { includeReasoning: false },
  "--redact": { redactSecrets: true },
  "--no-redact": { redactSecrets: false },
}
const usage = "Usage: /export [positive count] [true|false] [--[no-]tools] [--[no-]reasoning] [--[no-]redact]"

export function parseOptions(input: string, config: Readonly<Record<string, unknown>> = {}): Options {
  const options = { ...defaults }
  for (const key of ["includeUser", "includeTools", "includeReasoning", "redactSecrets"] as const) {
    const value = config[key]
    if (value === undefined) continue
    if (typeof value !== "boolean") throw new Error(`${key} must be true or false in cli.json`)
    options[key] = value
  }
  const args = input.trim().split(/\s+/).filter(Boolean)
  const count = args[0] && /^\d+$/.test(args[0]) ? Number(args.shift()) : config.count ?? defaults.count
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1) throw new Error(usage)
  options.count = count
  if (/^(true|false)$/i.test(args[0])) options.includeUser = args.shift()!.toLowerCase() === "true"
  for (const flag of args) {
    if (!Object.hasOwn(flags, flag)) throw new Error(usage)
    Object.assign(options, flags[flag as keyof typeof flags])
  }
  return options
}

type Turn = {
  prompts: string[]
  steps: SessionMessageAssistant[]
  answer: string
}

// One reply can span many provider requests. Only final text advances the range.
function turns(messages: SessionMessageInfo[], revertID?: string): Turn[] {
  const replies: Turn[] = []
  let prompts: string[] = []
  let steps: SessionMessageAssistant[] = []
  for (const message of messages) {
    if (message.id === revertID) break
    if (message.type === "idle") {
      prompts = []
      steps = []
      continue
    }
    if (message.type === "user" && message.text.trim()) prompts.push(message.text)
    if (message.type !== "assistant" || message.time.completed === undefined) continue
    if (message.error || message.finish === "error") continue
    steps.push(message)
    if (message.finish === "tool-calls" || (!message.finish && message.content.some(part => part.type === "tool"))) continue
    const answer = message.content
      .filter(part => part.type === "text")
      .map(part => part.text)
      .join("\n\n")
      .trimEnd()
    if (!answer) continue
    replies.push({ prompts, steps, answer })
    prompts = []
    steps = []
  }
  return replies
}

function toolBlock(tool: SessionMessageAssistantTool): string {
  const { state } = tool
  const lines = [JSON.stringify(state.input, null, 2)]
  if (state.status === "error") lines.push(state.error.message)
  if (state.status === "completed" || state.status === "error") {
    for (const item of state.content ?? []) {
      if (item.type === "text") lines.push(item.text)
    }
  }
  // Indent the tool log so code fences in its output can't end the block.
  return `### Tool: ${tool.name}\n\n${lines.join("\n\n").replace(/^/gm, "    ")}`
}

function render(turn: Turn, options: Options): string {
  const blocks: string[] = []
  if (options.includeUser) {
    for (const prompt of turn.prompts) blocks.push(`## User\n\n${prompt}`)
  }
  if (blocks.length) blocks.push("## Assistant")
  const beforeSteps = blocks.length
  for (const step of turn.steps) {
    for (const part of step.content) {
      if (options.includeReasoning && part.type === "reasoning" && part.text.trim()) {
        blocks.push(`### Reasoning\n\n${part.text}`)
      }
      if (options.includeTools && part.type === "tool") blocks.push(toolBlock(part))
    }
  }
  if (blocks.length > beforeSteps) blocks.push("### Answer")
  blocks.push(turn.answer)
  return blocks.join("\n\n")
}

function fileTitle(title: string): string {
  const safe = title.trim().replace(/[\s\p{Cc}<>:"/\\|?*]+/gu, "_").replace(/^[._]+|[._]+$/g, "")
  // Leave space for the range and extension without splitting UTF-8 characters.
  let name = ""
  for (const char of safe) {
    if (Buffer.byteLength(name + char) > 210) break
    name += char
  }
  return name || "Session"
}

export function makeExport(messages: SessionMessageInfo[], title: string, options: Options, revertID?: string) {
  const replies = turns(messages, revertID)
  if (!replies.length) throw new Error("No completed replies to export.")
  const selected = replies.slice(-options.count)
  const start = replies.length - selected.length
  const markdown = selected.map(turn => render(turn, options)).join("\n\n---\n\n") + "\n"
  const name = fileTitle(options.redactSecrets ? redact(title) : title)
  return {
    filename: `${name}-${start}-${replies.length}.md`,
    markdown: options.redactSecrets ? redact(markdown) : markdown,
  }
}
