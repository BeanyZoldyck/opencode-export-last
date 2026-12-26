# opencode-export-last

Save the last **N** replies from the OpenCode V2 terminal UI to a Markdown file. `/export` runs locally, without a model call or an extra message in your session.

For example, if **Session Title** has ten answered turns, `/export 2 true` writes **`Session_Title-8-10.md`** with the last two prompts and replies.

| Command | Result with the default settings |
| --- | --- |
| `/export` | Last five assistant answers |
| `/export 1` | Just the latest answer, ready to reuse as Markdown |
| `/export 2 true` | Last two answers with their user prompts |
| `/export 2 false` | Last two answers, even if prompts are enabled in config |
| `/export 3 --tools` | Last three answers with tool calls and text results |
| `/export 1 true --reasoning` | Latest prompt, recorded reasoning and answer |

The first Enter can accept a slash completion. If the prompt still shows `/export `, press Enter again to use the defaults.

## Install

Tested with OpenCode **2.5.1**. Clone the plugin into your global OpenCode config directory:

```sh
git clone https://github.com/BeanyZoldyck/opencode-export-last.git \
  "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/local-plugins/opencode-export-last"
```

Add `"./local-plugins/opencode-export-last"` to the existing `plugins` array in `~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`). OpenCode loads the TypeScript directly. No build or `npm install` is required.

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["./local-plugins/opencode-export-last"]
}
```

OpenCode watches `cli.json`. Run `/reload` if the change doesn't appear right away.

## Configure

To customize the defaults, use an object **instead of** the string entry. These are all the defaults:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": [
    {
      "package": "./local-plugins/opencode-export-last",
      "options": {
        "count": 5,
        "includeUser": false,
        "redactSecrets": true,
        "includeTools": false,
        "includeReasoning": false,
        "directory": "."
      }
    }
  ]
}
```

`/export [N] [true|false]` overrides `count` and `includeUser` for one file. You can also use `/export true` to include prompts with the configured count. Append any of these switches:

| Option | Enable | Disable |
| --- | --- | --- |
| `redactSecrets` | `--redact` | `--no-redact` |
| `includeTools` | `--tools` | `--no-tools` |
| `includeReasoning` | `--reasoning` | `--no-reasoning` |

For example, `/export 2 true --tools --no-reasoning` includes the prompts and tool logs for two answers. Redaction applies to both the filename and the Markdown. It recognizes common API tokens, passwords and secret assignments, authorization and cookie headers, URL credentials and PEM private keys. It is pattern-based and can miss custom formats.

## Files and ranges

- `directory` is a local path, absolute or relative to the TUI's working directory. The plugin creates it if needed and shows the saved path in a notification.
- Filenames use `Title_With_Underscores-start-end.md`. `end` is the number of completed text replies. `start` is the number skipped. Asking for more replies than exist starts at `0`.
- Only final answers count. Tool steps, progress updates, pending questions and undone turns don't move the range. Including prompts, tools or reasoning doesn't change the filename.
- Repeating an export with the same title and range replaces that file. Multiple answers are separated by a Markdown horizontal rule.

## Shortcuts

Open **Ctrl+P → Export recent replies to Markdown** to use your defaults. To assign a key, set `session.export.last` in `cli.json` under `keybinds`.

For the built-in full-session dialog, use **Ctrl+P → Export session transcript** or your existing `session.export` shortcut (default **Ctrl+X X**).

## Development

With Node.js 22 or later, run `npm ci`, `npm test` and `npm run typecheck`.

## License

[Apache-2.0](LICENSE)
