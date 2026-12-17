# 스케줄러: S3 고아 파일 정리

CRB-41 · src/file/orphan-file.scheduler.ts · 매주 일요일 04:30 (Asia/Seoul, 탈퇴 스케줄러 04:00 뒤)\nCRB-68 · company-logo/ 추가

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  participant Scheduler as OrphanFileScheduler
  participant Service as OrphanFileService
  participant FileService
  participant GraduatedRepository
  participant AttachmentRepository as StudentProfileAttachmentRepository
  participant CompanyRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3
  participant Slack

  Scheduler ->> Service: cleanup()
  Service ->> Service: cutoff = now - 24시간<br/>deleteEnabled = S3_ORPHAN_DELETE_ENABLED === "true" (기본 false: 로그만)<br/>maxDeletes = S3_ORPHAN_MAX_DELETES (기본 1000)<br/>maxRatio = S3_ORPHAN_MAX_RATIO (기본 0.5)
  Note right of Service: 허용한 prefix만 처리: business-card/ · attachment/ · company-logo/.<br/>Record#lt;FileDirectory, 참조 조회 함수#gt;라 새 디렉터리를 추가하면 조회 함수 없이는 컴파일되지 않음.<br/>tmp/는 건드리지 않음 (버킷 lifecycle 1일). ListObjects의 Prefix는 앞에서부터 일치하므로<br/>attachment/는 tmp/attachment/를 포함하지 않음
  loop prefix마다 (business-card/, attachment/, company-logo/)
    loop IsTruncated인 동안 (ContinuationToken)
      Service ->> FileService: listFiles(prefix, token)
      FileService ->> S3: ListObjectsV2 (최대 1000개)
      alt 목록 조회 실패
        S3 -->> FileService: 오류
        FileService --x Service: 예외
        Note over Service: 지우기 전 단계라 삭제 없이 실행 중단 → 로그, 다음 주 재시도
      end
      S3 -->> FileService: { key, lastModified }[], nextToken
      FileService -->> Service: 페이지
      Service ->> Service: lastModified #lt;= cutoff 인 key만 남김
      Note right of Service: confirmUpload의 CopyObject가 LastModified를 복사 시각으로 새로 쓰므로,<br/>확정 직후 DB 저장 전인 파일은 24시간 동안 대상이 아님.<br/>LastModified가 없으면 대상에서 뺌
      opt 오래된 key가 있음
        alt prefix = business-card/
          Service ->> GraduatedRepository: findExistingBusinessCardKeys(keys)
          GraduatedRepository ->> PostgreSQL: SELECT business_card_key FROM graduated<br/>WHERE business_card_key IN (keys)
        else prefix = attachment/
          Service ->> AttachmentRepository: findExistingFileKeys(keys)
          AttachmentRepository ->> PostgreSQL: SELECT url FROM student_profile_attachment<br/>WHERE source = 'file' AND url IN (keys)
          Note right of PostgreSQL: 모든 프로필 버전의 첨부를 봄: 이전 버전도 커피챗 요청이 참조하므로 살아 있는 참조.<br/>탈퇴 만료 처리는 첨부 행을 지우고, 명함은 key를 NULL로 바꾸므로 그 뒤에는 고아로 잡힘.<br/>어드민 명함 인증 취소도 key를 NULL로 바꾸고 파일은 여기에 맡김 (CRB-44)
        else prefix = company-logo/
          Service ->> CompanyRepository: findExistingLogoKeys(keys)
          CompanyRepository ->> PostgreSQL: SELECT logo_key FROM company_alias<br/>WHERE logo_key IN (keys)
          Note right of PostgreSQL: 로고 교체 · 회사 병합 · 삭제는 커밋 뒤 이전 로고를 지우고, 그 삭제가 실패했거나<br/>확정 뒤 DB 저장에 실패한 파일이 여기서 정리됨
        end
        alt DB 조회 실패
          PostgreSQL -->> Service: 오류
          Note over Service: 참조를 모르면 지우지 않음. 삭제 없이 실행 중단 → 로그, 다음 주 재시도
        end
        PostgreSQL -->> Service: 참조 중인 key
        Service ->> Service: 오래된 파일 수 · 고아 수를 더함
        alt deleteEnabled = false
          Service ->> Service: 고아 key를 전부 로그로 남김 (Dry run)
        else deleteEnabled = true
          Service ->> Service: 지울 key에 추가 (최대 maxDeletes개만 보관)
        end
      end
    end
  end
  Note over Service,S3: 목록 · DB 조회를 모두 마친 뒤에만 아래로 넘어감
  Service ->> Service: 설정 오류 검사
  Note right of Service: DB가 비었거나 다른 환경을 가리키면 쿼리는 성공하고 파일이 전부 고아로 보임.<br/>버킷 버전 관리가 꺼져 있어 지우면 복구할 수 없음. 아래 중 하나면 중단:<br/>- 오래된 파일 중 참조가 하나도 없음 (env로 끌 수 없음)<br/>- 고아 10개 이상 + 고아 / 오래된 파일 #gt; maxRatio
  alt deleteEnabled = false (기본)
    opt 설정 오류 검사에 걸림
      Service ->> Service: 경고 로그 (Dry run: would stop)
    end
  else 설정 오류 검사에 걸림
    Service ->> Slack: 알림 (Orphan file cleanup stopped)
    Note right of Service: 하나도 지우지 않음. 원인을 해결할 때까지 다음 실행에서도 중단. 알림 실패는 로그만
  else 삭제
    loop 지울 key마다 (최대 maxDeletes개)
      Service ->> FileService: deleteFile(key)
      FileService ->> S3: DeleteObject
      alt 삭제 실패
        S3 -->> FileService: 오류
        FileService --x Service: 예외
        Note over Service: 실패 건수를 세고 다음 key로. DB에 참조가 없어 다음 주에 다시 후보가 됨
      end
    end
    opt 고아 수 #gt; maxDeletes
      Service ->> Slack: 알림 (Orphan files exceed the limit)
      Note right of Service: 지운 만큼 진행. 나머지는 다음 실행에서 지움
    end
  end
  Service -->> Scheduler: { 확인 수, 고아 수, 삭제 수, 실패 수, 중단 여부 }
  Scheduler ->> Scheduler: 로그 (Orphan files: scanned N, orphan N, deleted N, failed N, stopped B)
  alt cleanup 자체가 실패 (S3 · DB 오류)
    Note over Scheduler: 에러 로그만 남기고 다음 주에 다시 실행
  end
  Note over Scheduler,S3: 서버가 여러 대여도 안전: 같은 객체를 두 번 지워도 S3 DeleteObject는 성공하고, 결과가 같음.<br/>삭제하는 파일은 24시간 동안 참조되지 않은 파일이라 다른 요청이 새로 참조하지 않음<br/>(재학생의 기존 파일 재사용은 현재 첨부의 key만 허용하므로 이미 참조 중인 파일만 해당)
```
