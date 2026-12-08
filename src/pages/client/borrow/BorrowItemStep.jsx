import { useRef } from 'react'
import { Search, Check, Minus, Plus } from 'lucide-react'
import { getMaxQty, getQtyLimit } from '@/lib/stock'
import { Button, BottomBar } from '@/components/ui'

function BorrowItemStep({ categories, selectedCategory, onCategory, searchTerm, onSearch, items, outOfStockItems = [], cart, onToggle, onQtyChange, onNext }) {
  const cardRefs = useRef(new Map())

  const decrease = (item, qty) => {
    onQtyChange(item, qty - 1)
    // 1에서 줄이면 수량 조절이 사라지므로 포커스를 카드로 돌려준다
    if (qty - 1 <= 0) cardRefs.current.get(item['물품'])?.focus()
  }

  const renderItem = (item) => {
    const name = item['물품']
    const selected = cart.has(name)
    const out = Number(item['재고현황']) <= 0
    const maxQty = getMaxQty(item)
    const qty = cart.get(name) ?? 0
    const limit = getQtyLimit(item)
    return (
      <div key={name} className="borrow-item-wrap">
        <button
          ref={(el) => { if (el) cardRefs.current.set(name, el); else cardRefs.current.delete(name) }}
          type="button"
          className={`borrow-item${selected ? ' borrow-item--selected' : ''}${out ? ' borrow-item--out' : ''}`}
          aria-pressed={selected}
          aria-disabled={out}
          onClick={() => onToggle(item)}
        >
          <span className="borrow-item__name">{name}</span>
          <span className="borrow-item__stock">남은 수량: {out ? '품절' : item['재고현황'] + '개'}</span>
          {maxQty > 1 && <span className="borrow-item__max">최대 {maxQty}개</span>}
          {selected && <span className="borrow-item__check" aria-hidden="true"><Check size={16} /></span>}
        </button>
        {/* 카드 버튼 안에 버튼을 넣을 수 없어 수량 조절은 형제 요소로 둔다 */}
        {selected && limit > 1 && (
          <div className="borrow-qty" role="group" aria-label={`${name} 수량`}>
            <button type="button" className="borrow-qty__btn" aria-label={`${name} 수량 줄이기`}
              onClick={() => decrease(item, qty)}>
              <Minus size={16} aria-hidden="true" />
            </button>
            <span className="borrow-qty__value" aria-hidden="true">{qty}</span>
            <span className="ui-sr-only" aria-live="polite">{`${name} ${qty}개`}</span>
            {/* disabled 대신 aria-disabled: 상한에 닿아도 포커스를 잃지 않게 */}
            <button type="button" className="borrow-qty__btn" aria-label={`${name} 수량 늘리기`}
              aria-disabled={qty >= limit} onClick={() => { if (qty < limit) onQtyChange(item, qty + 1) }}>
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    )
  }

  const totalQty = Array.from(cart.values()).reduce((sum, n) => sum + n, 0)

  return (
    <>
      <p className="borrow-lead">원하는 물품을 선택(클릭)한 후 다음으로 넘어가세요.</p>

      <div className="borrow-search">
        <Search className="borrow-search__icon" size={18} aria-hidden="true" />
        <input
          type="text"
          className="borrow-search__input"
          placeholder="빌리고 싶은 물품명을 검색하세요..."
          aria-label="물품 검색"
          value={searchTerm}
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>

      <div className="borrow-tabs">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={selectedCategory === cat ? 'borrow-tab borrow-tab--active' : 'borrow-tab'}
            aria-pressed={selectedCategory === cat}
            onClick={() => onCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {items.length + outOfStockItems.length === 0 ? (
        <div className="borrow-empty">검색 결과가 없습니다.</div>
      ) : (
        <>
          {items.length > 0 && (
            <div className="borrow-items">{items.map(renderItem)}</div>
          )}

          {/* 재고 없는 물품: 선택 불가이므로 아래에 따로 모아서 표시 */}
          {outOfStockItems.length > 0 && (
            <section className="borrow-out" aria-labelledby="borrow-out-title">
              <h2 id="borrow-out-title" className="borrow-out__title">
                재고 없음 <span className="borrow-out__count">{outOfStockItems.length}</span>
              </h2>
              <div className="borrow-items">{outOfStockItems.map(renderItem)}</div>
            </section>
          )}
        </>
      )}

      <BottomBar>
        <span className="borrow-count" aria-live="polite">{totalQty}개 선택됨</span>
        <Button type="button" disabled={cart.size === 0} onClick={onNext}>다음 →</Button>
      </BottomBar>
    </>
  )
}

export default BorrowItemStep
