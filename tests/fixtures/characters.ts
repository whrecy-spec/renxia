import type { ContentPack } from '../../src/core/types'

/** 仅供回归测试与验收；不注入用户作品。 */
export const authoringFixture: ContentPack = {
  schemaVersion: 1, packId: 'authoring_review', title: '故人小笺 · 功能示例', startAge: 16, maxAge: 60,
  attrs: [{ id: 'wugong', name: '武功', min: 0, max: 100, init: 30 }, { id: 'shouyuan', name: '寿元', min: 0, max: 100, init: 60 }],
  tags: [{ id: 'sect', name: '青云门人' }, { id: 'injured', name: '负伤' }],
  storylines: [{ id: 'old_friend', title: '故人重逢', summary: '一回援手，一场重逢。用两个事件检验人物记忆与故事衔接。', chapters: [{ id: 'first', title: '初逢' }, { id: 'return', title: '重逢' }] }],
  characters: [
    { id: 'lin', name: '林照', subtitle: '青云门弟子', bio: '负剑行走江湖的旧识。', note: '作者私记，不向玩家展示。', memories: [{ id: 'rescue', title: '雨夜援手', text: '那年雨夜，你曾为他解围。', bond: '救命之恩' }, { id: 'secret', title: '未说出的秘密', text: '尚未发生的秘密，不应提前显示。' }] },
    { id: 'stranger', name: '未识之人', subtitle: '隐者', bio: '尚未相识，不应提前显示。', memories: [] },
  ],
  events: [
    { id: 'meet', title: '雨夜相逢', text: '你在雨中遇见了{npc:lin}。', tags: [], kind: 'chapter', priority: 100, weight: 0, once: true, characters: ['lin'], story: { lineId: 'old_friend', chapterId: 'first', order: 0 }, choices: [
      { id: 'help', text: '出手相助', effects: [{ op: 'remember', memoryId: 'rescue' }, { op: 'addRelation', npc: 'lin', value: 25 }, { op: 'triggerEvent', eventId: 'reunion' }] },
      { id: 'leave', text: '就此别过', effects: [] },
    ] },
    { id: 'reunion', title: '故人回望', text: '{npc:lin}认出了你，提起那一夜的旧事。', tags: [], kind: 'chain', weight: 0, characters: ['lin'], story: { lineId: 'old_friend', chapterId: 'return', order: 0 }, choices: [
      { id: 'recall', text: '共叙旧事', requires: { memory: 'rescue' }, effects: [{ op: 'endGame', endingId: 'friendship' }] },
      { id: 'forget', text: '旧事不必再提', requires: { memory: 'rescue' }, effects: [{ op: 'forgetMemory', memoryId: 'rescue' }] },
    ] },
    { id: 'gated', title: '山门来信', text: '一封迟来的信。', tags: [], kind: 'random', weight: 5, minAge: 25, maxAge: 40, cooldownYears: 3, excludeTags: ['injured'], requires: { all: [{ attr: 'wugong', op: '>=', value: 40 }, { any: [{ tag: 'sect' }, { item: '青云令' }] }, { memory: 'rescue' }] }, effects: [{ op: 'log', text: '信已读完。' }] },
  ],
  endings: [{ id: 'friendship', title: '故人如故', text: '这一生，总有人记得你的援手。', requires: { age: '>=', value: 60 }, priority: 0 }],
}
