// Symlesstalk 서버가 이 샘플 BE를 실제로 import해 실행하기 위한 타입 선언.
// (런타임은 order_service.js — 의도된 버그 포함. 에이전트가 읽는 코드 == 실행 코드)
export interface OrdersResult {
  count: number;
  firstId: number;
  orders: { id: number; status: string; amount: number }[];
}
export function fetchOrders(status: string): OrdersResult;
