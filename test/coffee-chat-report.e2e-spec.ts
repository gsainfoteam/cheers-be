import { eq } from "drizzle-orm";
import { adminAuditLog } from "@drizzle/schema/admin-audit-log";
import { coffeeChatReport } from "@drizzle/schema/coffee-chat-report";
import { graduated as graduatedTable } from "@drizzle/schema/graduated";
import { createE2eApp, E2eContext } from "./support/app";
import {
  bearer,
  getInfo,
  http,
  loginManager,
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

  it("양쪽이 한 번씩 신고하면 대상과 함께 저장되고, 바로 다시 하면 429", async () => {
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
    await report(student, `sent/${id}`, { reason: "other" }).expect(429);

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

  it("1분이 지나면 같은 요청을 다시 신고할 수 있고 따로 저장", async () => {
    const { student, id } = await setup();
    const send = () => report(student, `sent/${id}`, { reason: "abuse" });

    // 동시에 두 번 눌러도 한 건만 저장
    const both = await Promise.all([send(), send()]);
    expect(both.map((res) => res.status).sort()).toEqual([201, 429]);
    expect(
      both.find((res) => res.status === 429)?.body.retry_available_at,
    ).toEqual(expect.any(String));

    await ctx.db
      .update(coffeeChatReport)
      .set({ createdAt: new Date(Date.now() - 61_000) });
    await send().expect(201);
    expect(await ctx.db.select().from(coffeeChatReport)).toHaveLength(2);
    expect(await reported(student, `sent/${id}`)).toBe(true);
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

  it("어드민이 신고를 보고 상태 · 메모를 바꾸면 감사 로그가 남음", async () => {
    const { student, studentUserPk, graduatedUserPk, id } = await setup();
    const { body } = await report(student, `sent/${id}`, {
      reason: "abuse",
      detail: "폭언",
    }).expect(201);
    const auth = await loginManager(ctx, "admin@gm.gist.ac.kr", "admin");
    const admin = "/api/manager/v1/coffee-chat/report";
    await http(ctx)
      .get(admin)
      .set("Authorization", bearer(student))
      .expect(401);

    const list = async (query: object) =>
      (
        await http(ctx)
          .get(admin)
          .query(query)
          .set("Authorization", auth)
          .expect(200)
      ).body;
    const all = await list({ reported_user_pk: graduatedUserPk });
    expect(all.total).toBe(1);
    expect(all.items[0]).toMatchObject({
      pk: body.id,
      status: "pending",
      reason: { code: "abuse" },
      reporter: { user_pk: studentUserPk, type: "student", nickname: null },
      reported: { user_pk: graduatedUserPk, type: "graduated" },
    });
    expect((await list({ reported_user_pk: studentUserPk })).total).toBe(0);
    expect((await list({ status: "resolved" })).total).toBe(0);

    const patch = (data: object) =>
      http(ctx)
        .patch(`${admin}/${body.id}`)
        .set("Authorization", auth)
        .send(data);
    await patch({}).expect(400);
    await patch({ status: "nope" }).expect(400);
    await patch({ memo: "a".repeat(501) }).expect(400);
    const updated = await patch({
      status: "resolved",
      memo: " 경고함 ",
    }).expect(200);
    expect(updated.body).toMatchObject({
      status: "resolved",
      memo: "경고함",
      detail: "폭언",
      request: { pk: id, message: "질문 있습니다" },
    });
    expect((await patch({ memo: "" }).expect(200)).body.memo).toBeNull();

    const logs = await ctx.db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.action, "coffee_chat_report.update"));
    expect(logs).toHaveLength(2);
  });
});
