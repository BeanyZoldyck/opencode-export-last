const MASK = "[REDACTED]"

const field = /\b(?:[\w-]{1,80}[_-])?(?:api[-_ ]?key|access[-_]?key(?:[-_]?id)?|private[-_]?key|(?:client[-_]?)?secret(?:[-_]?key)?|(?:access[-_]?|refresh[-_]?|auth[-_]?|id[-_]?)?token|password|passwd|passphrase|pwd)/
const header = /\b(?:authorization|set-cookie|cookie)/
const separator = /["'`]?[ \t]*[:=][ \t]*/
const quoted = /"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`[^`\r\n]*`/

// Headers can contain spaces and semicolons. Ordinary assignments often share a line.
function pattern(name: RegExp, unquoted: RegExp) {
  return new RegExp(`(${name.source}${separator.source})(${quoted.source}|${unquoted.source})`, "gi")
}

const headers = pattern(header, /[^\r\n"'`]+/)
const assignments = pattern(field, /[^\s"'`,;&<>]+/)

function maskValue(_: string, key: string, value: string) {
  const quote = /^["'`]/.test(value) ? value[0] : ""
  return key + quote + MASK + quote
}

export function redact(text: string): string {
  return text
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, MASK)
    .replace(/(:\/\/)[^/\s@]+@/g, `$1${MASK}@`)
    .replace(headers, maskValue)
    .replace(assignments, maskValue)
    .replace(/(\bbearer[ \t]+)[\w.~+/=-]+/gi, `$1${MASK}`)
    .replace(/\b(?:sk-|gh[pousr]_|github_pat_|glpat-|npm_|hf_|xox[baprs]-|[rs]k_(?:live|test)_)[\w-]{12,}/g, MASK)
    .replace(/\b(?:AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/g, MASK)
}
