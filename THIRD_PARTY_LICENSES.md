# 외부 구성 요소 검토

2026-12-14 개발용 검토다. 이 문서로 유료 판매나 재배포가 승인되는 것은 아니다. [의존성 목록](docs/DEPENDENCIES.md), [Windows 해시 잠금](requirements-win.lock), [Ubuntu 시험 환경](docs/tested-linux.txt), [npm 잠금](apps/frontend/package-lock.json)에 버전과 범위를 기록했다.

## 웹 배포본
번들에 포함된 코드의 고지와 원문은 docs/notices에 보관한다. 빌드한 웹 파일만 별도로 전달하더라도 관련 고지를 함께 제공한다.

| 구성 요소 | 검토한 조건 |
| --- | --- |
| React, React DOM, scheduler | MIT. 저작권과 허가문 유지 |
| Lucide React | ISC 및 Feather 유래 MIT 부분 포함. 양쪽 고지 유지 |
| Apache ECharts | Apache-2.0. LICENSE, NOTICE, D3 관련 고지, 수정 시 변경 사실 표시 및 특허 조건 검토 |
| zrender | BSD-3-Clause. 고지와 면책문 유지, 이름을 보증에 사용하지 않음 |
| tslib | 0BSD, 동봉된 고지 그대로 유지 |
| TypeScript, Vite, Prettier | 개발 도구. TypeScript의 Apache-2.0 및 나머지 MIT와 빌드 산출물의 잔존 코드를 배포 전 재확인 |

로컬 운영체제에 설치된 글꼴만 조회한다. 외부 폰트 파일은 제공하지 않는다. [Lucide 라이선스](https://lucide.dev/license)와 [ECharts 원문](https://github.com/apache/echarts/blob/master/LICENSE)을 참고한다.

## 런타임
- Python은 사용자 설치본을 쓴다. Python 자체를 포함하는 경우 [PSF 라이선스](https://docs.python.org/3/license.html)와 전체 고지 및 변경 요약 의무를 검토한다. FastAPI, Pydantic, Uvicorn, NumPy, SciPy, openpyxl, python-multipart, psutil 및 전이 패키지의 라이선스는 버전별 목록에서 확인한다. 별도 wheel 묶음을 배포할 경우 내장 BLAS, Fortran 런타임, 이중 라이선스 및 소스 제공 조건까지 각 wheel의 원문을 검사해야 한다.
- [R](https://www.r-project.org/Licenses/)은 GPL 조건을 따르는 독립 설치본으로 사용한다. R 자체와 패키지 바이너리는 이 개발 ZIP에 포함하지 않는다. [jsonlite](https://cran.r-project.org/package=jsonlite)는 MIT와 동봉 LICENSE를 확인한다. R 및 GPL 구성 요소를 함께 제공할 경우 정확한 버전의 완전한 대응 소스와 라이선스·수정 고지의 제공 방식 및 결합 저작물 여부를 별도 검토한다. 프로세스 경계만으로 적용 여부를 확정할 수 없다. [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation)
- SQLite는 Python 제공본을 쓴다. R 패키지 모음, DuckDB, ML 패키지, 데스크톱 셸, 외부 AI SDK는 번들에 포함하지 않는다. 향후 채택 시 다시 심사한다.
- 테스트는 R datasets의 iris를 실행 시 로컬에서 읽는다. 해당 데이터셋을 ZIP에 넣지 않는다. examples에 포함된 두 CSV는 이 프로젝트에서 만든 합성 예제다.

## 확인 범위
npm audit 전체와 운영 의존성 모두 공지 0건이었다. PyPI 버전별 공개 응답의 미철회 공지 목록을 확인했다. 이는 코드 감사나 Windows 런타임 취약점 검사를 대체하지 않는다. 실제 배포 시 공급망, 지원 기간, 구성 요소별 라이선스 원문과 보안 공지를 다시 확인한다.

## 2026-12-15 · 개발 기록 동기화
Network.Log 동기화는 개발 호스트의 Python 표준 라이브러리와 기존 Git 명령을 사용한다. 예약 실행용 설정은 사용자 환경의 systemd용이다. 검증에는 기존 pytest를 사용하며 앱의 런타임 의존성과 배포용 고지는 변경하지 않았다.

## 2026-12-15 · 네트워크 파일 가져오기
기존 Python 표준 라이브러리, Pydantic과 React를 사용했다. 혼합 단위 예제는 직접 생성한 합성 자료다. 외부 라이브러리와 데이터셋을 추가하지 않았다.

CSV 미리보기 호환성 수정은 기존 React 오류 경계와 기존 시험 도구를 사용한다. 추가 의존성은 없다.

## 2026-12-15 · 방향별 트래픽 분석
기존 R 통계 함수, NumPy, Python 표준 라이브러리와 Apache ECharts의 범례 기능을 사용한다. 14일 예제는 직접 생성한 합성 표본이다. 추가 배포 의존성은 없다.

## 2026-12-15 · 중소기업 계약 예제
[LG U+ 오피스넷 단독 요금표](https://www.lguplus.com/biz/all/telecom/internet-cctv/officenet/B000000005)에서 100M·500M·1G의 약정별 IP당 부가세 포함 월요금과 고정 IP 이용 조건을 확인했다. 예제 상황과 계산 코드는 자체 작성했고 로고, 이미지와 페이지 원문은 포함하지 않았다. 앱 실행 중 요금 조회는 하지 않는다. 배포 전 요금 변동과 이용 조건을 다시 확인한다. 추가 의존성은 없다.

## 2026-12-15 · 회선 증설 검토서
기존 React와 Lucide, 브라우저의 파일 저장 기능을 사용했다. HTML은 직접 작성한 문구와 스타일, 로컬 계산 결과로 구성하며 외부 리소스를 호출하지 않는다. 추가 런타임 의존성은 없다.

## 2026-12-15 · Network.Log 화면 기록

기존 개발용 Playwright Chromium, pytest, Node와 Python 표준 라이브러리를 사용했다. 별도 브라우저 바이너리와 추가 패키지를 앱에 넣지 않았다. 보관 PNG는 기존 합성 예제 시험에서 직접 촬영한 제품 화면이다. 외부 게시 전 촬영본과 고지 조건을 확인한다.

## 2026-12-15 · 월별 회선 비교
기존 React, Lucide, FastAPI, R과 Python 엔진을 사용했다. 예제는 앱에서 직접 생성하는 합성 데이터이며 통신사명은 편집 가능한 예시 표기다. 통신사 로고와 고객 자료를 넣지 않았고 새 의존성을 추가하지 않았다.

## 2026-12-15 · 종합 운영 보고서
기존 Python 표준 라이브러리, React·Lucide와 브라우저의 HTML 저장 기능을 사용한다. 정적 렌더링 시험은 기존 TypeScript와 React DOM을 사용한다. 추가 패키지나 외부 서식·요금 데이터는 도입하지 않았다.

## 2026-12-15 · 공통 보고서 미리보기
기존 React, React DOM, Lucide, 브라우저 기본 대화상자와 파일 저장 기능을 사용한다. 정적 렌더링에는 기존 Node와 TypeScript를 사용한다. 별도 체험용 HTML은 같은 구성요소와 합성 자료를 사용하며 외부 배포 전 번들 고지를 확인한다. 새 의존성은 없다.

## 2026-12-15 · 회선 증설 투자 검토
기존 React, TypeScript와 브라우저의 HTML 저장 기능을 사용한다. 업체명은 수정 가능한 입력 예시다. A·B·C의 연습용 견적과 월 손실 절감액은 기능 시험을 위해 만든 가정이다. 외부 요금 자료, 견적서 또는 신규 의존성을 추가하지 않았다.

## 2026-12-16 · 보고서 출력 검증
앱의 실행 의존성은 그대로다. Ubuntu 개발 호스트에서 Poppler의 pdfinfo와 pdftotext로 판형·쪽 수·본문을 검사한다. 별도 교차 확인에는 설치된 LibreOfficeKit과 Poppler를 사용했다. 예시 PDF에서는 Ghostscript로 변환기가 추가한 메모를 제외했다. 이 도구들을 배포본에 넣지 않는다. 로컬 체험용 HTML에 React, React DOM, scheduler 및 Lucide React의 고지 원문을 포함했다.

## 2026-12-16 · 월별 사용률과 검토 용량 판정
기존 TypeScript 수치 계산과 React 렌더링을 사용했다. 새 의존성이나 외부 데이터를 추가하지 않았다. 갱신한 로컬 합성 체험판의 고지 원문을 설치된 패키지의 라이선스와 다시 대조했다.

## 2026-12-16 · 데이터 해설과 인쇄

기본 요약과 1차원 K-평균은 Python 표준 라이브러리, 화면은 기존 React·Lucide 및 브라우저의 인쇄 기능을 사용한다. 합성 체험판에 React, React DOM, scheduler 및 Lucide React의 고지 원문을 포함했다. 선택형 GGUF 해설은 사용자가 별도로 준비한 llama-cpp-python과 대화 모델을 이용한다. 해당 패키지와 네이티브 라이브러리, 모델 가중치는 프로젝트와 체험판에 포함하지 않았다. 재배포 전 각 구성 요소의 실제 버전과 모델 사용 조건을 별도로 확인한다.

## 2026-12-16 · 한국어 로컬 모델 연결

개발 PC에서 선택 설치한 llama-cpp-python 0.3.38의 배포 메타데이터에는 MIT가 명시되어 있다. [Qwen2.5 1.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) 모델 카드의 라이선스 표기는 Apache-2.0이다. 사용한 파일은 [Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/qwen2.5-1.5b-instruct-q4_k_m.gguf)이며 별도로 내려받아 Git 제외 디렉터리에 저장한다. 소스와 예제에 모델을 포함하지 않는다. 패키징 시에는 런타임과 네이티브 의존성, 모델에 대한 고지 및 재배포 조건을 다시 확인한다.

## 2026-12-21 · 편집 및 보고서 검증

기존 React와 Playwright 환경을 사용했다. 이번 수정에서 새 패키지나 모델을 추가하지 않았다. Chromium과 PDF 검사 도구는 개발 환경에서만 사용했다.
