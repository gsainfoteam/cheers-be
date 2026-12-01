import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsOptional } from "class-validator";
import { GRADUATED_CARD_SORTS } from "@src/cheers/cheers.constants";
import { GraduatedCardSort } from "@src/database/repository/graduated-card.repository";
import { PaginationQueryDto } from "./pagination.dto";

export class GraduatedListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: GRADUATED_CARD_SORTS })
  @IsOptional()
  @IsIn(GRADUATED_CARD_SORTS)
  sort: GraduatedCardSort = "recent_joined";
}

// 이름 · 연락처는 비공개라 포함하지 않음
export class CheersCardDto {
  graduated_id: string;
  nickname: string;
  company: string;
  /** 회사 로고 presigned GET URL. 로고가 없으면 null */
  company_logo_url: string | null;
  /** 선택 입력이라 없으면 null */
  department: string | null;
  job: string;
  hashtags: string[];
  links: string[];
  last_active_at: string;
  /** 연락 설정이 "희망하지 않음"이면 false */
  can_request: boolean;
  /** 같은 현업자에게 다시 요청할 수 있는 시각(ISO 8601). 최근 7일 안에 요청한 적이 없거나 현업자가 조회하면 null */
  retry_available_at: string | null;
}
