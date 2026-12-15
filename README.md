# Data Studio 0.1.0

엑셀과 CSV를 열어 표를 수정하고 질문을 선택하면 R 또는 Python이 계산하는 로컬 분석 도구다. 실제 데이터는 선택한 PC에 저장된다. **첫 실행 가능 개발판**으로, Windows 실기 검증과 상용 배포 검토가 남아 있다.

## Windows 11에서 시작

1. [Python 3.12 x64](https://www.python.org/downloads/windows/)와 [R for Windows x64](https://cran.r-project.org/bin/windows/base/)를 준비한다. Python Launcher에서 3.12가 선택되거나 python.exe가 3.12를 가리켜야 한다. R의 bin 폴더는 PATH 또는 표준 설치 경로에서 검색한다.
2. 배포 ZIP을 사용자 소유 폴더에 풀고, run.py가 있는 폴더에서 일반 권한 PowerShell을 연다. 압축을 풀지 않은 상태에서 실행하지 않는다. Git 소스에서 직접 빌드할 때만 추가로 Node 24와 npm이 필요하다.
3. 아래 설치 명령은 명시적으로 PyPI와 CRAN에 연결한다. jsonlite가 이미 있다면 -InstallJsonlite를 뺀다. 조직의 실행 정책은 그대로 유지한다.

```powershell
.\scripts\Setup.ps1 -Online -InstallJsonlite
.\.venv\Scripts\python.exe -m tests.e2e.verify_release
.\scripts\Start.ps1
```

검증 명령은 임시 파일만 사용한다. 성공하면 CSV와 XLSX 각각에 Python과 R 버전, 재시작·엑셀 확인 메시지가 나온다. 시작 명령은 127.0.0.1의 8765 포트에서 기본 브라우저를 자동으로 연다. 개인 접속 주소를 공유하지 않는다. 창을 닫았다면 Start.ps1을 한 번 더 실행한다. 종료는 다음 명령을 사용한다.

```powershell
.\scripts\Stop.ps1
```

브라우저가 열리지 않으면 종료 후 `.\.venv\Scripts\python.exe run.py`로 실행해 터미널에 표시되는 비공개 접속 주소를 사용한다. 포트가 사용 중이면 실행 전에 현재 PowerShell 세션에서 `$env:DATA_STUDIO_PORT = '8766'`을 지정한다. 표준 저장소는 `%LOCALAPPDATA%\DataStudio\studio.sqlite3`이다. 백업과 복구는 앱을 종료한 뒤 이 파일을 복사한다. DB 원본에는 가져온 파일도 들어 있다.

### 인터넷 없는 환경
설치가 끝나면 분석·편집·저장·조회와 차트에 외부 서비스가 필요 없다. 오프라인 최초 설치 시에는 인터넷이 연결된 별도 PC에서 아래와 같이 Windows 전용 wheelhouse를 준비한다. 빌드된 UI, Windows Python, R, 호환되는 jsonlite를 별도로 준비하고 wheelhouse를 프로젝트 폴더에 두어야 한다. wheel 재배포 전 라이선스를 확인한다.

```powershell
py -3.12 -m pip download --platform win_amd64 --abi cp312 --implementation cp --python-version 3.12 --only-binary=:all: --require-hashes -r requirements-win.lock -d wheelhouse
.\scripts\Setup.ps1
```

## 첫 분석
- 홈의 **네트워크 트래픽**은 15분 간격의 합성 표본이다. 수신 또는 송신 중 한 방향을 고르고 단위·회선 용량·목표 사용률을 입력한 뒤 R을 선택해 실행한다. 기본값은 1,000 Mbps와 80%다. 장비를 설정하거나 실시간 수집하지 않는다.
- 내 파일은 홈에 놓거나 새 프로젝트에서 연다. CP949, EUC-KR, UTF-8, CSV·TSV·구분 TXT, 평면 객체 배열 JSON, XLSX 시트를 지원한다. 자동 감지가 잘못되면 첫 행과 인코딩 또는 구분자를 변경한다. XLSX 수식은 사전에 값으로 변환한다. 매크로·외부 링크 파일은 받지 않는다.
- 미리보기에서 가져오기를 확정한다. 원본은 별도 보존한다. 같은 열의 파일은 행으로 추가할 수 있다. 셀은 Enter 또는 포커스를 옮겨 저장한다. 검색 후 Enter, 열 정렬과 고정, Shift 클릭 범위 요약, 탭 구분 붙여넣기를 지원한다. 검색과 정렬은 표시용이다. 분석은 현재 버전의 전체 행을 사용한다.
- 빈 셀·중복 확인, 열 유형 지정, 평균·중앙값·최빈값 대체, 제거, 정규화·표준화·로그 변환, 두 열의 사칙연산은 사용자가 선택한다. Ctrl+Z, Ctrl+Shift+Z로 표의 변경을 되돌리거나 다시 적용한다. Ctrl+K로 메뉴와 프로젝트를 찾는다.
- 분석 화면에서 측정값과 방법을 선택한다. 기술통계, Pearson 상관, 단순 선형회귀, 일표본·대응·Welch t 검정, 일원분산분석, 회선 용량을 지원한다. Welch는 측정 열과 두 범주가 있는 그룹 열이 필요하다. 작업 이력에서 이전 결과와 원래 입력 버전으로 다시 계산할 수 있다. 엔진 버전이 달라지면 수치가 달라질 수 있다.
- 결과의 Excel·CSV 버튼은 원본 행 없이 변수·그룹·계산 결과와 설정만 내보낸다. 상단 내보내기에서는 현재 작업표 전체도 선택할 수 있다. 그래프 오른쪽 도구로 PNG를 저장한다.

## 네트워크 자료 가져오기
1. 기존 모니터링 도구에서 **한 회선**의 동일 간격 자료를 CSV 또는 XLSX로 내보낸다. 장비 연결이나 자동 수집은 사용하지 않는다. [혼합 단위 합성 예제](examples/datasets/network-rates.csv)로 먼저 시험할 수 있다.
2. **데이터 가져오기**에서 파일을 열고 시트·첫 행을 확인한다. 시각, 수신·송신 후보를 열 이름과 값 유형으로 제안한다. 자동 감지가 되지 않으면 **데이터 유형 → 네트워크 트래픽**을 선택한다. 한 방향만 있어도 된다.
3. 수신과 송신은 측정 장비 기준이다. 시각은 날짜를 포함한 값(예: 2026-05-12 10:00)을 사용한다. 시각 없이 행 순서를 쓰면 간격을 검사할 수 없다. 후보가 여러 개이거나 단위가 비어 있으면 열과 단위를 직접 선택한다. 단위는 bps, Kbps, Mbps, Gbps, MB/s를 지원한다. 1 MB/s는 8 Mbps다.
4. **가져오기 확정 → 분석하기**에서 측정값을 수신 또는 송신으로 전환한다. 선택한 방향의 단위가 적용된다. 실제 회선 용량과 목표 사용률을 확인한 뒤 실행한다. 합성 예제의 수신 최대는 470 Mbps, 송신 최대는 64 Mbps다.
5. 같은 열의 자료를 이어 붙이면 기존 연결과 단위를 유지한다. 원자료 단위도 같은지 확인한다. 교체하거나 기존 버전을 복구하면 해당 버전의 연결을 사용한다.

사용률, 패킷 수, 누적 옥텟 값은 전송률로 분석할 수 없다. 단위가 셀에 섞인 값은 수치만 있는 열로 정리하고, 누적량은 외부에서 구간별 전송률로 변환한다. 열 이름만으로 모든 누적량을 식별할 수 없으므로 내보내기 설정을 확인한다. 표를 먼저 정리하려면 **일반 표**로 가져올 수 있다.

### 업데이트 후 CSV 미리보기
화면이 비어 있으면 브라우저를 강력 새로고침한다. 이전 서버 안내가 보이면 일반 표 가져오기는 계속 사용할 수 있다. 네트워크 열 자동 인식을 사용하려면 작업을 저장하고 Data Studio 서버를 종료한 뒤 다시 실행한다. Ubuntu에서는 실행 터미널에서 Ctrl+C를 누르고 프로젝트 폴더에서 `.venv/bin/python run.py`를 실행한다. Windows에서는 Stop.ps1과 Start.ps1을 순서대로 실행한다. 새로 열린 탭을 사용한다.

## 소스 실행과 검증
다른 Ubuntu 환경에서는 일반 사용자용 Python 가상환경, Node 24, Rscript와 jsonlite가 필요하다. 이 개발 PC의 .tools와 .venv는 Git에 포함하지 않는다.

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-dev.txt
(cd apps/frontend && npm ci --ignore-scripts --no-audit && npm run build)
python run.py
```

```bash
python -m pytest -q
python -m tests.e2e.verify_release
python -m playwright install chromium
python -m tests.e2e.browser
python -m scripts.benchmark
```

## 한계와 문서
현재 한도는 6 MiB, 50,000행, 128열, 250,000셀, 셀당 8,192자이며 먼저 도달한 제한을 적용한다. 한 페이지 80행, 기록 목록은 최근 분석 50건·데이터 버전 100개다. 편집마다 전체 작업표를 별도 저장하므로 큰 표를 자주 편집하면 DB가 커진다. 분석 프로세스는 한 번에 한 개, 20초 제한과 512 MiB RSS 감시가 적용된다. OS 수준의 완전한 격리는 아니다. 자동 분석 AI, 다중회귀, 시계열 예측, 범용 대시보드·보고서 빌더, Excel 수식 계산, EXE·MSI 설치는 구현하지 않았다.

[검증 범위](docs/VERIFICATION.md) · [벤치마크](docs/BENCHMARK.md) · [보안](SECURITY.md) · [기술 결정](docs/TECHNOLOGY.md) · [라이선스](THIRD_PARTY_LICENSES.md) · [로드맵](ROADMAP.md) · [개발 기록](DEVELOPMENT_LOG.md)
