import assert from "node:assert/strict"
import test from "node:test"
import type { SessionMessageAssistant, SessionMessageInfo } from "@opencode/client"
import { makeExport, parseOptions } from "../src/export.ts"
import { redact } from "../src/redact.ts"

function prompt(text: string): SessionMessageInfo {
  return { id: `user-${text}`, type: "user", time: { created: 1 }, text }
}

function reply(text: string, overrides: Partial<SessionMessageAssistant> = {}): SessionMessageAssistant {
  return {
    id: `reply-${text}`,
    type: "assistant",
    time: { created: 2, completed: 3 },
    agent: "build",
    model: { providerID: "example", id: "chat" },
    finish: "stop",
    content: [{ type: "text", text }],
    ...overrides,
  }
}

const history = Array.from({ length: 10 }, (_, i) => [prompt(`Q${i + 1}`), reply(`A${i + 1}`)]).flat()

test("the default export contains just the last five answers", () => {
  const result = makeExport(history, "Session Title", parseOptions(""))
  assert.equal(result.filename, "Session_Title-5-10.md")
  assert.equal(result.markdown, "A6\n\n---\n\nA7\n\n---\n\nA8\n\n---\n\nA9\n\n---\n\nA10\n")
})

test("including prompts does not change the range, even with a pending question", () => {
  const messages = [...history, prompt("Q11"), reply("streaming", { time: { created: 4 } })]
  const result = makeExport(messages, "Session Title", parseOptions("2 true"))
  assert.equal(result.filename, "Session_Title-8-10.md")
  assert.equal(result.markdown, "## User\n\nQ9\n\n## Assistant\n\nA9\n\n---\n\n## User\n\nQ10\n\n## Assistant\n\nA10\n")
  const answers = makeExport(messages, "Session Title", parseOptions("2 false", { includeUser: true }))
  assert.equal(answers.filename, result.filename)
  assert.equal(answers.markdown, "A9\n\n---\n\nA10\n")
})

test("config defaults can be overridden for one export; bad arguments don't silently export", () => {
  const config = { count: 1, includeUser: true, includeTools: true, includeReasoning: true, redactSecrets: false }
  assert.deepEqual(parseOptions("", config), config)
  assert.deepEqual(parseOptions("5 false --no-tools --no-reasoning --redact", config), parseOptions(""))
  for (const input of ["-2", "0", "2.5", "2 extra", "2 true false", "2 --typo", "9007199254740992"]) {
    assert.throws(() => parseOptions(input), /Usage/)
  }
  assert.throws(() => parseOptions("", { redactSecrets: "false" }), /redactSecrets/)
})

test("tool and reasoning blocks stay with the final reply and are opt-in independently", () => {
  const messages = [
    prompt("Plan"),
    reply("progress", {
      finish: "tool-calls",
      content: [
        { type: "reasoning", text: "Example trace" },
        { type: "text", text: "Progress update" },
        {
          type: "tool", name: "example", id: "tool-1", time: { created: 3 },
          state: {
            status: "completed", input: { token: "private-input" },
            content: [{ type: "text", text: "Result: API_KEY=private-result" }],
          },
        },
      ],
    }),
    prompt("Follow-up"),
    reply("**Done**"),
  ]
  const run = (input: string) => makeExport(messages, "Task", parseOptions(input))
  assert.deepEqual(run("9"), { filename: "Task-0-1.md", markdown: "**Done**\n" })
  const tools = run("1 true --tools").markdown
  assert.match(tools, /Plan[\s\S]*Follow-up[\s\S]*Tool: example[\s\S]*Result: API_KEY=\[REDACTED\]/)
  assert.doesNotMatch(tools, /Example trace|Progress update|private-/)
  const reasoning = run("1 --reasoning").markdown
  assert.match(reasoning, /Example trace/)
  assert.doesNotMatch(reasoning, /Tool:|Result:|Progress update/)
  assert.match(run("1 --tools --no-redact").markdown, /private-input/)
})

test("interrupted or reverted turns don't leak into later exports", () => {
  const messages: SessionMessageInfo[] = [
    prompt("Cancelled"), reply("Partial", { finish: "error" }),
    { id: "idle", type: "idle", outcome: "interrupted", time: { created: 3 } },
    prompt("New"), reply("OK"), prompt("Reverted"), reply("Ignore"),
  ]
  const result = makeExport(messages, "", parseOptions("10 true"), "user-Reverted")
  assert.equal(result.filename, "Session-0-1.md")
  assert.equal(result.markdown, "## User\n\nNew\n\n## Assistant\n\nOK\n")
  assert.throws(() => makeExport([prompt("Pending")], "", parseOptions("")), /No completed/)
})

test("the title stays a single safe filename, including on very long Unicode titles", () => {
  const title = "../Escape\\ Test: API_KEY=private-title " + "🌿".repeat(90)
  const result = makeExport([prompt("token=private-input"), reply("password=private-text")], title, parseOptions("2 true"))
  assert.ok(Buffer.byteLength(result.filename) <= 255)
  assert.match(result.filename, /^Escape_Test_API_KEY=\[REDACTED\]_🌿+-0-1\.md$/u)
  assert.doesNotMatch(result.markdown, /private-/)
})

test("mask credentials in headers, URLs, code, PEM and recognizable standalone tokens", () => {
  const sample = [
    "Authorization: Bearer private-bearer",
    "Set-Cookie: foo=private-cookie; session=private-value",
    "postgres://alice:private-db@host/db?access_token=private-query&ok=1",
    'const config = { "clientSecret": "a \\"private\\" value", "enabled": true }',
    "AWS_SECRET_ACCESS_KEY='private key' GITHUB_TOKEN=private-value",
    "-----BEGIN RSA PRIVATE KEY-----\nprivate-pem\n-----END RSA PRIVATE KEY-----",
    "sk-" + "private".repeat(5),
    "ghp_" + "private".repeat(5),
    "A basic example with `const count = 10`.",
  ].join("\n")
  const result = redact(sample)
  assert.doesNotMatch(result, /private/i)
  assert.match(result, /Authorization: \[REDACTED\]\n/)
  assert.ok(result.includes('\"clientSecret\": \"[REDACTED]\", \"enabled\": true'))
  assert.ok(result.includes("@host/db?access_token=[REDACTED]&ok=1"))
  assert.ok(result.endsWith("A basic example with `const count = 10`."))
})
