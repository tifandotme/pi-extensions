import assert from "node:assert/strict"
import { test } from "node:test"
import extension from "./index.ts"

type AutocompleteItem = { value: string; label: string }
type AutocompleteSuggestions = { items: AutocompleteItem[]; prefix: string }
type AutocompleteProvider = {
  getSuggestions(
    lines: string[],
    cursorLine: number,
    cursorCol: number,
    options: { signal: AbortSignal },
  ): Promise<AutocompleteSuggestions | null>
}

async function getSuggestions(line: string, current: AutocompleteSuggestions) {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  let provider: AutocompleteProvider | undefined

  const pi = {
    getCommands: () => [
      {
        name: "skill:review",
        source: "skill",
        sourceInfo: {
          path: "/tmp/SKILL.md",
          source: "local",
          scope: "project",
        },
      },
      {
        name: "quit",
        source: "builtin",
        sourceInfo: { path: "", source: "", scope: "project" },
      },
    ],
    registerMessageRenderer() {},
    registerCommand() {},
    on(event: string, handler: (...args: unknown[]) => unknown) {
      handlers.set(event, handler)
    },
    appendEntry() {},
  }

  extension(pi as never)

  const sessionStart = handlers.get("session_start")
  assert.ok(sessionStart)
  await sessionStart(
    {},
    {
      sessionManager: { getBranch: () => [] },
      ui: {
        addAutocompleteProvider: (factory: (current: unknown) => unknown) => {
          provider = factory({
            getSuggestions: async () => current,
            applyCompletion: (
              lines: string[],
              cursorLine: number,
              cursorCol: number,
            ) => ({
              lines,
              cursorLine,
              cursorCol,
            }),
          }) as AutocompleteProvider
        },
      },
    },
  )

  assert.ok(provider)
  return provider.getSuggestions([line], 0, line.length, {
    signal: new AbortController().signal,
  })
}

test("merged slash autocomplete keeps the slash prefix for built-in commands", async () => {
  const suggestions = await getSuggestions("/q", {
    prefix: "/q",
    items: [{ value: "/quit", label: "quit" }],
  })

  assert.equal(suggestions?.prefix, "/q")
  assert.ok(suggestions?.items.some((item) => item.value === "/quit"))
})

test("prompt-start autocomplete keeps one native skill and the similarly named command", async () => {
  const suggestions = await getSuggestions("/rev", {
    prefix: "/rev",
    items: [
      { value: "review", label: "review" },
      { value: "skill:review", label: "skill:review" },
    ],
  })

  assert.deepEqual(
    suggestions?.items.map((item) => item.value),
    ["review", "skill:review"],
  )
})

test("mid-prompt autocomplete keeps the inline form when both providers offer the skill", async () => {
  const suggestions = await getSuggestions("Use /rev", {
    prefix: "/rev",
    items: [{ value: "skill:review", label: "skill:review" }],
  })

  assert.deepEqual(
    suggestions?.items.map((item) => item.value),
    ["/review"],
  )
})
