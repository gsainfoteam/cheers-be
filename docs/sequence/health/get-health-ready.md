# GET /health/ready

CRB-36 · 요청을 받을 수 있는지 확인 (readiness). DB 연결을 확인함

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client as Kubelet · Uptime Kuma
  participant Interceptor as HttpLoggingInterceptor
  participant Controller as HealthController
  participant Service as HealthService
  participant DatabaseService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Interceptor: GET /health/ready
  Note right of Client: 인증 없음. 응답에 버전 · 에러 상세를 넣지 않음
  Interceptor ->> Interceptor: health 경로는 요청 · 응답 로그를 남기지 않음
  Interceptor ->> Controller: ready()
  Controller ->> Service: isReady()
  Service ->> DatabaseService: ping(2000ms)
  DatabaseService ->> PostgreSQL: SELECT 1 (pool, query_timeout 2초)
  Note right of DatabaseService: drizzle을 거치지 않아 쿼리 로그가 남지 않음<br/>pool 대기는 query_timeout에 포함되지 않아 전체를 타이머로도 2초로 제한<br/>2초 #lt; probe timeoutSeconds 5초: probe가 끊기 전에 503으로 응답
  alt 2초 안에 성공
    PostgreSQL -->> DatabaseService: 1
    DatabaseService -->> Service: 성공
    opt 직전 확인이 실패였음
      Service ->> Service: log: 복구됨
    end
    Service -->> Controller: true
    Controller -->> Client: 200 { "result": "OK" }
  else 연결 실패 · 쿼리 오류 · 타임아웃 · pool이 2초 넘게 꽉 참
    DatabaseService -->> Service: 예외
    opt 직전 확인이 성공이었음
      Service ->> Service: warn: 실패 원인 (상태가 바뀔 때 한 번만)
    end
    Service -->> Controller: false
    Controller --x Client: 503 Service Unavailable
    Note right of Controller: 예외를 던지지 않고 상태 코드만 설정: AllExceptionsFilter의<br/>에러 로그 · 스택이 probe마다 (10초 간격) 쌓이지 않음<br/>응답은 다른 에러와 같은 { statusCode, message }, 원인은 넣지 않음
  end
```
