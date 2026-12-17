import type { Plugin } from 'vite'
export function platformPlugin(): Plugin
export function makeBundle(entry: string, offline?: boolean): Promise<{ js: string; css: string }>
