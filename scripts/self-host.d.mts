import type { Plugin } from 'vite'
export function parseTarget(text: string): { envId: string; region: string } | null
export function selfHost(offline?: boolean): Plugin
