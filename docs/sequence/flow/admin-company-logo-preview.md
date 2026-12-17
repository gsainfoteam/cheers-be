# 공통 흐름: 어드민 회사 로고 수정 후 사원증 미리보기

CRB-89 · admin/ 회사 탭에서 실제 프론트엔드 사원증(EmployeeBadge)과 같은 모양으로 로고를 확인. 새 API 없음

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Operator
  participant Admin as admin/ (브라우저)<br/>CompaniesPage
  participant Preview as CompanyBadgePreview<br/>(admin/ 컴포넌트)
  participant Api as AdminCompanyController
  participant S3

  Note over Operator,S3: ── 로고 수정 (기존 흐름, 바뀌지 않음) ──
  Operator ->> Admin: 회사 행의 [로고] 버튼으로 파일 선택
  Admin ->> Api: POST /api/manager/v1/company/logo/upload-url
  Note over Admin,Api: ref: manager/post-company-logo-upload-url.md
  Admin ->> S3: PUT #lt;presigned url#gt; (파일)
  Admin ->> Api: PUT /api/manager/v1/company/{pk}/logo { key }
  Note over Admin,Api: ref: manager/put-company-pk-logo.md
  Admin ->> Api: GET /api/manager/v1/company?page=#lt;page#gt;
  Note over Admin,Api: ref: manager/get-company.md
  Api -->> Admin: items[].logo_url (presigned GET URL)
  Note right of Admin: logo_url 은 프론트엔드의 company_logo_url 과 같은 키<br/>(company_alias.logo_key)를 FileService.getPresignedUrls 로 만든 값.<br/>같은 이미지를 가리킨다
  Note over Operator,S3: ── 미리보기 (새 흐름, 화면 안에서만) ──
  Operator ->> Admin: 회사 행의 [미리보기] 버튼
  Admin ->> Preview: 열기 (company.name, company.logo_url)
  Note right of Preview: API 호출 없음. 목록에 이미 있는 값만 쓴다.<br/>사원증 값 = 프론트엔드 badgeDataOf() 와 같은 규칙:<br/>- companyLogo: company.logo_url (null → 고양이)<br/>- company: company.name<br/>- department · nickname · job · hashtags: 고정 더미 현업자<br/>(예: "플랫폼개발팀" · "미리보기선배" · "백엔드<br/>개발자" · #35#59;전기전자  #35#59;3년차)<br/>- hashtags 는 #35#59; 을 붙여 두 칸 간격으로 이음 (hashtagText)
  Preview ->> Preview: 같은 카드를 두 폭으로 그림<br/>모바일 목록 170.5px · 데스크톱 목록 288px<br/>(카드 폭 220px 기준으로 글자 크기 두 벌)
  alt logo_url 있음
    Preview ->> S3: GET #lt;logo_url#gt;
    alt 이미지 받음
      S3 -->> Preview: 이미지
      Preview -->> Operator: 로고가 든 사원증 (69.858×24.865 칸, object-fit: contain)
    else 받지 못함 (presigned URL 만료 등)
      S3 --x Preview: 403 / 네트워크 오류
      Preview -->> Operator: 프론트엔드와 같이 고양이로 대체 +<br/>"로고를 불러오지 못함, 목록을 새로고침" 안내
    end
  else logo_url 없음
    Preview -->> Operator: 고양이가 든 사원증 (프론트엔드와 같음)
  end
  Operator ->> Preview: 닫기
  Note over Admin,Preview: 사원증 마크업 · 수치는 cheers-fe src/components/employee-badge.tsx 를<br/>Tailwind 없이 CSS 로 옮긴 것. 프론트엔드 카드가 바뀌면 같이 고친다.<br/>자산(고양이 · 띠 · 그림자 SVG, 3D 고양이 128px WebP)은 같은 것을 admin/src/assets/badge/ 에 복사해 쓴다.<br/>글꼴(Noto Sans KR, Geist, Geist Mono)은 불러오지 않아 시스템 글꼴로 그려진다 (글자 모양만 조금 다름)
```
