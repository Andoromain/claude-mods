export type NomAgent = 'codex' | 'antigravity'

/** La conversation en cours chez chaque agent ; null avant la première question. */
export type Fils = Record<NomAgent, string | null>

declare module 'claude-code' {
  interface PluginState {
    'autres-agents': { fils: Shaped<Fils> }
  }
}
