-- Custom SQL migration file, put your code below! --
INSERT INTO "report_reason" ("code", "label", "sort_order") VALUES
  ('abuse', '욕설·괴롭힘·차별', 1),
  ('repeated_contact', '원치 않는 반복 연락', 2),
  ('commercial', '광고·영업·금전 요구', 3),
  ('privacy_leak', '개인정보·대화 내용 무단 공유', 4),
  ('impersonation', '사칭·허위 정보', 5),
  ('no_show', '약속 확정 후 무단 불참·연락 두절', 6),
  ('other', '기타 부적절한 행위', 7);
