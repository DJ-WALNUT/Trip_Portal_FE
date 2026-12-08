import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import dayjs from '../../../lib/dayjs';
import { Spinner, EmptyState } from '@/components/ui';
import { useSiteInfo } from '@/context/SiteInfoContext';
import { getQtyLimit } from '@/lib/stock';
import StepIndicator from './StepIndicator';
import BorrowItemStep from './BorrowItemStep';
import BorrowFormStep from './BorrowFormStep';
import './BorrowPage.css'; // 스타일 파일

function BorrowPage() {
  const navigate = useNavigate();
  const { info, refresh } = useSiteInfo();
  const rentalEnabled = info['rental.enabled'];
  const returnDays = info['rental.return_days'];

  // --- 상태 관리 (State) ---
  const [items, setItems] = useState([]); // 전체 물품 리스트
  const [loading, setLoading] = useState(true); // 로딩 상태
  const [selectedCategory, setSelectedCategory] = useState('전체'); // 현재 탭
  const [searchTerm, setSearchTerm] = useState(''); // [추가] 검색어 상태
  const [cart, setCart] = useState(new Map()); // 장바구니: 물품 이름 → 수량
  const [step, setStep] = useState(1); // 1: 물품 선택, 2: 정보 입력
  const [submitting, setSubmitting] = useState(false); // 신청 중 (중복 제출 방지)
  const submittingRef = useRef(false);

  // 사용자 입력 폼 상태
  const [formData, setFormData] = useState({
    name: '',
    student_id: '',
    department: '',
    phone: ''
  });

  // 기존 departments 변수는 삭제하거나 빈 배열로 초기화
  const [departments, setDepartments] = useState([]);

  // --- 1. 데이터 가져오기 (API 연동) ---
  useEffect(() => {
    if (!rentalEnabled) return;
    axios.get('/api/items') // Proxy 덕분에 http://192.168.0.50:5050/api/items 로 요청됨
      .then(response => {
        if(response.data.status === 'success') {
          setItems(response.data.data);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error("데이터 로드 실패:", err);
        alert("물품 목록을 불러오는데 실패했습니다.");
        setLoading(false);
      });

      // [추가됨] 학과 목록 가져오기
      axios.get('/api/departments')
      .then(response => {
        if(response.data.status === 'success') {
          setDepartments(response.data.data);
        }
      })
      .catch(err => console.error("학과 로드 실패:", err));
  }, [rentalEnabled]);

  // 2단계에서만 브라우저 뒤로가기(popstate)를 1단계 복귀로 처리한다
  useEffect(() => {
    if (step !== 2) return undefined;
    const onPop = () => setStep(1);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);

  const goToForm = () => {
    setStep(2);
    window.history.pushState({ borrowStep: 2 }, '');
    window.scrollTo(0, 0);
  };
  const goBack = () => window.history.back();

  // --- 2. 카테고리 처리 ---
  const categories = ['전체', ...new Set(items.map(item => item['카테고리']))];

  // [수정] 검색어와 카테고리를 동시에 고려한 필터링 + 재고 유무로 분리
  // (재고 있는 물품을 먼저, 재고 없는 물품은 아래 '재고 없음' 묶음으로 표시)
  const { inStockItems, outOfStockItems } = useMemo(() => {
    const filtered = items.filter(item => {
      const matchesCategory = selectedCategory === '전체' || item['카테고리'] === selectedCategory;
      const matchesSearch = item['물품'].toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesSearch;
    });
    return {
      inStockItems: filtered.filter(item => Number(item['재고현황']) > 0),
      outOfStockItems: filtered.filter(item => Number(item['재고현황']) <= 0),
    };
  }, [items, selectedCategory, searchTerm]);

  // --- 3. 핸들러 함수들 ---

  // 물품 클릭 시 장바구니 토글
  const toggleItem = (item) => {
    const itemName = item['물품'];
    if (getQtyLimit(item) <= 0) return; // 재고 없으면 클릭 불가

    const newCart = new Map(cart);
    if (newCart.has(itemName)) {
      newCart.delete(itemName); // 이미 있으면 제거
    } else {
      newCart.set(itemName, 1); // 없으면 1개로 추가
    }
    setCart(newCart);
  };

  // 수량 변경 (0 이하면 선택 해제, 상한은 최대수량과 재고 중 작은 값)
  const changeQty = (item, qty) => {
    const itemName = item['물품'];
    const newCart = new Map(cart);
    if (qty <= 0) newCart.delete(itemName);
    else newCart.set(itemName, Math.min(qty, getQtyLimit(item)));
    setCart(newCart);
  };

  // 신청 실패(최대수량 변경·재고 부족 등) 후 최신 물품 정보로 장바구니 수량을 맞춘다
  const reloadItemsAndClampCart = async () => {
    try {
      const res = await axios.get('/api/items');
      if (res.data.status !== 'success') return;
      const latest = res.data.data;
      setItems(latest);
      const byName = new Map(latest.map((item) => [item['물품'], item]));
      setCart((prev) => {
        const next = new Map();
        prev.forEach((qty, name) => {
          const item = byName.get(name);
          const limit = item ? getQtyLimit(item) : 0;
          if (limit > 0) next.set(name, Math.min(qty, limit));
        });
        return next;
      });
    } catch (err) {
      console.error("물품 목록 갱신 실패:", err);
    }
  };

  // 입력 폼 변경 핸들러
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  // 제출 핸들러
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (cart.size === 0) {
      alert("물품을 최소 1개 이상 선택해주세요!");
      return;
    }

    const payload = {
      ...formData,
      selected_items: Array.from(cart, ([name, qty]) => ({ name, qty }))
    };

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const response = await axios.post('/api/borrow', payload);

      if (response.data.status === 'success') {
        // 1. 한국 시간 기준 오늘(신청일)
        const todayKST = dayjs().tz().startOf('day');
        // 2. 한국 시간 기준 반납 기간 뒤(반납 예정일)
        const returnDayKST = todayKST.add(returnDays, 'day');
        // 3. 날짜 포맷 함수 (YYYY-MM-DD)
        const formatDate = (dObj) => dObj.format('YYYY-MM-DD');

        // --- 성공 페이지로 데이터 들고 이동! ---
        navigate('/success', {
          state: {
            items: Array.from(cart, ([name, qty]) => ({ name, qty })),
            date: formatDate(todayKST),      // 오늘 날짜
            returnDate: formatDate(returnDayKST) // 반납 예정일
          },
          replace: true
        });

      } else {
        alert("실패: " + response.data.message);
        await reloadItemsAndClampCart();
      }
    } catch (error) {
      console.error("신청 에러:", error);
      if (error?.response?.status === 403 && error.response.data?.message) {
        alert(error.response.data.message);
        refresh();
      } else {
        alert("서버 통신 중 오류가 발생했습니다.");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!rentalEnabled) return <div className="borrow-page"><EmptyState title="현재 대여 신청을 받지 않습니다." /></div>;

  if (loading) return <div className="borrow-page"><Spinner /></div>;

  return (
    <div className="borrow-page">
      <h1 className="borrow-title">물품 대여</h1>
      <StepIndicator current={step} />
      <div className="borrow-body">
        {step === 1 ? (
          <BorrowItemStep
            categories={categories}
            selectedCategory={selectedCategory}
            onCategory={setSelectedCategory}
            searchTerm={searchTerm}
            onSearch={setSearchTerm}
            items={inStockItems}
            outOfStockItems={outOfStockItems}
            cart={cart}
            onToggle={toggleItem}
            onQtyChange={changeQty}
            onNext={goToForm}
          />
        ) : (
          <BorrowFormStep
            cart={cart}
            departments={departments}
            formData={formData}
            onChange={handleInputChange}
            onBack={goBack}
            onEditItems={goBack}
            onSubmit={handleSubmit}
            submitting={submitting}
          />
        )}
      </div>
    </div>
  );
}

export default BorrowPage;
