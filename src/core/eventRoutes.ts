import type { Effect, EventDef } from './types'

export type BranchSlot = { choiceId?: string; result?: 'win' | 'lose' }
export interface StoryRoute {
  label: string
  target: string
  shared: boolean
  ending: boolean
  /** 仅空分支有 slot；实际连线用 path 精确定位，不能按目标 ID 批量替换。 */
  slot?: BranchSlot
  path?: (string | number)[]
}

/** 只追踪实际跳转，不把条件里提到的事件当作后续。 */
export function eventRoutes(event: EventDef, showEmptyChoices = false): StoryRoute[] {
  const routes: StoryRoute[] = []
  function visit(list: Effect[] | undefined, label: string, path: (string | number)[]) {
    list?.forEach((effect, i) => {
      if (effect.op === 'branch') {
        visit(effect.then, label + ' · 条件成立', [...path, i, 'then'])
        visit(effect.else, label + ' · 条件不成立', [...path, i, 'else'])
      } else if (effect.op === 'triggerEvent' || effect.op === 'endGame') {
        const ending = effect.op === 'endGame'
        routes.push({ label, target: ending ? effect.endingId : effect.eventId, shared: false, ending, path: [...path, i] })
      }
    })
  }
  if (event.battle) {
    for (const outcome of ['win','lose'] as const) {
      const before=routes.length, label='事件交手 · '+(outcome==='win'?'战胜':'战败')
      visit(event.battle[outcome], label, ['battle', outcome])
      if(showEmptyChoices && routes.length===before) routes.push({label,target:'',shared:false,ending:false,slot:{result:outcome}})
    }
  }
  visit(event.effects, event.choices?.length ? '没有可选项时' : '继续', ['effects'])
  for (const [i, choice] of (event.choices ?? []).entries()) {
    const name = choice.text.trim() || '选项 ' + (i + 1)
    const branch = (label: string, effects: Effect[], slot?: BranchSlot) => {
      const before = routes.length
      const tail = slot?.result ? ['battle', slot.result] : ['effects']
      visit(effects, label, ['choices', i, ...tail])
      if (showEmptyChoices && slot && routes.length === before)
        routes.push({ label, shared: false, ending: false, target: '', slot })
    }
    branch(name, choice.effects, choice.battle ? undefined : { choiceId: choice.id })
    if (choice.battle) {
      branch(name + ' · 战胜', choice.battle.win, { choiceId: choice.id, result: 'win' })
      branch(name + ' · 战败', choice.battle.lose, { choiceId: choice.id, result: 'lose' })
    }
  }
  event.children?.forEach((target, i) => routes.push({ label: '共同后续', target, shared: true, ending: false, path: ['children', i] }))
  if (event.ending) routes.push({ label: event.ending.when ? '满足结局条件' : '直接结局', target: event.ending.endingId, shared: true, ending: true, path: ['ending'] })
  return routes
}

export function randomEntry(event: EventDef) {
  return (event.kind === 'random' || event.kind === 'flavor') && (event.priority ?? 0) < 100 && event.weight > 0
}
