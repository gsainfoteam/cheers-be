# 공통 흐름: metrics 수집과 trace 전송

CRB-36 · src/instrumentation.ts · @gsainfoteam/nest-observability

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Interceptor as MetricsInterceptor
  participant App as cheers-be
  participant Prometheus
  participant Tempo

  Note over Client,Tempo: ── 기동 — node --import로 main보다 먼저 ──
  App ->> App: instrumentation.ts 실행
  alt OTEL_EXPORTER_OTLP_TRACES_ENDPOINT 있음 (K8s)
    App ->> App: initializeOpenTelemetry: 자동 계측 등록 · METRICS_PORT(기본 9090)에 /metrics 열기
    Note right of App: express · pg를 불러오기 전에 등록해야 계측이 걸림<br/>실패해도 로그만 남기고 기동 계속 (모니터링 때문에 서비스가 죽지 않게)
  else 없음 (로컬 · 테스트)
    App ->> App: 계측 없음, metrics 포트 안 열림
  end
  App ->> App: initializeMetrics(서비스 이름) · MetricsInterceptor 등록
  Note over Client,Tempo: ── 요청 처리 ──
  Client ->> Interceptor: API 요청 (인터셉터 전에 가드를 통과한 요청)
  Interceptor ->> App: 핸들러 실행
  App -->> Client: 응답
  Interceptor ->> Interceptor: http_requests_total · duration · in_flight 기록
  Note right of Interceptor: route 라벨은 경로 템플릿 (/cheers/sent/:id)<br/>가드에서 거부된 401 · 403은 인터셉터에 닿지 않아 집계되지 않음<br/>health 요청은 집계됨 (경로 제외 옵션 없음)
  App ->> App: pg 쿼리마다 db_queries_total · db_query_duration_seconds 기록 (pgTableMetrics)
  Note right of App: 라벨은 operation(select 등) · model(테이블 이름), 판별하지 못하면 other · unknown
  Note over Client,Tempo: ── metrics 수집 ──
  Prometheus ->> App: GET :9090/metrics (15초 간격, ServiceMonitor)
  App -->> Prometheus: Prometheus 형식 텍스트
  Note right of App: ingress에 연결되지 않은 포트라 외부에 노출되지 않음
  Note over Client,Tempo: ── trace 전송 ──
  App -) Tempo: OTLP HTTP로 span 묶음 전송 (HTTP · express · pg)
  Note right of App: 응답을 기다리지 않음. 전송 실패는 요청 처리에 영향 없음<br/>/health, /health/ready, /metrics 요청은 span을 만들지 않음<br/>SQL은 파라미터 자리표시자($1) 그대로 전송, 값은 포함되지 않음<br/>url.query와 클라이언트 IP는 포함됨 (보관 24시간)
```
