import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import axios from 'axios'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import BorrowPage from './BorrowPage'
import dayjs from '@/lib/dayjs'
import { setSiteInfo, resetSiteInfo, mockRefresh } from '@/test/mockSiteInfo'

vi.mock('axios')
vi.mock('@/context/SiteInfoContext', () => import('@/test/mockSiteInfo').then((m) => m.contextModule))
vi.mock('@/components/icons/LucianIcon', () => ({ default: (p) => <span data-icon={p.name} /> }))

const ITEMS = [
  { 물품: '우산', 카테고리: '생활', 재고현황: 3 },
  { 물품: '보조배터리', 카테고리: '전자', 재고현황: 2 },
  { 물품: '돗자리', 카테고리: '생활', 재고현황: 0 },
]
const DEPTS = ['컴퓨터공학과', '전자공학과']

let postResolve, postReject
beforeEach(() => {
  vi.clearAllMocks()
  resetSiteInfo()
  window.scrollTo = vi.fn()
  window.alert = vi.fn()
  axios.get.mockImplementation((url) =>
    Promise.resolve({ data: { status: 'success', data: url === '/api/items' ? ITEMS : DEPTS } }))
  axios.post.mockImplementation(() => new Promise((res, rej) => { postResolve = res; postReject = rej }))
})

function SuccessProbe() {
  const { state } = useLocation()
  return <div>성공 페이지 <span data-testid="return-date">{state?.returnDate}</span></div>
}

function setup() {
  return render(
    <MemoryRouter initialEntries={['/borrow']}>
      <Routes>
        <Route path="/borrow" element={<BorrowPage />} />
        <Route path="/success" element={<SuccessProbe />} />
      </Routes>
    </MemoryRouter>
  )
}
const loaded = async () => { await screen.findByRole('button', { name: /우산/ }) }
const next = () => screen.getByRole('button', { name: /다음/ })

async function toForm() {
  await loaded()
  fireEvent.click(screen.getByRole('button', { name: /우산/ }))
  fireEvent.click(next())
}

describe('BorrowPage wizard', () => {
  it('step1 next disabled until selection', async () => {
    setup(); await loaded()
    expect(next()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /우산/ }))
    expect(next()).toBeEnabled()
    expect(screen.getByText('1개 선택됨')).toBeInTheDocument()
  })

  it('sold out item not selectable', async () => {
    setup(); await loaded()
    const sold = screen.getByRole('button', { name: /돗자리/ })
    fireEvent.click(sold)
    expect(screen.getByText('0개 선택됨')).toBeInTheDocument()
    expect(sold).toHaveAttribute('aria-disabled', 'true')
  })

  it('in-stock items first, sold-out items grouped under 재고 없음', async () => {
    const MIXED = [
      { 물품: '텐트', 카테고리: '생활', 재고현황: 0 },
      { 물품: '우산', 카테고리: '생활', 재고현황: 3 },
      { 물품: '돗자리', 카테고리: '생활', 재고현황: '0' },
      { 물품: '보조배터리', 카테고리: '전자', 재고현황: '2' },
    ]
    axios.get.mockImplementation((url) =>
      Promise.resolve({ data: { status: 'success', data: url === '/api/items' ? MIXED : DEPTS } }))
    setup(); await loaded()
    const names = screen.getAllByRole('button', { name: /남은 수량/ }).map((b) => b.querySelector('.borrow-item__name').textContent)
    expect(names).toEqual(['우산', '보조배터리', '텐트', '돗자리'])
    const group = screen.getByRole('heading', { name: /재고 없음/ }).closest('section')
    expect(within(group).getByText('2')).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: /텐트/ })).toHaveAttribute('aria-disabled', 'true')
    expect(within(group).queryByRole('button', { name: /우산/ })).toBeNull()
    fireEvent.click(within(group).getByRole('button', { name: /돗자리/ }))
    expect(screen.getByText('0개 선택됨')).toBeInTheDocument()
  })

  it('no 재고 없음 group when everything is in stock', async () => {
    setup(); await loaded()
    fireEvent.click(screen.getByRole('button', { name: '전자' }))
    expect(screen.queryByRole('heading', { name: /재고 없음/ })).toBeNull()
  })

  it('search and category filter', async () => {
    setup(); await loaded()
    fireEvent.change(screen.getByPlaceholderText(/물품명을 검색/), { target: { value: '배터리' } })
    expect(screen.queryByRole('button', { name: /우산/ })).toBeNull()
    expect(screen.getByRole('button', { name: /보조배터리/ })).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/물품명을 검색/), { target: { value: 'zzz' } })
    expect(screen.getByText('검색 결과가 없습니다.')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/물품명을 검색/), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '전자' }))
    expect(screen.queryByRole('button', { name: /우산/ })).toBeNull()
  })

  it('next shows form and keeps cart', async () => {
    const spy = vi.spyOn(window.history, 'pushState')
    setup(); await toForm()
    expect(screen.getByLabelText('이름')).toBeInTheDocument()
    expect(screen.getByText('우산')).toBeInTheDocument()
    expect(spy).toHaveBeenCalledWith({ borrowStep: 2 }, '')
  })

  it('popstate returns to step1 with cart', async () => {
    setup(); await toForm()
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(await screen.findByRole('button', { name: /보조배터리/ })).toBeInTheDocument()
    expect(screen.getByText('1개 선택됨')).toBeInTheDocument()
  })

  async function fill() {
    fireEvent.change(screen.getByLabelText('이름'), { target: { name: 'name', value: '홍길동' } })
    fireEvent.change(screen.getByLabelText('학번'), { target: { name: 'student_id', value: '202312345' } })
    fireEvent.change(screen.getByLabelText('학과'), { target: { name: 'department', value: '컴퓨터공학과' } })
    fireEvent.change(screen.getByLabelText('전화번호'), { target: { name: 'phone', value: '01012345678' } })
  }

  it('submit posts same payload once', async () => {
    setup(); await toForm(); await fill()
    const btn = screen.getByRole('button', { name: /대여 신청하기/ })
    fireEvent.click(btn); fireEvent.click(btn)
    expect(axios.post).toHaveBeenCalledTimes(1)
    expect(axios.post).toHaveBeenCalledWith('/api/borrow', {
      name: '홍길동', student_id: '202312345', department: '컴퓨터공학과',
      phone: '01012345678', selected_items: [{ name: '우산', qty: 1 }],
    })
    await act(async () => { postResolve({ data: { status: 'success' } }) })
    expect(await screen.findByText('성공 페이지')).toBeInTheDocument()
  })

  it('button disabled while submitting', async () => {
    setup(); await toForm(); await fill()
    const btn = screen.getByRole('button', { name: /대여 신청하기/ })
    fireEvent.click(btn)
    await waitFor(() => expect(screen.getByRole('button', { name: /신청 중|대여 신청하기/ })).toBeDisabled())
    await act(async () => { postResolve({ data: { status: 'fail', message: 'x' } }) })
  })

  it('403 on submit alerts server message and refreshes site info', async () => {
    setup(); await toForm(); await fill()
    fireEvent.click(screen.getByRole('button', { name: /대여 신청하기/ }))
    axios.post.mockClear()
    await act(async () => {
      postReject({ response: { status: 403, data: { status: 'fail', message: '현재 대여 신청을 받지 않습니다.' } } })
    })
    expect(window.alert).toHaveBeenCalledWith('현재 대여 신청을 받지 않습니다.')
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('guards double submit event via ref', async () => {
    setup(); await toForm(); await fill()
    const form = screen.getByLabelText('이름').closest('form')
    fireEvent.submit(form); fireEvent.submit(form)
    expect(axios.post).toHaveBeenCalledTimes(1)
    await act(async () => { postResolve({ data: { status: 'fail', message: 'x' } }) })
  })
})

describe('BorrowPage quantity', () => {
  const QTY_ITEMS = [
    { 물품: '우산', 카테고리: '생활', 재고현황: 3, 최대수량: 1 },
    { 물품: '볼펜', 카테고리: '문구', 재고현황: 10, 최대수량: 5 },
    { 물품: '가위', 카테고리: '문구', 재고현황: 2, 최대수량: 5 },
    { 물품: '연필', 카테고리: '문구', 재고현황: 1, 최대수량: 5 },
  ]
  beforeEach(() => {
    axios.get.mockImplementation((url) =>
      Promise.resolve({ data: { status: 'success', data: url === '/api/items' ? QTY_ITEMS : DEPTS } }))
  })
  const card = (name) => screen.getByRole('button', { name: new RegExp(`${name}.*남은 수량`) })
  const plus = (name) => screen.getByRole('button', { name: `${name} 수량 늘리기` })
  const minus = (name) => screen.getByRole('button', { name: `${name} 수량 줄이기` })

  it('stepper raises quantity and the count is the total', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    fireEvent.click(plus('볼펜')); fireEvent.click(plus('볼펜'))
    expect(screen.getByText('3개 선택됨')).toBeInTheDocument()
    fireEvent.click(card('우산'))
    expect(screen.getByText('4개 선택됨')).toBeInTheDocument()
  })

  it('stops at 최대수량 and disables +', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    for (let i = 0; i < 8; i++) fireEvent.click(plus('볼펜'))
    expect(screen.getByText('5개 선택됨')).toBeInTheDocument()
    expect(plus('볼펜')).toHaveAttribute('aria-disabled', 'true')
  })

  it('stops at remaining stock when it is lower', async () => {
    setup(); await loaded()
    fireEvent.click(card('가위'))
    for (let i = 0; i < 4; i++) fireEvent.click(plus('가위'))
    expect(screen.getByText('2개 선택됨')).toBeInTheDocument()
    expect(plus('가위')).toHaveAttribute('aria-disabled', 'true')
  })

  it('minus at 1 deselects', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    fireEvent.click(minus('볼펜'))
    expect(screen.getByText('0개 선택됨')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '볼펜 수량 줄이기' })).toBeNull()
  })

  it('minus at 1 moves focus back to the card', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    minus('볼펜').focus()
    fireEvent.click(minus('볼펜'))
    expect(document.activeElement).toBe(card('볼펜'))
  })

  it('announces the quantity with the item name', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    fireEvent.click(plus('볼펜')); fireEvent.click(plus('볼펜'))
    expect(screen.getByText('볼펜 3개')).toBeInTheDocument()
  })

  it('no stepper when only one can be borrowed, but the max hint stays', async () => {
    setup(); await loaded()
    fireEvent.click(card('연필'))
    expect(screen.queryByRole('button', { name: '연필 수량 늘리기' })).toBeNull()
    expect(within(card('연필')).getByText('최대 5개')).toBeInTheDocument()
  })

  it('failed submit reloads items and clamps the cart', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    fireEvent.click(plus('볼펜')); fireEvent.click(plus('볼펜'))
    fireEvent.click(next())
    fireEvent.change(screen.getByLabelText('이름'), { target: { name: 'name', value: '홍길동' } })
    fireEvent.change(screen.getByLabelText('학번'), { target: { name: 'student_id', value: '202312345' } })
    fireEvent.change(screen.getByLabelText('학과'), { target: { name: 'department', value: '컴퓨터공학과' } })
    fireEvent.change(screen.getByLabelText('전화번호'), { target: { name: 'phone', value: '01012345678' } })
    const LOWERED = QTY_ITEMS.map((i) => (i.물품 === '볼펜' ? { ...i, 최대수량: 2 } : i))
    axios.get.mockImplementation((url) =>
      Promise.resolve({ data: { status: 'success', data: url === '/api/items' ? LOWERED : DEPTS } }))
    fireEvent.click(screen.getByRole('button', { name: /대여 신청하기/ }))
    await act(async () => { postResolve({ data: { status: 'fail', message: '볼펜은(는) 최대 2개까지 신청할 수 있습니다.' } }) })
    expect(window.alert).toHaveBeenCalledWith('실패: 볼펜은(는) 최대 2개까지 신청할 수 있습니다.')
    expect(await screen.findByText('볼펜 ×2')).toBeInTheDocument()
  })

  it('no stepper for 최대수량 1 items, and max hint for others', async () => {
    setup(); await loaded()
    fireEvent.click(card('우산'))
    expect(screen.queryByRole('button', { name: '우산 수량 늘리기' })).toBeNull()
    expect(within(card('볼펜')).getByText('최대 5개')).toBeInTheDocument()
    expect(within(card('우산')).queryByText(/최대/)).toBeNull()
  })

  it('submits qty and shows ×N on the form step', async () => {
    setup(); await loaded()
    fireEvent.click(card('볼펜'))
    fireEvent.click(plus('볼펜')); fireEvent.click(plus('볼펜'))
    fireEvent.click(next())
    expect(screen.getByText('볼펜 ×3')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('이름'), { target: { name: 'name', value: '홍길동' } })
    fireEvent.change(screen.getByLabelText('학번'), { target: { name: 'student_id', value: '202312345' } })
    fireEvent.change(screen.getByLabelText('학과'), { target: { name: 'department', value: '컴퓨터공학과' } })
    fireEvent.change(screen.getByLabelText('전화번호'), { target: { name: 'phone', value: '01012345678' } })
    fireEvent.click(screen.getByRole('button', { name: /대여 신청하기/ }))
    expect(axios.post).toHaveBeenCalledWith('/api/borrow', expect.objectContaining({
      selected_items: [{ name: '볼펜', qty: 3 }],
    }))
  })
})

describe('BorrowPage site info', () => {
  it('rental disabled: shows notice only, no requests', () => {
    setSiteInfo({ 'rental.enabled': false })
    setup()
    expect(screen.getByText('현재 대여 신청을 받지 않습니다.')).toBeInTheDocument()
    expect(axios.get).not.toHaveBeenCalled()
    expect(axios.post).not.toHaveBeenCalled()
  })

  it('return date = today + rental.return_days', async () => {
    setSiteInfo({ 'rental.return_days': 7 })
    setup(); await toForm()
    fireEvent.change(screen.getByLabelText('이름'), { target: { name: 'name', value: '홍길동' } })
    fireEvent.change(screen.getByLabelText('학번'), { target: { name: 'student_id', value: '202312345' } })
    fireEvent.change(screen.getByLabelText('학과'), { target: { name: 'department', value: '컴퓨터공학과' } })
    fireEvent.change(screen.getByLabelText('전화번호'), { target: { name: 'phone', value: '01012345678' } })
    fireEvent.click(screen.getByRole('button', { name: /대여 신청하기/ }))
    await act(async () => { postResolve({ data: { status: 'success' } }) })
    const expected = dayjs().tz().startOf('day').add(7, 'day').format('YYYY-MM-DD')
    expect(await screen.findByTestId('return-date')).toHaveTextContent(expected)
  })
})

describe('BorrowPage.css tokens', () => {
  it('uses only defined --space-N tokens', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const css = readFileSync(resolve(here, 'BorrowPage.css'), 'utf-8')
    const tokens = readFileSync(resolve(here, '../../../styles/tokens.css'), 'utf-8')
    const used = [...new Set([...css.matchAll(/var\((--space-\d+)\)/g)].map((m) => m[1]))]
    expect(used.length).toBeGreaterThan(0)
    used.forEach((v) => expect(tokens).toContain(v + ':'))
  })

  it('cards stretch to equal height and qty buttons are 44px touch targets', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const css = readFileSync(resolve(here, 'BorrowPage.css'), 'utf-8').replace(/\s+/g, ' ')
    expect(css).toMatch(/\.borrow-item-wrap > \.borrow-item \{[^}]*flex: 1/)
    expect(css).toMatch(/\.borrow-qty__btn \{[^}]*width: 44px[^}]*height: 44px/)
  })
})
