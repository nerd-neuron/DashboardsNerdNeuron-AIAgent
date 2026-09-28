# @momentumworld/agent-react

Embeddable AI agent chat widget for Country Club dashboards — the frontend for the
backend's **Agent Mode** (`agent_mode` Django app). A floating button opens a popup
chat panel (desktop) or fullscreen chat (mobile); an **Agent Mode** button expands the
popup to fullscreen. The agent can call MCP tools on the user's behalf: read-only tools
run automatically, write tools require in-chat user approval. Tabular tool results are
rendered as paginated, searchable tables.

Built **exclusively** on [`@momentumworld/ui-react`](https://uikit.country.club/AGENT.md) —
no custom styles or components. Light/dark mode follows the host dashboard's theme
tokens automatically.

## Install

```bash
pnpm add @momentumworld/agent-react @momentumworld/ui-react
```

Requirements:

- React 19+
- Tailwind CSS v4 with the UI kit stylesheet + sources configured:

```css
@import "tailwindcss";
@import "@momentumworld/ui-react/styles.css";
@source "../node_modules/@momentumworld/ui-react/src";
@source "../node_modules/@momentumworld/agent-react/src";
```

- An **Agent Mode client ID**, created in the Country Club office panel
  (Office → AI → Agent Mode → Create Agent). The client ID identifies the agent only;
  the backend resolves the MCP connector, model, and system prompt from it.
- The host page's origin must be on the agent's **allowed domains** list — other
  origins get a CORS error from the backend.
- A logged-in user: every request carries the user's Country Club JWT. Users who are
  not signed in cannot chat.

## Usage

1. Create the agent config file (`lib/agent/agent-config.ts`):

```ts
import { defineAgentConfig } from "@momentumworld/agent-react";
import { getAccessToken } from "@/lib/api/tokens";

export const agentConfig = defineAgentConfig({
  clientId: process.env.NEXT_PUBLIC_AGENT_CLIENT_ID!,
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL!,
  getAccessToken,
  agentName: "Assistant",
  suggestions: ["Show my target companies", "List my products"],
  pages: [
    {
      tools: ["business_target_companies_list"],
      route: "/dashboard/target-companies",
      title: "Target Companies",
    },
    {
      tools: ["business_companies_get"],
      route: "/dashboard/company/:id",
      title: "Company",
      buildRoute: (args) => (args.id ? `/dashboard/company/${args.id}` : null),
    },
  ],
});
```

2. Mount the widget inside your authenticated layout (client component):

```tsx
"use client";
import { AgentWidget } from "@momentumworld/agent-react";
import { useRouter } from "next/navigation";
import { agentConfig } from "@/lib/agent/agent-config";

export function DashboardAgent() {
  const router = useRouter();
  return <AgentWidget config={{ ...agentConfig, navigate: (path) => router.push(path) }} />;
}
```

`pages` + `navigate` power **page-follow**: in popup mode, when the agent uses a tool
that maps to a page, the host app navigates there while the chat shows the same data.

## Telling the agent where the user is (`getPageContext`)

Someone standing inside an event who types "customer experience?" means *that event's*
people. Without page context the agent has no way to know that, so it lists the user's
events and asks which one — or worse, guesses. `getPageContext` is read fresh on every
send and travels with the message:

```ts
getPageContext: () => {
  const match = window.location.pathname.match(/\/dashboard\/events\/([^/]+)\/?([^/]*)/);
  if (!match) return { page: "Events", route: window.location.pathname };
  return {
    page: `${match[2] || "overview"} tab`,
    route: window.location.pathname,
    // `focus.type` is the noun the backend uses: "event" → the agent passes event_id.
    focus: { type: "event", id: match[1] },
    filters: { state: "registered" },       // what the list on screen is showing
    notes: ["The host is preparing the seating."],
  };
},
```

A `focus` becomes the subject of the turn: every tool call uses that id, and the agent is
told **not** to list the user's records to find it, nor to ask which one they mean. It
still asks before *leaving* that record.

A page whose layout the agent may change says so with `dashboard` — the AI event
dashboard, where the assistant adds a tab when the plan reaches it:

```ts
dashboard: { tabs: ["brief", "agenda"] },   // the tab keys on the dashboard now
```

Its presence is what makes the backend offer `arrange_dashboard`; the tool acts with the
signed-in user's own access to the dinner's layout, so a teammate who may not change the
layout is told so rather than shown a tab that was never added.

## A conversation with a person (`appearance.look: "persona"`)

The default look is the compact assistant every dashboard has. `persona` draws the
conversation the way the AI event dashboard's Ada is designed: the agent's portrait at the
top with its name on a chip, its replies on cards, yours in ink, the suggestions as reply
chips by the composer, a single short question as tappable replies (the likeliest in ink
with an arrow) and a set of questions as option chips with one **Continue**.

```ts
appearance: { look: "persona" },
persona: {
  videoUrl: "/ada/ada-wave.mp4",    // played once, muted, inline; a tap plays it again
  posterUrl: "/ada/ada-poster.jpg", // its first frame — and what reduced motion shows
  greeting: "Hi, I'm Ada. Tell me about the dinner you're planning.",
},
```

Everything is the kit's tokens, and the parts are the kit's own (`ChatPersona`,
`ChatReplies`, `ChatChoices`, `ChatShade` — ui-react 0.18.0), so dark mode, a colleague's
gold bubble and every block type keep working. Without a `persona` the header shows the
kit's orb. The answers a chip card sends are exactly what the classic card sends.

### The agent speaks first (`persona.opening`)

`opening` replaces the greeting on a fresh conversation with a question of the agent's own:
a line, an optional card under it, and replies answered with one tap (each sends its
`message`). Pass a function to decide at render — the AI dashboard asks "are you Dana
Whitfield, Head of Field Marketing at Lumen?" with the profile it has, and returns null
after the welcome so a later new chat opens on the ordinary greeting.

### The stage (`presentation="stage"`)

`<AgentWidget presentation="stage">` draws the docked panel full screen: the conversation
centred at a reading width, the portrait large, the persona look whatever `appearance`
says, and its close control a labelled way on (`stageExitLabel`, e.g. "Open the
dashboard"). It is the docked branch, not a second one, so a host switching `"stage"` ↔
`"docked"` keeps the same conversation mounted — the AI dashboard opens a first visit on
the stage and shrinks it into its side pane once Ada has built something.
`onBusyChange(busy)` says when the agent starts and finishes answering, so a host can wait
for a reply to land before moving the conversation.

## Dashboard instructions (`instructions`)

Product knowledge only the host app has — what its tabs and lists are, which states and
filters exist, how answers should look, when to ask instead of guessing — belongs in
`instructions`. It is appended to the backend's system prompt on every turn (≤ 8000 chars,
string or a function returning one). It cannot relax the backend's privacy, scope or
approval rules: the shared-conversation privacy rule is always applied last.

## Questions the agent asks

When a request is ambiguous the agent calls `ask_user_question` instead of guessing, and
the widget renders a **question card** in the transcript: one question at a time, tappable
options — a single choice or checkboxes — always plus an **Other** the user can type into,
Back/Next between questions and **Submit** on the last. The turn ends when the card
appears; submitting posts the answers as an ordinary message (so they are part of the
conversation) and locks the card, which then shows what was chosen — including after a
reload, and for everyone in a shared conversation.

Option labels are rewritten for reading before they are shown: models hand back their
own field names (`vp_senior_dir`, `checked_in`, `dm_titles`), and a question a person is
being asked should not look like a database column, so underscores go, known
abbreviations are spelled out ("VP senior director", "C-suite", "DM titles") and the
model's own duplicate "Other" is dropped. The wording shown is the wording sent back as
the answer.

A question with no options renders as a plain text box, so an open question ("what
are you actually trying to decide?") works the same way. The backend normalizes
whatever shape the model sent (bare strings, `choices` instead of `options`, a
hoisted `multi_select`) rather than dropping the question, and refuses a tool call
repeated with identical arguments — a mis-shaped ask used to retry until the
iteration cap and fill the transcript with cards nobody could answer.

Nothing to wire: `AgentWidget`/`AgentPanel` handle it. `AgentQuestionCard` and
`formatQuestionAnswers` are exported for custom shells.

## Pointing at things on the page (`onSpotlight`)

The agent can point at the dashboard itself — "where do I add a company?", "walk me
through this screen", a first-visit tour. It calls the backend's `show_on_screen`
tool, which produces a `spotlight` block: `{ mode: "point" | "tour", preset, steps:
[{ target, route?, title?, body? }] }`. The widget hands every block that arrives
live to the host through `config.onSpotlight(block, { messageId, replay })`; a
transcript restored on open never fires it, and the card's **Show again** button
fires it once more with `replay: true`.

The host owns the drawing. For each step: navigate to `route` only when it differs
from the current one, find the element whose `data-agent-id` equals `target`
(loading the right page of a list first if it is a row), scroll it into view,
highlight it, and — for a tour — draw Back/Next in the page. The backend only
offers the tool when `getPageContext()` returns a `spotlight` entry:

```ts
getPageContext: () => ({
  page: "Overview",
  route: pathname,
  spotlight: {
    // the static elements on THIS screen (sections, controls, nav) — not list rows
    anchors: [{ id: "nav:products", label: "Products tab" }, { id: "overview:pipeline", label: "Pipeline" }],
    presets: ["dashboard-intro"],     // tours the host ships ready-made
  },
}),
instructions: GUIDE, // describe the `<kind>:<id>` patterns rows follow (e.g. `target-company:<id>`)
onSpotlight: (block) => spotlight.start(block),
```

## A first-visit welcome (`welcome`)

`config.welcome = { title, body, buttonLabel, message, onStart }` renders a card on
the empty state whose button sends `message` as the user — "Show me around the
dashboard" — so the agent opens the tour itself. The widget keeps no memory of it:
pass `welcome` only while the host's own flag (e.g. `tour_seen`) says the offer is
still owed, and record the press in `onStart`.

## Editing a generated file

A CSV the agent produced is a starting point, not a verdict, so the document card opens
into an editor: the file renders as a real table, clicking a cell edits it (Tab across,
Enter down), rows can be added or deleted, and **Save** publishes a new version and
re-renders the download. Text and Markdown files open in a plain editor; DOCX and PDF
stay preview + download.

Every save is a version. **History** lists them newest first — who saved it, when, and
what changed ("2 row(s) added, 1 row(s) edited") — and **Restore** brings an earlier body
back as a *new* version, so going back is itself recorded rather than erasing anything.
Saving unchanged text creates nothing. In a shared conversation any participant who can
post can edit, and the card in the transcript follows the file: reopen the chat later and
you see the current version, not the body the agent first generated.

Nothing to wire — the card handles it (`AgentPanel` provides the API client via
`AgentApiProvider`). `parseCsv` / `toCsv` / `normalizeGrid` are exported if you need to
work with the same CSV round-trip elsewhere.

## Finishing an interrupted answer

A streamed turn lives inside its HTTP request, so reloading the page mid-answer used to
leave the tool chips that had already run with no reply under them — wait for the turn to
finish and the same reload showed everything, which is exactly the shape of the bug. The
backend now reports `resumable` when a conversation's last turn is still owed an ending
(a user message with no answer, a dangling tool result, tool calls that never ran), and
opening the conversation quietly finishes it. It stays a no-op when an approval or a
question card is waiting — those are the user's move, not the agent's — and it is
attempted once per conversation per session.

## When a conversation is gone

A chat that was deleted, or that the user lost access to, used to sit in the sidebar,
restore itself on load and refuse every message ("You can't post in this
conversation"). Now the backend says *which* it is via a `code`
(`conversation_deleted` / `conversation_no_access` / `conversation_not_found`), a
conversation the user left is no longer listed (posting in one re-joins it), and the
widget recovers on its own: it drops the dead chat, opens a fresh one, sends the
message there, and says so. The user is never left typing into a locked door.

## API schema (OpenAPI)

The backend publishes a dedicated, scoped OpenAPI document for Agent Mode:

- **Schema**: `GET {API_BASE}/agent-mode/schema/` (YAML)
- **Swagger UI**: `{API_BASE}/agent-mode/docs/`

This repo vendors that document at [`api-spec/agent-mode-api.yaml`](api-spec/agent-mode-api.yaml)
and generates TypeScript types from it into `src/api/schema.ts` (committed). All wire
types in `src/types.ts` derive from the generated schema, so the client cannot drift
from the backend contract silently.

**Update workflow** when the backend API changes:

```bash
curl https://api.country.club/agent-mode/schema/ -o api-spec/agent-mode-api.yaml
pnpm gen:api        # regenerates src/api/schema.ts
pnpm typecheck      # surfaces any breaking contract changes immediately
```

Consumers can also import the full typed surface for their own tooling:

```ts
import type { AgentModePaths, AgentModeComponents, AgentModeOperations } from "@momentumworld/agent-react";
```

## Mentions when the agent is closed

`AgentWidget` announces "X mentioned you" itself — a toast over the panel while it's
open, a chip above its own launcher while it's closed. An app that renders its **own**
launcher and mounts the agent only while it's open (both dashboards do) has nothing
running in the closed state, so mount the standalone watcher next to that launcher:

```tsx
"use client";
import { AgentMentionAlerts } from "@momentumworld/agent-react";

export function DashboardAgentLauncher() {
  const { open, setOpen } = useAgentDock();
  return (
    <>
      <AgentMentionAlerts config={config} hidden={open} onOpen={() => setOpen(true)} />
      {!open ? <button onClick={() => setOpen(true)}>…</button> : null}
    </>
  );
}
```

It writes the mention's conversation/message into the URL before calling `onOpen`, so a
widget that mounts on open follows the link and lands on the message. Dismissals are
shared with the panel, so nothing is announced twice.

## Reactions, read receipts

In a **public** conversation every message can be reacted to — the assistant's
answers included, and the assistant is never told about it (reactions never enter
the LLM context). Six emoji, fixed: ❤️ 👍 ✌️ ✅ 😁 👎. The author is notified the
same way a mention notifies them, in the panel and above a closed launcher.
Private conversations have no reactions.

"Seen by" avatars sit beside the timestamp of the newest message each participant
has read — never under a reader's own message, capped with a "+N", and always on
the timestamp's line.

## Exports

- `AgentWidget` — the complete widget (launcher + popup + fullscreen Agent Mode).
- `AgentPanel` — just the chat surface, for custom shells.
- `AgentQuestionCard` / `formatQuestionAnswers` — the agent's question card, for custom shells.
- `AgentSpotlightCard` / `WelcomeCard` — the spotlight record and the first-visit card, for custom shells.
- `PersonaHeader` / `PersonaMedia` / `PersonaEmptyState` / `ReplyChips` / `AgentQuestionChips` — the `persona` look's parts, for custom shells; `useAgentLook` reads the look inside a panel.
- `AgentMentionAlerts` — mention chips above a host app's own launcher (closed state).
- `useAgentChat(config)` — headless chat state (messages, approvals, conversations).
- `useAgentMentions(config)` — headless unread-@-mention watcher.
- `AgentApiClient` — low-level API client.
- `buildAgentDeepLink` / `writeAgentDeepLink` — links that open one conversation/message.
- `defineAgentConfig`, plus all public types.

## Development

```bash
pnpm install     # uses a link: to the sibling UI kit repo for local dev
pnpm typecheck
pnpm build       # tsup → dist/
# publish: see "Publishing to npm" in CLAUDE.md — a web login, then a web-authenticated publish (publish.sh is retired)
```
