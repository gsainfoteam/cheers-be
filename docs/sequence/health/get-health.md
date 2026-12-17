# GET /health

CRB-36 · 프로세스 생존 확인 (liveness). 의존성을 확인하지 않음

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client as Kubelet · Client
  participant Interceptor as HttpLoggingInterceptor
  participant Controller as HealthController

  Client ->> Interceptor: GET /health
  Note right of Client: 인증 없음. 응답에 버전 · 에러 상세를 넣지 않음
  Interceptor ->> Interceptor: health 경로는 요청 · 응답 로그를 남기지 않음
  Interceptor ->> Controller: live()
  Controller -->> Client: 200 { "result": "OK" }
  Note over Client,Controller: DB를 조회하지 않음: DB 장애는 재시작으로 풀리지 않고, 재시작이 겹치면 복구만 늦어짐<br/>공용 chart의 liveness probe는 timeoutSeconds를 넘기지 않아 K8s 기본값 1초가 적용되므로 빠르게 응답해야 함<br/>이 요청에 응답하지 못하면 (이벤트 루프 멈춤 등) 60초 간격 5회 실패 후 K8s가 재시작
```
