declare module 'virtual:configured-sync' {
  export const target: { envId: string; region: string } | null
  export const load: (() => Promise<unknown>) | null
  export const reason: string
}
