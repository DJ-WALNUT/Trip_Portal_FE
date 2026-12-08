const isSameNumber = (a, b) => {
  const x = Number(a)
  const y = Number(b)
  return x === y || (Number.isNaN(x) && Number.isNaN(y))
}

// 물품 이름 기준으로 수량 또는 카테고리가 바뀐 항목 이름을 모은다.
// 한쪽에만 있는 이름(추가·삭제)도 변경으로 본다.
export function getDirtyItemNames(original, current) {
  const originalByName = new Map(original.map((item) => [String(item.물품), item]))
  const currentByName = new Map(current.map((item) => [String(item.물품), item]))
  const dirty = new Set()

  for (const name of new Set([...originalByName.keys(), ...currentByName.keys()])) {
    const before = originalByName.get(name)
    const after = currentByName.get(name)
    if (!before || !after) {
      dirty.add(name)
    } else if (
      !isSameNumber(before.재고현황, after.재고현황) ||
      before.카테고리 !== after.카테고리 ||
      getMaxQty(before) !== getMaxQty(after)
    ) {
      dirty.add(name)
    }
  }
  return dirty
}

// 한 번 신청에 담을 수 있는 최대 개수. 비었거나 1 미만이면 1(기존 동작).
export function getMaxQty(item) {
  const n = Math.floor(Number(item?.최대수량))
  return Number.isFinite(n) && n >= 1 ? n : 1
}

// 실제로 고를 수 있는 상한: 최대수량과 남은 재고 중 작은 값.
export function getQtyLimit(item) {
  const stock = Math.floor(Number(item?.재고현황))
  return Math.max(0, Math.min(getMaxQty(item), Number.isFinite(stock) ? stock : 0))
}

// 화면 표시용: 2개 이상이면 '볼펜 ×3', 1개면 이름만.
export const formatCartItem = (name, qty) => (qty > 1 ? `${name} ×${qty}` : name)

// 저장 요청용: 원본과 비교해 바뀐 물품의 바뀐 칸만 모은다.
// (바뀌지 않은 재고까지 보내면 그사이 들어온 대여 차감을 덮어쓴다)
export function getStockChanges(original, current) {
  const originalByName = new Map(original.map((item) => [String(item.물품), item]))
  const changes = []
  for (const after of current) {
    const before = originalByName.get(String(after.물품))
    if (!before) continue
    const change = {}
    if (!isSameNumber(before.재고현황, after.재고현황)) change.재고현황 = after.재고현황
    if (before.카테고리 !== after.카테고리) change.카테고리 = after.카테고리
    if (getMaxQty(before) !== getMaxQty(after)) change.최대수량 = after.최대수량
    if (Object.keys(change).length > 0) changes.push({ 물품: after.물품, ...change })
  }
  return changes
}
