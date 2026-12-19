export interface SessionMessages {
  account: string | null
  rooms: RoomMessages[]
}

export interface RoomMessages {
  roomId: string
  label: string
  messages: MessageView[]
}

export interface MessageView {
  eventId: string
  sender: string
  senderName?: string
  relation: string
  time: number
  body: string
}

export function senderRelation(relation: string): string {
  if (relation === "you") return "this session"
  if (relation.startsWith("your user")) return "you"
  if (relation === "another of your user's agent sessions") return "your agent"
  const owner = relation.match(/^an agent session of (.+)$/)?.[1]
  if (owner) return `${owner}'s agent`
  if (relation.startsWith("a person")) return "person"
  return relation
}
