import { Transform } from "class-transformer";
import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import { REPORT_DETAIL_MAX_LENGTH } from "@src/cheers/cheers.constants";
import { ErrorResponseDto } from "@src/global/dto/error-response.dto";

export class CreateReportDto {
  /** GET /api/v1/cheers/report-reasons 의 code */
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  reason: string;

  /** 상세 내용. 앞뒤 공백을 지운 뒤 검사하며, 빈 값은 없는 것으로 저장 */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(REPORT_DETAIL_MAX_LENGTH)
  detail?: string;
}

export class CreateReportResponseDto {
  id: string;
  created_at: string;
}

export class ReportReasonDto {
  code: string;
  /** 화면에 보여줄 문구 */
  label: string;
}

export class ReportReasonListDto {
  reasons: ReportReasonDto[];
}

export class ReportRateLimitErrorDto extends ErrorResponseDto {
  /** 다시 신고할 수 있는 시각 */
  retry_available_at: Date;
}
