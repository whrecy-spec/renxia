// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { Condition } from '../../src/core'
import { createRng, describeCondition, evalCondition, LifeEngine } from '../../src/core'
import { mechanicsPack } from '../fixtures/mechanics'
import { ConditionEditor } from '../../src/editor/components/ConditionEditor'

afterEach(cleanup)
function Harness({ initial }: { initial?: Condition }) {
  const [value, setValue] = useState(initial)
  return <><ConditionEditor value={value} onChange={setValue} pack={mechanicsPack} /><output data-testid="value">{JSON.stringify(value) ?? 'undefined'}</output></>
}
const value = () => JSON.parse(screen.getByTestId('value').textContent!) as Condition

describe('可视化条件分组', () => {
  it('年龄与门派或条件可以同时编辑，含义保持不变', () => {
    const condition: Condition = { all: [{ age: '>=', value: 18 }, { any: [{ tag: 'qingyun' }, { tag: 'tianyin' }] }] }
    render(<Harness initial={condition} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: 20 } })
    const state = new LifeEngine(mechanicsPack, 1).state
    expect(evalCondition(value(), { ...state, age: 19, tags: ['qingyun'] }, createRng(1))).toBe(false)
    expect(evalCondition(value(), { ...state, age: 20, tags: ['tianyin'] }, createRng(1))).toBe(true)
    expect(evalCondition(value(), { ...state, age: 20, tags: [] }, createRng(1))).toBe(false)
    expect(describeCondition(value(), mechanicsPack)).toContain('年龄 ≥ 20 且 （')
  })
  it('空的或模式不会变回且，删除最后条件不会变成永远满足', () => {
    render(<Harness />)
    fireEvent.click(screen.getByText('满足其一（或）'))
    fireEvent.click(screen.getByText('+ 添加条件'))
    fireEvent.click(screen.getByTitle('删除这一条'))
    expect(value()).toEqual({ any: [] })
    expect(evalCondition(value(), new LifeEngine(mechanicsPack, 1).state, createRng(1))).toBe(false)
  })
  it('添加和删除分组不会改写同级年龄条件', () => {
    render(<Harness initial={{ all: [{ age: '>=', value: 18 }] }} />)
    fireEvent.click(screen.getByText('+ 添加分组'))
    expect('all' in value()).toBe(true)
    fireEvent.click(screen.getByLabelText('删除整个条件分组'))
    expect(value()).toEqual({ all: [{ age: '>=', value: 18 }] })
  })
  it('非条件保留精修界面，不丢失其内容', () => {
    render(<Harness initial={{ not: { tag: 'qingyun' } }} />)
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toContain('qingyun')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"all":[null]}' } })
    fireEvent.blur(screen.getByRole('textbox'))
    expect(screen.getByRole('alert').textContent).toContain('原条件仍保留')
    expect(value()).toEqual({ not: { tag: 'qingyun' } })
  })
})
