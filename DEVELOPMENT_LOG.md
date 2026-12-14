# 개발 일지
## 2026-12-14 · 환경과 설계
Ubuntu 22.04에서 별도 저장소와 가상환경을 생성했다. PRD, DESIGN, ARCHITECTURE, SECURITY, ROADMAP, AGENTS 및 의존성 명세를 작성했다. Node 24.15.0과 Ubuntu 배포 R을 로컬 경로에서 사용했다. BLAS 및 libquadmath 누락을 체크섬을 검증한 Ubuntu 패키지로 해결했다. R 4.1.2와 jsonlite 1.7.3에서 회귀 계수와 JSON을 확인했다. Windows 실행은 확인하지 못했다.

## 가져오기와 분석 엔진
apps/backend/data.py, analysis.py, engines와 tests/statistical에 입력 검증, 진단, 계산 및 비교 시험을 추가했다. CP949와 XLSX 왕복을 확인했다. 두 엔진의 8개 방법과 부적절한 입력 검사 9건이 통과했다. 비교 허용 오차는 상대 1e-7 또는 절대 1e-9다. 대표 표본 비교로 모든 데이터에 대한 동등성을 보장하지 않는다.

## 저장과 로컬 API
apps/backend/main.py와 store.py, run.py에 프로젝트, 불변 버전, 이력 재실행, 내보내기와 접근 제어를 구현했다. tests/integration 및 tests/security에서 본문이 없는 DELETE에 413이 발생해 본문 길이 검사를 POST로 한정했다. 재실행에서 삭제를 포함한 복구·재분석 경로를 확인했다. packages/schemas에 OpenAPI 계약을 기록했다.
