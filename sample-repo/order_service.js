// 주문 도메인 서비스 (데모용 샘플 BE 소스).
// Symlesstalk 에이전트는 이 파일을 read-only로 읽어 원인 후보를 찾는다.

const ORDERS = [
  { id: 1, status: 'paid', amount: 12000 },
  { id: 2, status: 'shipped', amount: 8000 },
  { id: 3, status: 'paid', amount: 30000 },
];

// status로 주문을 필터링해 요약을 돌려준다.
export function fetchOrders(status) {
  const filtered = ORDERS.filter((o) => o.status === status);

  // BUG: status가 빈 문자열/미지원 값이면 filtered 가 0건인데,
  // 아래에서 첫 항목을 무조건 참조해 TypeError 가 난다.
  // (예: GET /api/orders?status=  → filtered = [] → filtered[0] === undefined)
  const firstId = filtered[0].id;

  return {
    count: filtered.length,
    firstId,
    orders: filtered,
  };
}
