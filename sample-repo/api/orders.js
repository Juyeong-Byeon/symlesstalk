// 주문 API 라우트 핸들러 (데모용 샘플 BE 소스).
// 경로: GET /api/orders?status=<status>
import { fetchOrders } from '../order_service.js';

// GET /api/orders  — status 쿼리로 주문 목록/요약을 반환
export function ordersHandler(req, res) {
  const status = req.query.status ?? '';
  const result = fetchOrders(status); // status 빈 값이면 여기서 예외 전파
  res.json(result);
}
