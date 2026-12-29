import { eq } from "drizzle-orm";
import { coffeeChatReport } from "@drizzle/schema/coffee-chat-report";
import { graduated as graduatedTable } from "@drizzle/schema/graduated";
import { createE2eApp, E2eContext } from "./support/app";
import {
  bearer,
  getInfo,
  http,
  Session,
  signupGraduated,
  signupStudent,
} from "./support/flows";

const BASE = "/api/v1/cheers";

describe("커피챗 상대 신고", () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });
  beforeEach(() => ctx.reset());
  afterAll(() => ctx.close());

  const setup = async () => {
    const graduated = await signupGraduated(ctx);
    const student = await signupStudent(ctx);
    const { id: graduatedUserPk } = await getInfo(ctx, graduated);
    const { id: studentUserPk } = await getInfo(ctx, student);
    const [{ pk }] = await ctx.db
      .select({ pk: graduatedTable.pk })
      .from(graduatedTable)
      .where(eq(graduatedTable.userPk, graduatedUserPk));
    const res = await http(ctx)
      .post(`${BASE}/request`)
      .set("Authorization", bearer(student))
      .send({ graduated_id: pk, message: "질문 있습니다" })
      .expect(201);
    return {
      graduated,
      student,
      graduatedUserPk,
      studentUserPk,
      id: res.body.id as string,
    };
  };

  const report = (session: Session, path: string, body: object) =>
    http(ctx)
      .post(`${BASE}/${path}/report`)
      .set("Authorization", bearer(session))
      .send(body);

  const reported = async (session: Session, path: string) =>
    (
      await http(ctx)
        .get(`${BASE}/${path}`)
        .set("Authorization", bearer(session))
        .expect(200)
    ).body.reported;

  it("사유 목록은 마이그레이션이 넣은 7개를 순서대로", async () => {
    const student = await signupStudent(ctx);
    const res = await http(ctx)
      .get(`${BASE}/report-reasons`)
      .set("Authorization", bearer(student))
      .expect(200);
    expect(res.body.reasons).toHaveLength(7);
    expect(res.body.reasons[0]).toEqual({
      code: "abuse",
      label: "욕설·괴롭힘·차별",
    });
  });

  it("양쪽이 한 번씩 신고하면 대상과 함께 저장되고, 두 번째는 409", async () => {
    const { graduated, student, graduatedUserPk, studentUserPk, id } =
      await setup();
    expect(await reported(student, `sent/${id}`)).toBe(false);

    await report(student, `sent/${id}`, {
      reason: "commercial",
      detail: "  유료 강의 권유  ",
    }).expect(201);
    expect(await reported(student, `sent/${id}`)).toBe(true);
    // 상대의 신고는 보이지 않음
    expect(await reported(graduated, `received/${id}`)).toBe(false);

    await report(graduated, `received/${id}`, { reason: "abuse" }).expect(201);
    await report(student, `sent/${id}`, { reason: "other" }).expect(409);

    const rows = await ctx.db.select().from(coffeeChatReport);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reporterUserPk: studentUserPk,
          reportedUserPk: graduatedUserPk,
          reasonCode: "commercial",
          detail: "유료 강의 권유",
          status: "pending",
        }),
        expect.objectContaining({
          reporterUserPk: graduatedUserPk,
          reportedUserPk: studentUserPk,
          detail: null,
        }),
      ]),
    );
  });

  it("없는 사유 · 긴 상세는 400, 남의 요청은 404", async () => {
    const { student, id } = await setup();
    await report(student, `sent/${id}`, { reason: "nope" }).expect(400);
    await report(student, `sent/${id}`, {
      reason: "other",
      detail: "a".repeat(151),
    }).expect(400);
    const stranger = await signupStudent(ctx);
    await report(stranger, `sent/${id}`, { reason: "other" }).expect(404);
  });
});
