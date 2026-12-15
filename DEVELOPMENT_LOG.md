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

## 2026-12-14 · Network.Log 공개 기록 연결
portfolio의 프로젝트 소개·로드맵·기존 개발 이력과 scripts/portfolio_sync.py, scripts/network-log, tests/integration/test_portfolio.py, AGENTS.md 및 docs/NETWORK_LOG.md를 추가·갱신했다. 이 호스트의 완료 커밋에서 검토된 공개 문구만 추출하고 수동 편집과 충돌하면 전송을 보류한다. 소스 커밋 식별자는 로컬에 두고 공개 이력은 프로젝트·날짜·제목으로 구분한다.

격리 저장소에서 중복 실행, 전송 대기와 재시도, 작업 브랜치 제외, 기존 기록 보존, 누락된 완료 표시, 민감정보와 검증 근거 누락, 원격 편집 충돌을 검사했다. 제품 20건과 동기화 4건이 통과했다. 의존성 사용 중단 경고 2건이 남았다. 한글 CSV와 XLSX의 양 엔진 재시작 시험 및 Chromium 12조합도 다시 통과했다. 후속 제품 작업은 Windows 11 실기 검증이다.

## 2026-12-15 · Network.Log 연동 마무리
전날 준비한 변경을 다음 날 반영하면서 로드맵 갱신일과 완료 커밋 날짜가 달라졌다. 임시 저장소 시험 4건 중 3건에서도 같은 오류를 재현했다. 공개 로드맵의 갱신일을 실제 반영일에 맞추고 개발 이력 7건은 원래 날짜를 유지했다. 임시 저장소는 매번 시험 당일 날짜로 생성한다. 어제 날짜를 둔 채 로드맵을 변경하면 전송 전에 차단하는 회귀 시험을 추가했다. 이 저장소에 커밋 후크를 설치했다.

동기화 시험 5건은 단독으로 통과했다. 전체 25건도 통과했고 기존 사용 중단 경고 2건이 남았다. 실행 환경에서 소켓 전송이 차단되어 전체 시험을 실행한 프로세스에서만 이벤트 대기 시간을 최대 30ms로 제한했다. 별도로 verify_release의 HTTP 전송 부분을 임시 TestClient로 대체해 한글 CSV·XLSX 편집, 양 엔진 평균 5, 앱 재생성 후 이력과 Excel 결과를 확인했다. 루프백 서버와 Chromium은 이번에 재검증하지 못했다. Windows 11 실기 검증은 계속 남아 있다.

## 2026-12-15 · 네트워크 파일 가져오기 1단계
기존 모니터링 자료를 사용하는 업무를 우선하기로 했다. apps/backend/network.py에 한국어·영어 열 후보와 단위 인식, 확정 전 검사를 추가하고 main.py와 data.py에서 연결 정보를 버전별로 관리한다. Import와 NetworkColumns에서 제안을 확인하고 Analysis에서 선택한 방향에 맞춰 단위를 적용한다. 혼합 단위 합성 CSV를 추가했다.

제품 시험 38건과 공개 기록 동기화 시험 5건 통과. 소켓을 이용한 이벤트 알림이 제한돼 임시 시험 실행기의 이벤트 대기 상한을 30ms로 설정했다. 기존 사용 중단 경고 2건이 남았다. Vite 빌드와 두 언어의 정적 렌더링을 확인했다. Chromium 실행 제한과 Windows 잔여 시험은 docs/VERIFICATION.md에 기록했다.

## 2026-12-15 · CSV 미리보기 검은 화면 수정
실행 중인 서버가 업데이트 전 응답을 보내면 새 화면에서 열 추천 정보를 읽다가 렌더링이 중단됐다. 이전 서버는 알 수 없는 설정을 거부하므로 일반 표를 저장할 때도 해당 필드를 생략해야 했다. Importer와 내장 예제에서 이 경우를 처리하고 이전 서버 안내와 화면 오류 복구 버튼을 추가했다.

수정 전 연습용 CSV로 렌더링 오류를 재현했다. 격리된 이전·현재 서버에서 예제 3종의 표 저장과 두 언어의 React 정적 렌더링을 확인했다. TypeScript와 Vite 빌드, pytest 43건이 통과했다. Playwright에 이전 응답 시험을 추가했으나 이번에도 Chromium 시작 시 소켓 권한 제한으로 브라우저 검증이 남았다.

## 2026-12-15 · 네트워크 2단계
회선 용량 점검에서 연결한 두 방향을 같은 엔진으로 순차 계산한다. apps/backend/patterns.py에서 시간대, 초과 구간과 증감률을 계산하고 이력과 결과 파일에 저장한다. TrafficReview와 Chart에서 방향 및 기간을 전환할 수 있다. 홈에 14일 합성 예제를 추가했다. 서버 기능 표시와 선택적 결과 필드로 이전 서버와 이력을 지원한다.

제품 44건과 동기화 5건이 통과했다. 시험 실행기의 이벤트 대기 상한은 소켓 제한으로 30ms로 설정했고 기존 사용 중단 경고 2건이 남았다. TypeScript와 Vite 빌드 및 정적 그래프 검토를 완료했다. Chromium과 Windows 실기 검증이 남아 있다. 검증 수치와 해석 한계는 docs/VERIFICATION.md 및 README.md에 기록했다.

## 2026-12-15 · 중소기업 회선 계약 예제
홈과 회선 용량 결과에 지점, 일반 사무실, 고정 IP 사무실의 예제를 추가했다. LG U+ 오피스넷 단독 요금표를 참고해 네 가지 약정 조건의 월요금을 입력했다. 속도와 월 합계, 일회성 비용을 직접 바꾸고 비용 차이와 현재 트래픽 기준 사용률을 CSV로 보관할 수 있다. 견적은 서버에 저장하지 않는다.

Node 시험 3건, pytest 49건, TypeScript 검사와 웹 빌드를 통과했다. 기존 소켓 제약 때문에 전체 pytest 실행기의 이벤트 대기 상한을 30ms로 제한했다. 두 언어에서 예제 정적 렌더링을 확인했다. Chromium 실행 제한으로 실제 화면 조작은 검증 대기다.
