// 모의 API: 클라이언트 보고(계약 client-reports.md). 받기만 하고 언제나 204, 본문 없음.
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 클라이언트 보고). 항목 하나에 한 줄로 쓴다:
// - POST /client-reports는 본문을 읽지 않고 204(콘솔에 찍지 않는다). (#193)
import { http, HttpResponse } from 'msw';
import { apiUrl } from './apiUrl';

export const reportHandlers = [http.post(apiUrl('/client-reports'), () => new HttpResponse(null, { status: 204 }))];
