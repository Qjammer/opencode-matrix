import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { senderRelation, type MessageView, type SessionMessages } from "./model"

const PANEL = "messages"
const REFRESH_MS = 10_000

interface Snapshot {
  key: string
  data?: SessionMessages
  error?: string
}

interface MatrixReply {
  output?: SessionMessages
  type?: string
}

function routeKey(route: RouteInfo): string {
  return JSON.stringify([route.server, route.sessionId, route.directory])
}

export default plugin.defineWindow((ctx) => {
  const { App, Layout, Server, Store, System, Toast } = ctx.services
  const snapshot = Store.Memory<Snapshot>("matrix-snapshot", { key: "" })
  const selected = Store.Memory("matrix-room", { key: "", roomId: "" })
  let pending: { key: string } | undefined

  async function refresh() {
    const route = App.Route()
    if (!route.sessionId || !Server.IsLive()) return
    const key = routeKey(route)
    if (pending?.key === key) return
    const request = { key }
    pending = request
    const previous = snapshot.Get()
    const data = previous.key === key ? previous.data : undefined

    function publish(next: Snapshot) {
      if (pending !== request || routeKey(App.Route()) !== key) return
      // Unchanged polls should leave the renderer and scroll position alone.
      if (JSON.stringify(snapshot.Get()) !== JSON.stringify(next)) snapshot.Set(next)
    }

    try {
      const res = await Server.RpcAsync<MatrixReply>("agent-matrix", "session", {
        sessionID: route.sessionId,
        limit: 20,
      }, { server: route.server, directory: route.directory, timeout: 8 })
      if (res.json?.type === "rpc.unavailable" || res.json?.type === "rpc.method_not_found") {
        publish({ key, data, error: "The Matrix plugin on this OpenCode server doesn’t provide the messages API." })
      } else if (res.status === 404) {
        publish({ key, data, error: "Matrix messages are unavailable for this session on the connected server." })
      } else if (!res.ok || !res.json?.output || !Array.isArray(res.json.output.rooms)) {
        publish({ key, data, error: "Couldn’t load Matrix messages." })
      } else {
        const updated = res.json.output
        publish({ key, data: updated })
        const choice = selected.Get()
        if (pending === request && routeKey(App.Route()) === key
          && (choice.key !== key || !updated.rooms.some(({ roomId }) => roomId === choice.roomId))) {
          selected.Set({ key, roomId: updated.rooms[0]?.roomId ?? "" })
        }
      }
    } catch {
      publish({ key, data, error: "Couldn’t load Matrix messages." })
    } finally {
      if (pending === request) pending = undefined
    }
  }

  function refreshVisible() {
    const session = App.Route().sessionId
    if (session && Layout.PanelState(PANEL, session) === "visible") void refresh()
  }

  App.RouteChanged.Connect(() => {
    pending = undefined
    refreshVisible()
  })
  Server.Connected.Connect((connected) => { if (connected) refreshVisible() })
  setInterval(refreshVisible, REFRESH_MS)

  const note = (text: string) => ui.text(text, { color: "text-weak", wrap: true })

  function message(view: View, entry: MessageView) {
    const date = new Date(entry.time)
    const stamp = Number.isFinite(entry.time) ? date.toLocaleString() : ""
    const relation = senderRelation(entry.relation)
    return ui.col({ key: entry.eventId, gap: 6, pad: 10, radius: 8, w: "full", fill: "surface-2" }, [
      ui.button({
        text: entry.senderName ?? entry.sender,
        help: `Copy ${entry.sender}`,
        size: "small",
        onPress: view.Handler(() => {
          System.CopyText(entry.sender)
          Toast.Success("Copied Matrix ID")
        }),
      }),
      ui.text([relation, stamp].filter(Boolean).join(" · "), { size: 12, color: "text-weak", wrap: true }),
      entry.body ? ui.markdown({ source: entry.body, w: "full" }) : note("(attachment)"),
    ])
  }

  ctx.AddCommand({
    id: "open",
    title: "Open Matrix messages",
    group: "Matrix",
    requiresSession: true,
    slash: { name: "matrix-messages" },
    run: () => Layout.OpenPanel(PANEL),
  })

  ctx.AddPanel({
    id: PANEL,
    title: "Matrix",
    description: "Read this session’s Matrix conversations",
    onFocus: () => { void refresh() },
    render: (view) => {
      const key = routeKey(App.Route())
      const current = snapshot.Get()
      const { data, error } = current.key === key ? current : { data: undefined, error: undefined }
      const selection = selected.Get()
      const room = (selection.key === key ? data?.rooms.find((item) => item.roomId === selection.roomId) : undefined)
        ?? data?.rooms[0]
      const live = Server.IsLive()

      return view.Memo("matrix", JSON.stringify([key, current, room?.roomId, live]), () => {
        const status = error ?? (!live ? "Connect to an OpenCode server to see Matrix messages."
          : !data ? "Loading Matrix messages…"
          : !data.account ? "This session hasn’t used Matrix yet."
          : !room ? "No Matrix rooms yet." : undefined)
        return ui.col({ gap: 10, pad: 12, w: "full", h: "full" }, [
          ui.row({ gap: 8, align: "center", w: "full" }, [
            ui.text(data?.account ?? "Matrix messages", { color: "text-weak", wrap: true, grow: 1 }),
            ui.button({ text: "Refresh", size: "small", disabled: !live, onPress: view.Handler(refresh) }),
          ]),
          status ? note(status) : null,
          room && data ? ui.col({ gap: 8, grow: 1, shrink: true, minH: 0, w: "full" }, [
            ui.row({ scrollX: true, w: "full" }, [
              ui.tabs({
                variant: "underline",
                value: room.roomId,
                items: data.rooms.map(({ roomId, label }) => ({ id: roomId, label })),
                onChange: view.Handler(({ value }) => { if (value) selected.Set({ key, roomId: value }) }),
              }),
            ]),
            ui.col({ key: JSON.stringify([key, room.roomId]), scrollY: true, stickBottom: true, grow: 1, shrink: true,
              minH: 0, w: "full", gap: 8 }, room.messages.length
              ? room.messages.map((entry) => message(view, entry))
              : [note("No messages yet.")]),
          ]) : null,
        ])
      })
    },
  })
})
