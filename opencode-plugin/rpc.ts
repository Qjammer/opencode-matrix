// A portable RPC definition, like the server's plain-object plugin definition. No runtime SDK import is needed.
export const matrixRPC = {
  id: "agent-matrix",
  methods: {
    session: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 50 },
        },
        required: ["sessionID"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { account: { type: ["string", "null"] }, rooms: { type: "array" } },
        required: ["account", "rooms"],
        additionalProperties: false,
      },
    },
  },
  events: {},
} as const
