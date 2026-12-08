import { describe, it, expect } from 'vitest'
import { getDirtyItemNames, getMaxQty, getQtyLimit } from './stock'

const base = [{ 물품: '우산', 재고현황: 5, 카테고리: '생활' }]

describe('getDirtyItemNames', () => {
  it('숫자 표기만 다르고 값이 같으면 변경 없음', () => {
    const current = [{ 물품: '우산', 재고현황: '5', 카테고리: '생활' }]
    expect(getDirtyItemNames(base, current).size).toBe(0)
  })

  it('수량이 바뀌면 해당 물품 이름이 포함된다', () => {
    const current = [{ 물품: '우산', 재고현황: 4, 카테고리: '생활' }]
    expect(getDirtyItemNames(base, current).has('우산')).toBe(true)
  })

  it('카테고리가 바뀌어도 포함된다', () => {
    const current = [{ 물품: '우산', 재고현황: 5, 카테고리: '기타' }]
    expect(getDirtyItemNames(base, current).has('우산')).toBe(true)
  })
})

describe('getMaxQty', () => {
  it('설정값이 있으면 그 값, 없거나 비면 1', () => {
    expect(getMaxQty({ 최대수량: 5 })).toBe(5)
    expect(getMaxQty({ 최대수량: '3' })).toBe(3)
    expect(getMaxQty({})).toBe(1)
    expect(getMaxQty({ 최대수량: '' })).toBe(1)
    expect(getMaxQty({ 최대수량: 0 })).toBe(1)
  })
})

describe('getQtyLimit', () => {
  it('최대수량과 재고 중 작은 값', () => {
    expect(getQtyLimit({ 최대수량: 5, 재고현황: 2 })).toBe(2)
    expect(getQtyLimit({ 최대수량: 5, 재고현황: 9 })).toBe(5)
    expect(getQtyLimit({ 최대수량: 5, 재고현황: 0 })).toBe(0)
  })
})

describe('getDirtyItemNames 최대수량', () => {
  it('최대수량이 바뀌면 포함된다', () => {
    expect(getDirtyItemNames(base, [{ ...base[0], 최대수량: 3 }]).has('우산')).toBe(true)
  })
  it('없음과 1은 같은 값으로 본다', () => {
    expect(getDirtyItemNames(base, [{ ...base[0], 최대수량: 1 }]).size).toBe(0)
  })
})
