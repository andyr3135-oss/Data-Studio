# 개발 일지
## 2026-12-14 · 환경과 설계
Ubuntu 22.04에서 별도 저장소와 가상환경을 생성했다. PRD, DESIGN, ARCHITECTURE, SECURITY, ROADMAP, AGENTS 및 의존성 명세를 작성했다. Node 24.15.0과 Ubuntu 배포 R을 로컬 경로에서 사용했다. BLAS 및 libquadmath 누락을 체크섬을 검증한 Ubuntu 패키지로 해결했다. R 4.1.2와 jsonlite 1.7.3에서 회귀 계수와 JSON을 확인했다. Windows 실행은 확인하지 못했다.

## 가져오기와 분석 엔진
apps/backend/data.py, analysis.py, engines와 tests/statistical에 입력 검증, 진단, 계산 및 비교 시험을 추가했다. CP949와 XLSX 왕복을 확인했다. 두 엔진의 8개 방법과 부적절한 입력 검사 9건이 통과했다. 비교 허용 오차는 상대 1e-7 또는 절대 1e-9다. 대표 표본 비교로 모든 데이터에 대한 동등성을 보장하지 않는다.

## 저장과 로컬 API
apps/backend/main.py와 store.py, run.py에 프로젝트, 불변 버전, 이력 재실행, 내보내기와 접근 제어를 구현했다. tests/integration 및 tests/security에서 본문이 없는 DELETE에 413이 발생해 본문 길이 검사를 POST로 한정했다. 재실행에서 삭제를 포함한 복구·재분석 경로를 확인했다. packages/schemas에 OpenAPI 계약을 기록했다.

## 워크스페이스 연결
apps/frontend에 React·TypeScript, 로컬 CSS 변수, ECharts 기반의 홈, 프로젝트, 가져오기, 편집·진단, 목적별 분석, 이력과 다운로드를 연결했다. tests/e2e/browser.py에서 새 프로젝트 생성 직후 이전 파일 입력을 선택하는 경합을 발견해 새 화면을 기다리도록 수정했다. 1280×720, 1920×1080, 2560×1440의 한국어·영어와 라이트·다크 조합 12개를 Chromium으로 검증했다. CP949 CSV와 XLSX에 셀 편집, 평균 대체, R 요약, 서버 재시작, 재조회, XLSX 다운로드 값 확인을 수행했다. 네트워크 차트와 편집기·결과 화면을 시각 검토했다. 테스트 파일은 Linux에서 생성했다.

## 데이터 도구와 검증 확장
편집기에서 유형을 지정하고 Shift 범위 통계와 두 열의 사칙연산을 사용할 수 있다. 분석 설정 변경 경고, 이전 열이 사라진 이력 복원, 전문가 코드 보기와 목표 사용률 초과 표본을 추가했다. 앱·엔진·tests/unit 및 tests/statistical을 갱신했다. R의 iris 자료에 대한 공식 aov 결과와 두 엔진을 대조했다. 20건 통과, Chromium의 12개 화면 조합과 한글 파일 전체 경로 재검증 통과. 첫 버전에서는 다중공선성 대상인 다중회귀와 예측 모델을 제공하지 않는다.

## Windows 실행 준비와 측정
scripts/Setup.ps1, Runtime.ps1, Start.ps1, Stop.ps1과 run.py를 추가·변경했다. Microsoft PowerShell 7.6.9의 구문 분석으로 .ps1 파일 5개를 검사하고 Ubuntu 루프백 서버를 Stop.ps1로 정상 종료했다. requirements-win.lock에 CPython 3.12 x64 Windows wheel 23개의 SHA-256을 기록하고 pip의 오프라인 해시·의존성 확인을 통과했다. 운영체제별 의존성 버전이 다르므로 Windows 실검증이 필요하다. scripts/benchmark.py, dependencies.py와 docs에서 측정 범위와 공개 메타데이터를 기록했다.

## 검증용 배포 준비
Ruff로 Python 파일을 정리했다. tests/e2e/verify_release.py의 임시 루프백 서버에서 한글 CP949·XLSX, 양 엔진과 재시작, 결과 파일 검증이 통과했다. 재빌드 후 pytest 20건과 Playwright 12개 조합을 다시 확인했다. README, SECURITY, THIRD_PARTY_LICENSES, docs/TECHNOLOGY, docs/VERIFICATION, docs/notices에서 실행법, 경계와 다음 검증 단계를 기록했다. 다음 작업은 Windows 11에서 잠금 파일로 설치하고 실제 한국어 Excel과 Chrome·Edge로 재현하는 것이다. 현재 단계는 Phase 1 검증 중이다.
