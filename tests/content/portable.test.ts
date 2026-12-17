import { describe, expect, it } from 'vitest'
import { fighter, LifeEngine, simulateLife, type ContentPack } from '../../src/core'
import { emptyPack } from '../../src/content/empty'
import { parsePack, validatePackShape } from '../../src/content/validation'
import { fileStem, playerPack, standaloneHtml } from '../../src/content/portable'
import { authoringFixture } from '../fixtures/characters'
import { mechanicsPack } from '../fixtures/mechanics'

const wav = 'data:audio/wav;base64,SUQz'
const image = 'data:image/png;base64,iVBORw=='
const marker = 'DRAFT_ONLY_MARKER'
function testPack(): ContentPack {
  return {
    ...structuredClone(authoringFixture),
    presentation: { theme: 'dusk', intro: '题记', cover: image, tracks: [{ name: '声响', data: wav, credit: '作品附注' }] },
    characters: authoringFixture.characters!.map(c => ({
      ...c, portrait: image, entrance: true, entranceMs: 6500, entranceStyle: 'fade', note: marker,
    })),
  }
}

describe('项目和作品边界', () => {
  it('空白项目没有示例或素材，不生成空玩家版', () => {
    const initial = emptyPack('empty')
    expect(validatePackShape(initial)).toBe(true)
    expect(initial.events).toEqual([])
    expect(initial.characters).toBeUndefined()
    expect(initial.presentation).toBeUndefined()
    expect(() => playerPack(initial)).toThrow(/事件/)
  })

  it('旧 v1 包无需封面、立绘、音乐或规则；兼容 BOM，不修改原稿', () => {
    const original = JSON.stringify(mechanicsPack)
    const parsed = parsePack('\uFEFF' + original)
    expect(JSON.stringify(parsed)).toBe(original)
    for (let seed = 0; seed < 25; seed++) {
      expect(simulateLife(playerPack(parsed), seed)).toEqual(simulateLife(parsed, seed))
    }
  })

  it('只保留可游玩字段，包括嵌套条件、奖励和出场配置', () => {
    const p = testPack()
    p.events.push({ ...p.events[0], id: 'disabled', title: marker, enabled: false })
    p.events[0].note = marker
    p.storylines![0].summary = marker
    for (const item of [p, p.events[0].choices![0], p.events[0].choices![0].effects[0],
      p.events[2].requires!, p.characters![0].memories[0], p.presentation!.tracks![0], p.attrs[0]]) {
      Object.assign(item, { extension: marker })
    }
    const publicPack = playerPack(p)
    expect(JSON.stringify(publicPack)).not.toContain(marker)
    expect(publicPack.events).toHaveLength(3)
    expect(publicPack.characters?.[0]).toMatchObject({ portrait: image, entrance: true, entranceMs: 6500, entranceStyle: 'fade' })
    expect(publicPack.presentation?.tracks?.[0]).toEqual({ name: '声响', data: wav, credit: '作品附注' })
    expect(playerPack(p, false).presentation?.tracks).toBeUndefined()
    expect(parsePack(JSON.stringify(publicPack))).toMatchObject({ title: p.title })
    expect(p.events).toHaveLength(4)
    expect(p.events[0].note).toBe(marker)
  })

  it('战斗和嵌套分支的公开导出不丢失条件和胜败奖励', () => {
    const p = testPack()
    const choice = p.events[0].choices![0]
    choice.battle = { name: '河流', attrs: { wugong: 30 }, martialArts: [],
      win: [{ op: 'branch', when: { not: { age: '>=', value: 33 } },
        then: [{ op: 'addAttr', attr: 'wugong', value: 1 }], else: [{ op: 'log', text: '平安' }] }],
      lose: [{ op: 'addItem', item: '木片', count: 1 }] }
    const copy = parsePack(JSON.stringify(playerPack(p)))
    expect(copy.events[0].choices![0].battle).toEqual(choice.battle)
  })

  it('作品中姓名和正文作为数据写入，即使有标签文字也可以原样读回', () => {
    const p = testPack()
    p.title = '题目</title> & <旁白>'
    p.events[0].text = '路牌写着 </ScRiPt> 的字样。'
    const html = standaloneHtml(p, { css: '', js: '' })
    expect(html).toContain('题目&lt;/title&gt; &amp; &lt;旁白&gt;')
    expect(html).not.toContain('</ScRiPt>')
    expect(html).not.toContain(marker)
    expect(html).toContain("default-src 'none'")
    const text = html.split('id="story-data">')[1].split('</script>')[0]
    expect(parsePack(text).events[0].text).toBe(p.events[0].text)
  })

  it('文件名兼容保留设备名、路径分隔符与空标题', () => {
    expect(fileStem('CON.txt')).toBe('作品')
    expect(fileStem(' ..')).toBe('作品')
    expect(fileStem('甲/乙：丙?')).toBe('甲_乙：丙_')
  })

  it('拒绝缺失结构、未知版本、远程素材以及无效动效参数', () => {
    const p = testPack()
    expect(validatePackShape({ ...p, schemaVersion: 9 })).toBe(false)
    expect(validatePackShape({ ...p, events: [{ ...p.events[0], effects: [{ op: 'branch' }] }] })).toBe(false)
    expect(validatePackShape({ ...p, characters: [{ ...p.characters![0], entranceMs: -1 }] })).toBe(false)
    expect(validatePackShape({ ...p, presentation: { cover: 'https://example.invalid/cover.png' } })).toBe(false)
    expect(validatePackShape({ ...p, presentation: { tracks: [{ name: '远程', data: '//example.invalid/music.mp3' }] } })).toBe(false)
    expect(() => parsePack('not-json')).toThrow(/JSON/)
  })
})

describe('独立作品的属性与结局', () => {
  it('可重新定义战斗属性、指定年度扣除项或关闭扣除', () => {
    const p = emptyPack('override')
    p.attrs = ['life', 'mind', 'force'].map(id => ({ id, name: id, min: 0, max: 100, init: 60 }))
    p.rules = { combat: ['life','mind','force'], decayAttr: 'life' }
    const e = new LifeEngine(p, 4)
    const f = fighter(p, '试验', e.state.attrs, [])
    expect(f.hp).toBe(80)
    expect(f.attack).toBe(40)
    e.nextStep(); e.nextStep()
    expect(e.state.attrs.life).toBeLessThan(60)
    expect(e.state.attrs.mind).toBe(60)
    p.rules.decayAttr = ''
    expect(simulateLife(p, 4).state.attrs.life).toBe(60)
  })

  it('没有触发隐藏结局时，不得展示列表首项的文本', () => {
    const p = emptyPack('ending')
    p.endings = [{ id: 'secret', requires: { any: [] }, priority: 1, title: marker, text: marker }]
    const result = simulateLife(p, 1)
    expect(result.endingTitle).toBe('一生结束')
    expect(result.endingText).toBe('')
  })
})
