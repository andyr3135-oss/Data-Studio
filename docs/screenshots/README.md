# Data Studio 화면 기록

## 2026-12-14 촬영본

기존 Playwright 시험에서 연습용 자료로 촬영한 한국어 라이트 화면이다. 2026-12-15에 아래 원본 세 장의 크기와 내용을 확인했다. 각 파일은 1920×1080 PNG다. 이후 추가한 양방향 분석, 회선 계약 예제와 증설 검토서는 이 촬영본에 포함되지 않는다.

| 화면 | 촬영 당시 내용 |
| --- | --- |
| [홈](2026-12-14-home.png) | 합성 예제와 테스트 프로젝트 목록 |
| [데이터 편집](2026-12-14-grid.png) | 연습용 트래픽 표와 열 진단 |
| [회선 용량 분석](2026-12-14-analysis.png) | 단일 방향 P95와 그래프 |

## 자동 캡처

프로젝트 루트에서 `python -m scripts.network_log_check`를 실행한다. 모든 화면이 통과하면 이 폴더의 `latest.md`에 최근 성공 시각과 PNG 링크가 기록된다. 새 기록을 공개하기 전에 [날짜별 검사 결과](../test-results/)에서 이후 변경이나 실패가 있었는지 확인하고 모든 PNG를 육안으로 검토한다.

| 파일명 | 촬영할 화면 |
| --- | --- |
| `home.png` | 시작 화면 |
| `monthly.png` | 합성 3회선과 2개월 비교 결과 |
| `operations.png` | 월별 비교에서 연 엔지니어용 종합 보고서 미리보기 |
| `projects.png` | 합성 프로젝트 목록 |
| `import.png` | 수신·송신 열 인식과 미리보기 |
| `grid.png` | 가져온 데이터와 열 진단 |
| `prepare.png` | 전처리 도구 |
| `analysis.png` | 회선 용량 점검 결과와 그래프 |
| `traffic.png` | 양방향 분석과 피크 |
| `investment.png` | 가상 견적 3건을 적용한 단일 회선 경영진용 투자 검토 |
| `review.png` | 분석 결과에서 연 엔지니어용 증설 검토서와 가정 |
| `contracts.png` | 중소기업 회선 계약 예제와 비용 차이 |
| `history.png` | 분석 및 데이터 버전 이력 |

표의 파일명은 캡처 대상 목록이다. 기존 날짜가 붙은 사진은 보관하며 자동 캡처에 재사용하지 않는다. 최신 촬영에 실패하면 이전 사진이 남고 해당 실행 결과에 갱신 보류를 표시한다.

## README 갤러리

`python -m scripts.readme_gallery`가 임시 저장소와 합성 매출 자료로 1440×900 한국어 화면을 `readme/`에 저장한다. 2026-12-22에 11장 모두 육안 확인했다.

| 파일명 | 촬영할 화면 |
| --- | --- |
| `readme/hero.png` | 결론 화면과 보고서 표지를 합친 대표 배너 |
| `readme/import.png` | 미리보기와 ‘가져와서 바로 분석’ |
| `readme/running.png` | 통계 분석 진행 단계 |
| `readme/conclusion.png` · `conclusion-dark.png` | 결론과 향후 계획(라이트·다크) |
| `readme/plan.png` | 기간별 실행 계획 |
| `readme/report.png` · `report-swot.png` | 앱 안의 보고서 미리보기 |
| `readme/report-cover.png` | 보고서 표지 단독 |
| `readme/check.png` · `bench.png` | 데이터 점검, 분석 작업대 |
