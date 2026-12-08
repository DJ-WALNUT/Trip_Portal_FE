# 물품 여러 개 대여 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자가 `최대수량`을 지정한 품목만 한 번의 신청에서 1~N개를 빌릴 수 있게 한다.

**Architecture:** 재고 엑셀에 `최대수량` 컬럼을 추가하고, 대여 기록 `대여물품`을 `"볼펜 x3, 우산"` 형식으로 저장한다. 서버의 파싱/포맷 헬퍼 하나를 신청·거절·반납이 공유한다. 프론트는 장바구니를 `Map<name, qty>`로 바꾸고 수량 조절 UI를 붙인다.

**Tech Stack:** Flask + pandas(엑셀), pytest / React + Vite, vitest + Testing Library

**Spec:** `Trip_Portal_FE/docs/superpowers/specs/2026-12-08-multi-quantity-rental-design.md`

## Global Constraints

- 저장소가 git이 아니므로 커밋 단계 없음. 각 Task 끝에서 테스트 통과만 확인.
- 서버 테스트: `cd Trip_Portal_BE && python -m pytest -q` / 프론트 테스트: `cd Trip_Portal_FE && npx vitest run`
- `최대수량`이 비어 있음/숫자 아님/1 이하 → 1 (= 기존 동작).
- 기록 형식: 항목은 `", "`로 연결, 수량 ≥2면 `"이름 xN"`, 수량 1이면 이름만. 파싱 정규식 `^(.*) x(\d+)$`.
- 한도는 신청 1건 기준. 부분 반납 없음(반납 시 기록된 수량 전부 복구).
- 승인/반납/로그/조회 관리자 화면은 변경하지 않는다.

## Review Focus

1. 같은 물품이 `selected_items`에 두 번 들어옴(`["볼펜", {"name":"볼펜","qty":5}]`) → 합산한 뒤 한도를 검사해야 한다(우회 금지). → Task 2 테스트
2. qty가 0·음수·소수·문자열·bool → `fail`을 반환하고 재고와 기록은 그대로. → Task 2 테스트
3. 두 번째 물품에서 검증이 실패 → 첫 번째 물품의 재고도 차감되면 안 된다(전부 성공 아니면 전부 취소). → Task 2 테스트
4. 수량 표시가 없는 예전 기록(`"우산"`)을 거절·반납 → 재고 1 복구. → Task 2 테스트
5. 장바구니에 담아 둔 사이 관리자가 최대수량을 줄임 → 서버가 거부하고 메시지를 그대로 alert. → Task 2 테스트(서버 검증으로 보장)

---

### Task 1: 서버 헬퍼 (파싱·포맷·최대수량 정규화)

**Files:**
- Modify: `Trip_Portal_BE/app.py` (헬퍼 함수 영역, `load_stock` 76-82행)
- Create: `Trip_Portal_BE/tests/test_rental_quantity.py`

**Interfaces:**
- Produces: `parse_items(items_str: str) -> list[tuple[str, int]]`, `format_items(pairs: list[tuple[str, int]]) -> str`, `load_stock()`가 항상 int형 `최대수량` 컬럼(최소 1)을 포함.

- [ ] **Step 1: 실패하는 테스트 작성** (`app_ctx` 픽스처 사용, `import app as m`)

```python
def test_parse_items(app_ctx):
    import app as m
    assert m.parse_items('볼펜 x3, 우산') == [('볼펜', 3), ('우산', 1)]
    assert m.parse_items('우산') == [('우산', 1)]
    assert m.parse_items('') == []

def test_format_items(app_ctx):
    import app as m
    assert m.format_items([('볼펜', 3), ('우산', 1)]) == '볼펜 x3, 우산'

def test_load_stock_max_qty(app_ctx):
    import app as m, pandas as pd
    pd.DataFrame([{'물품': '우산', '재고현황': 5, '카테고리': '생활'}]).to_excel(m.STOCK_FILE, index=False)
    assert m.load_stock().loc[0, '최대수량'] == 1          # 컬럼 없음 → 1
    pd.DataFrame([{'물품': '볼펜', '재고현황': 9, '카테고리': '문구', '최대수량': 5},
                  {'물품': '가위', '재고현황': 9, '카테고리': '문구', '최대수량': 'abc'},
                  {'물품': '풀', '재고현황': 9, '카테고리': '문구', '최대수량': 0}]).to_excel(m.STOCK_FILE, index=False)
    assert m.load_stock()['최대수량'].tolist() == [5, 1, 1]
```

- [ ] **Step 2: 실행해서 실패 확인** — `python -m pytest tests/test_rental_quantity.py -q` → `AttributeError: parse_items`
- [ ] **Step 3: 구현** — `parse_items`/`format_items`는 위 상수 규칙대로. `load_stock`: 컬럼이 없으면 추가하고 `pd.to_numeric(..., errors='coerce').fillna(1).astype(int).clip(lower=1)`. 파일이 없을 때의 빈 DataFrame 컬럼에도 `최대수량` 포함.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 전체 `python -m pytest -q` PASS.

### Task 2: 서버 엔드포인트 수량 처리

**Files:**
- Modify: `Trip_Portal_BE/app.py` — `add_stock_item`(210-225), `borrow_item`(264-299), `reject_request`, `return_item`
- Test: `Trip_Portal_BE/tests/test_rental_quantity.py`

**Interfaces:**
- Consumes: Task 1 헬퍼.
- Produces: `POST /api/borrow`의 `selected_items` 원소 = `str`(qty 1) 또는 `{"name": str, "qty": int}`. `POST /api/admin/stock/add`의 선택 필드 `max_qty`.

- [ ] **Step 1: 실패하는 테스트 작성** — 파일 내 픽스처 `stock`: `data_files` 위에 재고를 `[우산 5/생활/1, 볼펜 10/문구/5, 핫팩 10/일회용품/10]`으로 덮어씀. `BORROW` 기본 신청자 정보는 `test_rental_rules.py`와 동일. 테스트:
  - `test_borrow_with_qty`: `[{'name':'볼펜','qty':3}, '우산']` → success, 볼펜 재고 7, 우산 4, 기록 `대여물품 == '볼펜 x3, 우산'`.
  - `test_borrow_over_max_rejected`: 볼펜 qty 6 → `status == 'fail'`, 메시지에 `'최대 5개'` 포함, 재고 10 유지, 기록 0행.
  - `test_borrow_over_stock_rejected`: 핫팩 qty 10 성공 후 핫팩 qty 1 → fail(`'재고가 부족'`).
  - `test_borrow_qty_on_max1_item_rejected`: 우산 qty 2 → fail.
  - `test_borrow_duplicate_entries_summed`: `['볼펜', {'name':'볼펜','qty':5}]` → fail(합계 6 > 5).
  - `test_borrow_invalid_qty` (parametrize `0, -1, 1.5, '3', True`) → fail, 재고 불변.
  - `test_borrow_atomic`: `[{'name':'볼펜','qty':2}, {'name':'우산','qty':9}]` → fail, 볼펜 재고 10 유지.
  - `test_reject_restores_qty`: 볼펜 x3 신청 → 관리자 로그인 → `/api/admin/reject` id 0 → 볼펜 10.
  - `test_return_restores_qty`: 볼펜 x3 신청 → approve(handler 'a') → return → 볼펜 10.
  - `test_return_legacy_log`: 기록 `'우산'`(미반납) 직접 작성, 재고 우산 4 → return → 5.
  - `test_stock_add_max_qty`: master 로그인, `/api/admin/stock/add` `{'name':'가위','count':3,'category':'문구','max_qty':4}` → `load_stock()`에서 가위 `최대수량 == 4`; `max_qty` 생략 시 1.
- [ ] **Step 2: 실패 확인** — `python -m pytest tests/test_rental_quantity.py -q`
- [ ] **Step 3: 구현**
  - `borrow_item`: 요청 항목을 `{name: qty}`로 정규화(문자열 → 1, 객체 → `qty`; `qty`는 `type(qty) is int and qty >= 1`이 아니면 `fail` "수량이 올바르지 않습니다."). 같은 이름은 합산. 모든 항목을 먼저 검증한 뒤 차감·저장. 메시지: 없음 `f'{name} 없는 물품입니다.'`(기존), 한도 초과 `f'{name}은(는) 최대 {max}개까지 신청할 수 있습니다.'`, 재고 `f'{name} 재고가 부족합니다.'`(기존). 기록은 `format_items`로 작성(요청 순서 유지).
  - `reject_request`/`return_item`: `items_str.split(', ')` 대신 `parse_items`를 쓰고 `+= qty`로 복구. 반납의 일회용품·`-1` 예외 규칙은 그대로.
  - `approve_request`: `parse_items`의 이름으로 일회용품을 판정(`x3`이 붙은 이름으로는 재고를 찾지 못하는 문제 해결).
  - `add_stock_item`: `max_qty`를 int로 바꾸고, 실패하거나 1 미만이면 1로 저장.
- [ ] **Step 4: 통과 확인** — `python -m pytest -q` 전체 PASS(기존 `test_rental_rules.py` 포함).

### Task 3: 프론트 재고 헬퍼

**Files:**
- Modify: `Trip_Portal_FE/src/lib/stock.js`, `Trip_Portal_FE/src/lib/stock.test.js`

**Interfaces:**
- Produces: `getMaxQty(item) -> number`(≥1 정수), `getQtyLimit(item) -> number`(`min(getMaxQty(item), Number(재고현황))`, 최소 0). `getDirtyItemNames`가 `최대수량` 변경도 감지.

- [ ] **Step 1: 테스트 추가** — `getMaxQty({최대수량: 5}) === 5`, `getMaxQty({}) === 1`, `getMaxQty({최대수량: ''}) === 1`, `getMaxQty({최대수량: '3'}) === 3`; `getQtyLimit({최대수량: 5, 재고현황: 2}) === 2`; `getDirtyItemNames(base, [{...base[0], 최대수량: 3}]).has('우산') === true`, 기존 `base`에 최대수량이 없고 current가 `1`이면 변경 없음(`isSameNumber`가 아니라 `getMaxQty`로 비교).
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/stock.test.js`
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**

### Task 4: 대여 신청 화면 (장바구니 수량)

**Files:**
- Modify: `src/pages/client/borrow/BorrowPage.jsx`, `BorrowItemStep.jsx`, `BorrowFormStep.jsx`, `SuccessPage.jsx`, `BorrowPage.css`
- Test: `src/pages/client/borrow/BorrowPage.test.jsx`, `SuccessPage.test.jsx`

**Interfaces:**
- Consumes: Task 3 `getMaxQty`, `getQtyLimit`. Task 2 API 형식.
- Produces: `cart: Map<string, number>`. `BorrowItemStep` props `onToggle(item)`, `onQtyChange(name, qty)`(qty 0이면 해제). 성공 페이지 `location.state.items: Array<{name, qty}>`.

- [ ] **Step 1: 테스트 수정·추가** (기존 mock에 `볼펜 재고 10, 최대수량 5` 항목 추가)
  - 기존 제출 테스트의 기대 payload를 `selected_items: [{ name: '우산', qty: 1 }]`로 변경.
  - 볼펜 선택 → `'볼펜 수량 늘리기'` 버튼 2회 클릭 → `'3개 선택됨'` 표시; 이어서 우산 선택 → `'4개 선택됨'`.
  - `+`를 계속 눌러도 5에서 멈추고 버튼이 disabled.
  - 수량 1에서 `'볼펜 수량 줄이기'` 클릭 → 선택 해제, `'0개 선택됨'`.
  - 최대수량 1인 우산에는 수량 버튼이 없다(`queryByRole('button', {name: '우산 수량 늘리기'})`가 null).
  - 볼펜 카드에 `'최대 5개'` 텍스트.
  - 볼펜 x3으로 제출 → payload `[{ name: '볼펜', qty: 3 }]`, 2단계 태그에 `'볼펜 ×3'`.
  - SuccessPage: state `items: [{name:'볼펜',qty:3},{name:'우산',qty:1}]` → `'볼펜 ×3'`, `'우산'` 표시.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/pages/client/borrow`
- [ ] **Step 3: 구현**
  - 카드 `<button>` 안에 버튼을 넣을 수 없으므로 카드를 `<div className="borrow-item">`로 감싸고, 기존 선택 버튼과 수량 조절(`−` / 숫자 / `+`, aria-label `"{이름} 수량 줄이기/늘리기"`)을 형제 요소로 둔다. 조절은 선택됐고 `getMaxQty(item) > 1`일 때만 표시. `+`는 `getQtyLimit(item)`에서 disabled. "최대 N개" 표시는 `getMaxQty > 1`일 때 항상.
  - 하단 카운트는 Map 값의 합. 다음 버튼 disabled 조건은 `cart.size === 0`.
  - 표시 형식은 qty ≥2면 `"이름 ×N"`, 1이면 이름만(2단계 태그, 성공 페이지 공통; 작은 함수로 공유해도 좋음).
- [ ] **Step 4: 통과 확인** — `npx vitest run` 전체 PASS.

### Task 5: 관리자 재고 페이지 최대수량

**Files:**
- Modify: `src/pages/admin/borrow/AdminStockPage.jsx`
- Test: `src/pages/admin/borrow/AdminStockPage.test.jsx`

**Interfaces:**
- Consumes: Task 3 `getDirtyItemNames`, Task 2 `max_qty` 필드.

- [ ] **Step 1: 테스트 추가**
  - 테이블에 `'{이름} 최대수량'` aria-label 숫자 입력이 있고, 값을 바꾸면 '수정됨' 배지가 붙는다. 전체 저장 시 `stock/update` payload 항목의 `최대수량`이 바뀐 값.
  - master 추가 폼에 `'최대수량'` 필드(선택, placeholder `"1"`). 제출 payload에 `max_qty` 포함.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/pages/admin/borrow/AdminStockPage.test.jsx`
- [ ] **Step 3: 구현** — 컬럼 `{ key: 'maxQty', header: '최대수량' }`(`min=1` 숫자 입력)을 재고 컬럼 옆에 추가. `handleStockChange`를 필드명을 받도록 일반화. `newItem` 초기값에 `max_qty: 1`.
- [ ] **Step 4: 통과 확인** — `npx vitest run` 전체 PASS, `npx eslint src` 오류 없음.
