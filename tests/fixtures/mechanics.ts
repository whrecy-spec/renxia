import type { ContentPack } from '../../src/core'

/** 只供机制测试的最小拼装数据，应用和打包入口均不引用它。 */
export const mechanicsPack: ContentPack = {
  schemaVersion: 1, packId: 'test_mechanics', title: '规则测试', startAge: 16, maxAge: 19,
  attrs: [
    { id: 'genggu', name: '根骨', min: 0, max: 100, init: 30 },
    { id: 'wugong', name: '武功', min: 0, max: 100, init: 5 },
    { id: 'neigong', name: '内功', min: 0, max: 100, init: 0 },
    { id: 'shengwang', name: '声望', min: 0, max: 100, init: 0 },
    { id: 'yinyuan', name: '银两', min: 0, max: 999, init: 10 },
  ],
  tags: [{ id: 'qingyun', name: '青云' }, { id: 'tianyin', name: '天音' }],
  martialArts: [{ id: 'song', name: '松风剑法' }, { id: 'yun', name: '流云掌' }],
  startConfig: { originChoices: 2, talentCount: 3, rerolls: 1, showTalentEffects: true },
  origins: [
    { id: 'origin_aristocrat', name: '起点甲', desc: '甲', weight: 1, effects: [
      { op: 'addAttr', attr: 'shengwang', value: 10 }, { op: 'addAttr', attr: 'yinyuan', value: 80 },
    ] },
    { id: 'origin_other', name: '起点乙', desc: '乙', weight: 1, effects: [] },
  ],
  talents: [
    { id: 'tal_strong', name: '甲', desc: '甲', weight: 1, rarity: 1, effects: [{ op: 'addAttr', attr: 'wugong', value: 10 }] },
    { id: 'tal_lone', name: '乙', desc: '乙', weight: 1, rarity: 1, effects: [], exclude: ['tal_lucky'] },
    { id: 'tal_lucky', name: '丙', desc: '丙', weight: 1, rarity: 1, effects: [], exclude: ['tal_lone'] },
    { id: 'tal_extra', name: '丁', desc: '丁', weight: 1, rarity: 1, effects: [] },
  ],
  events: [
    { id: 'start', kind: 'chapter', priority: 100, weight: 0, tags: [], once: true,
      title: '测骨', text: '验证固定事件。', effects: [{ op: 'addAttr', attr: 'genggu', value: 1 }] },
    { id: 'evt_road_bandit', kind: 'random', weight: 5, tags: [], once: true, title: '官道遇匪', text: '测试分支。',
      choices: [{ id: 'c1', text: '前行', effects: [] }, { id: 'c2', text: '返回', effects: [] }] },
    { id: 'other', kind: 'random', weight: 5, tags: [], once: true, title: '择门而入', text: '测试标题。', effects: [{ op: 'log', text: '乙' }] },
    { id: 'last', kind: 'random', weight: 5, tags: [], once: true, title: '夜行', text: '验证抽选。', effects: [{ op: 'log', text: '丙' }] },
  ],
  endings: [{ id: 'end', title: '结束', text: '测试完毕。', priority: 1, requires: { age: '>=', value: 19 } }],
  achievements: [{ id: 'ach_first_blood', name: '初见血', desc: '验证触发', requires: { eventDone: 'evt_road_bandit' } }],
}
