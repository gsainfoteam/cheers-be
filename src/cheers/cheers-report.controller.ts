import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { UserContext } from "@src/auth/context/user-context";
import { CurrentUser } from "@src/auth/decorator/current-user.decorator";
import { UserTypes } from "@src/auth/decorator/user-types.decorator";
import { UserGuard } from "@src/auth/guard/user.guard";
import { UserTypeGuard } from "@src/auth/guard/user-type.guard";
import { ApiAuth, ApiErrors } from "@src/global/swagger/api-response.decorator";
import { CheersReportService } from "./cheers-report.service";
import {
  CreateReportDto,
  CreateReportResponseDto,
  ReportRateLimitErrorDto,
  ReportReasonListDto,
} from "./dto/report.dto";
import { ReportReasonService } from "./report-reason.service";

@ApiTags("커피챗 · 신고")
@ApiAuth()
@Controller("/api/v1/cheers")
export class CheersReportController {
  constructor(
    private readonly cheersReportService: CheersReportService,
    private readonly reportReasonService: ReportReasonService,
  ) {}

  /** 신고 사유 목록 */
  @Get("/report-reasons")
  @UseGuards(UserGuard, UserTypeGuard)
  @UserTypes(["student", "graduated"])
  @ApiErrors({ 403: "가입을 마치지 않음" })
  getReportReasons(): ReportReasonListDto {
    return { reasons: this.reportReasonService.getAll() };
  }

  /** 보낸 요청의 현업자 신고 (재학생) */
  @Post("/sent/:id/report")
  @UseGuards(UserGuard, UserTypeGuard)
  @UserTypes(["student"])
  @ApiErrors({
    400: "요청 형식 오류, 목록에 없는 사유",
    403: "가입을 마치지 않음, 재학생이 아님",
    404: "요청이 없거나 내가 보낸 요청이 아님",
    429: {
      description: "같은 요청을 1분 안에 다시 신고함",
      type: ReportRateLimitErrorDto,
    },
  })
  async reportGraduated(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: CreateReportDto,
    @CurrentUser() user: UserContext,
  ): Promise<CreateReportResponseDto> {
    return this.cheersReportService.report("student", user.userPk, id, body);
  }

  /** 받은 요청의 재학생 신고 (현업자) */
  @Post("/received/:id/report")
  @UseGuards(UserGuard, UserTypeGuard)
  @UserTypes(["graduated"])
  @ApiErrors({
    400: "요청 형식 오류, 목록에 없는 사유",
    403: "가입을 마치지 않음, 현업자가 아님, 명함 인증이 취소됨",
    404: "요청이 없거나 내가 받은 요청이 아님",
    429: {
      description: "같은 요청을 1분 안에 다시 신고함",
      type: ReportRateLimitErrorDto,
    },
  })
  async reportStudent(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: CreateReportDto,
    @CurrentUser() user: UserContext,
  ): Promise<CreateReportResponseDto> {
    return this.cheersReportService.report("graduated", user.userPk, id, body);
  }
}
