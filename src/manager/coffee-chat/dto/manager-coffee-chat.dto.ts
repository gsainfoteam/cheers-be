import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { PaginationQueryDto } from "@src/cheers/dto/pagination.dto";
import { CoffeeChatRequestStatus } from "@src/cheers/cheers.utils";
import {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationEvent,
  NotificationStatus,
} from "@src/notification/notification.types";
import { ReportReasonDto } from "@src/cheers/dto/report.dto";
import type { AdminReportStatus } from "@src/admin-repository/admin-coffee-chat-report.repository";
import {
  notificationChannel,
  notificationDeliveryStatus,
  notificationEvent,
  notificationStatus,
  reportStatus,
} from "@drizzle/schema/enums";

export const COFFEE_CHAT_REQUEST_STATUSES = [
  "requested",
  "viewed",
  "contact_shared",
] as const satisfies readonly CoffeeChatRequestStatus[];

// PostgreSQL은 text 파라미터에 NUL을 받지 않음
export const toKeyword = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.replaceAll("\0", "").trim() : value;

// IsISO8601만으로는 오프셋이 없는 값(서버 시간대로 해석됨)과 Date로 읽지 못하는 값(20261015, 2026-W01)이 통과함
const OFFSET_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const OFFSET_DATE_TIME_MESSAGE =
  "$property must be an ISO 8601 date-time with a UTC offset";

// 기간 필터 공통. [created_from, created_to)
export class CreatedPeriodQueryDto extends PaginationQueryDto {
  /** 이 시각부터 (포함). UTC 오프셋이 있는 ISO 8601 */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET_DATE_TIME, { message: OFFSET_DATE_TIME_MESSAGE })
  created_from?: string;

  /** 이 시각 전까지 (미포함). UTC 오프셋이 있는 ISO 8601 */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET_DATE_TIME, { message: OFFSET_DATE_TIME_MESSAGE })
  created_to?: string;
}

export class CoffeeChatRequestListQueryDto extends CreatedPeriodQueryDto {
  @ApiPropertyOptional({ enum: COFFEE_CHAT_REQUEST_STATUSES })
  @IsOptional()
  @IsIn(COFFEE_CHAT_REQUEST_STATUSES)
  status?: CoffeeChatRequestStatus;

  /** 탈퇴 처리로 이름이 지워진 재학생은 이 값으로 찾음 */
  @IsOptional()
  @IsUUID()
  student_pk?: string;

  /** 재학생 이름 (부분 일치) */
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  student_name?: string;

  @IsOptional()
  @IsUUID()
  graduated_pk?: string;

  /** 현업자 닉네임 (부분 일치) */
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  graduated_nickname?: string;
}

export class NotificationLogListQueryDto extends CreatedPeriodQueryDto {
  @ApiPropertyOptional({ enum: notificationChannel.enumValues })
  @IsOptional()
  @IsIn(notificationChannel.enumValues)
  channel?: NotificationChannel;

  @ApiPropertyOptional({ enum: notificationStatus.enumValues })
  @IsOptional()
  @IsIn(notificationStatus.enumValues)
  status?: NotificationStatus;

  @ApiPropertyOptional({ enum: notificationEvent.enumValues })
  @IsOptional()
  @IsIn(notificationEvent.enumValues)
  event?: NotificationEvent;

  /** 알림톡 최종 결과로 거름 (CRB-77) */
  @ApiPropertyOptional({ enum: notificationDeliveryStatus.enumValues })
  @IsOptional()
  @IsIn(notificationDeliveryStatus.enumValues)
  delivery_status?: NotificationDeliveryStatus;
}

export class CoffeeChatRequestStudentDto {
  pk: string;
  /** 탈퇴 처리 후에는 null */
  name: string | null;
  /** 요청 당시 학과 */
  department: string;
  /** 탈퇴했거나 탈퇴 유예기간 중이면 false */
  active: boolean;
}

// 이름 · 회사 부서 · 연락처는 비공개라 포함하지 않음
export class CoffeeChatRequestGraduatedDto {
  pk: string;
  nickname: string;
  company: string;
  job: string;
  /** 탈퇴했거나 탈퇴 유예기간 중이면 false */
  active: boolean;
}

// 공유된 연락처(shared_email, shared_phone)는 넣지 않음. 공유 여부는 status와 contact_shared_at으로 봄
export class CoffeeChatRequestDto {
  pk: string;

  @ApiProperty({ enum: COFFEE_CHAT_REQUEST_STATUSES })
  status: CoffeeChatRequestStatus;

  student: CoffeeChatRequestStudentDto;
  graduated: CoffeeChatRequestGraduatedDto;
  created_at: Date;
  /** 현업자가 처음 열람한 시각 */
  graduated_viewed_at: Date | null;
  /** 현업자가 연락처를 공유한 시각 */
  contact_shared_at: Date | null;
}

// 수신자(recipient)는 넣지 않음
export class NotificationLogDto {
  pk: string;

  @ApiProperty({ enum: notificationEvent.enumValues })
  event: NotificationEvent;

  @ApiProperty({ enum: notificationChannel.enumValues })
  channel: NotificationChannel;

  @ApiProperty({ enum: notificationStatus.enumValues })
  status: NotificationStatus;

  /** 실패 사유. 이메일 · 전화번호는 가려서 내려줌 */
  error: string | null;
  /** 발송사 메시지 ID. 알림톡은 알리고 mid (알리고 콘솔 전송결과에서 찾을 때 씀) */
  provider_message_id: string | null;
  /**
   * 알림톡 접수 뒤 카카오 단계 최종 결과 (CRB-77). pending 대기 · delivered 도달 · failed 카카오 단계 실패 ·
   * unknown 24시간이 지나도 결과 없음. 이메일 · 접수 실패(status=failed)는 null
   */
  @ApiProperty({
    enum: notificationDeliveryStatus.enumValues,
    nullable: true,
    type: String,
  })
  delivery_status: NotificationDeliveryStatus | null;
  /** 알리고 전송결과 코드 (rslt) */
  delivery_code: string | null;
  /** 알리고 전송결과 메시지 (rslt_message). 실패 사유이며 이메일 · 전화번호는 가려서 내려줌 */
  delivery_message: string | null;
  /** 알리고가 카카오 결과를 받은 시각 (rsltdate) */
  delivery_reported_at: Date | null;
  /** 몇 번째 발송 시도인지 (1 = 처음 발송, 최대 4) */
  attempt: number;
  /** 실패한 발송을 다시 보낼 예정 시각. 재시도 대상이 아니면 null (성공 · 마지막 시도 · 이미 재시도함) */
  next_retry_at: Date | null;
  created_at: Date;
}

export class NotificationLogItemDto extends NotificationLogDto {
  coffee_chat_request_pk: string;
}

export const DELIVERY_LOOKUP_RESULTS = [
  "delivered",
  "failed",
  "pending",
] as const;

// 어드민이 알리고에 바로 조회한 결과 (CRB-77)
export class NotificationDeliveryLookupDto {
  /**
   * 이번 조회 결과. delivered · failed는 저장했고, pending은 아직 전송 중이라 바꾸지 않음
   * (스케줄러가 계속 조회)
   */
  @ApiProperty({ enum: DELIVERY_LOOKUP_RESULTS })
  lookup: (typeof DELIVERY_LOOKUP_RESULTS)[number];
  /** 조회 뒤의 로그 */
  log: NotificationLogItemDto;
}

export class CoffeeChatRequestDetailDto extends CoffeeChatRequestDto {
  /** 요청 메시지 */
  message: string | null;
  /** 재학생이 공유받은 연락처를 처음 확인한 시각 */
  student_viewed_at: Date | null;
  /** 이 요청의 알림 발송 결과 (최근 순) */
  notifications: NotificationLogDto[];
}

// 알리고 현황 (CRB-78)
export class AligoBalanceDto {
  /** 잔여 충전금액. 알리고 응답에서 찾지 못하면 null */
  amount: number | null;
  /** 유형별 잔여 건수. 키는 알리고 응답의 필드명(소문자) */
  @ApiProperty({ type: "object", additionalProperties: { type: "number" } })
  counts: Record<string, number>;
}

export class AligoMonthDto {
  /** 집계 시작 시각 (이번 달 1일 00:00 KST) */
  since: Date;
  /** 이번 달 알리고에 접수된 알림톡 수 (재시도로 다시 접수된 건도 각각) */
  accepted: number;
  delivered: number;
  failed: number;
  pending: number;
  unknown: number;
}

export class AligoStatusDto {
  /** 알리고 키가 설정되어 있는지. false면 balance는 null */
  configured: boolean;
  balance: AligoBalanceDto | null;
  month: AligoMonthDto;
  /** 잔여량 부족 Slack 알림 기준값. 설정되지 않았으면 null (알림 꺼짐) */
  low_balance_threshold: number | null;
  fetched_at: Date;
}

// 알림톡 템플릿 (CRB-78)
export class AlimtalkTemplateDto {
  @ApiProperty({ enum: notificationEvent.enumValues })
  event: NotificationEvent;
  /** 알리고 템플릿 코드. 비어 있으면 그 이벤트의 알림톡은 보내지 않음 */
  tpl_code: string;
  /** 강조표기형 타이틀 */
  title: string;
  message: string;
  button_name: string;
  updated_at: Date;
}

export class AlimtalkTemplateListDto {
  items: AlimtalkTemplateDto[];
}

// 문구는 줄바꿈까지 알리고 템플릿과 같아야 하므로 앞뒤 공백은 지우지 않고 줄바꿈 표기만 맞춤
const toMessage = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value.replaceAll("\0", "").replaceAll("\r\n", "\n")
    : value;

export class UpdateAlimtalkTemplateRequestDto {
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tpl_code?: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  title?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(toMessage)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  message?: string;

  @ApiPropertyOptional({ maxLength: 14 })
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @IsNotEmpty()
  @MaxLength(14)
  button_name?: string;
}

// 커피챗 상대 신고 (CRB-120)
export const REPORT_MEMO_MAX_LENGTH = 500;

export class CoffeeChatReportListQueryDto extends CreatedPeriodQueryDto {
  @ApiPropertyOptional({ enum: reportStatus.enumValues })
  @IsOptional()
  @IsIn(reportStatus.enumValues)
  status?: AdminReportStatus;

  /** 이 회원(users.pk)이 받은 신고만 */
  @IsOptional()
  @IsUUID()
  reported_user_pk?: string;
}

export const REPORT_PARTY_TYPES = ["student", "graduated"] as const;

// 이메일 · 연락처는 넣지 않음. 필요하면 회원 상세에서 봄
export class CoffeeChatReportPartyDto {
  user_pk: string;

  @ApiProperty({ enum: REPORT_PARTY_TYPES })
  type: (typeof REPORT_PARTY_TYPES)[number];

  /** 탈퇴 처리 후에는 null */
  name: string | null;
  /** 재학생은 null */
  nickname: string | null;
  /** 재학생은 요청 당시 학과, 현업자는 현재 회사 */
  affiliation: string;
  /** 탈퇴했거나 탈퇴 유예기간 중이면 false */
  active: boolean;
}

export class CoffeeChatReportDto {
  pk: string;

  @ApiProperty({ enum: reportStatus.enumValues })
  status: AdminReportStatus;

  reason: ReportReasonDto;
  reporter: CoffeeChatReportPartyDto;
  reported: CoffeeChatReportPartyDto;
  created_at: Date;
}

export class CoffeeChatReportRequestDto {
  pk: string;
  message: string | null;
  created_at: Date;
  contact_shared_at: Date | null;
}

export class CoffeeChatReportDetailDto extends CoffeeChatReportDto {
  /** 신고자가 적은 상세 내용 */
  detail: string | null;
  /** 어드민 처리 메모 */
  memo: string | null;
  /** 상태 · 메모를 마지막으로 바꾼 시각 (바꾼 적 없으면 접수 시각) */
  updated_at: Date;
  request: CoffeeChatReportRequestDto;
}

export class UpdateCoffeeChatReportRequestDto {
  @ApiPropertyOptional({ enum: reportStatus.enumValues })
  @IsOptional()
  @IsIn(reportStatus.enumValues)
  status?: AdminReportStatus;

  /** 빈 문자열이나 null이면 메모를 지움 */
  @ApiPropertyOptional({
    maxLength: REPORT_MEMO_MAX_LENGTH,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(toKeyword)
  @IsString()
  @MaxLength(REPORT_MEMO_MAX_LENGTH)
  memo?: string | null;
}
