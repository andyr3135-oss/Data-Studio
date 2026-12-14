# 기술 선택 기록

## 채택
배포처 문서·메타데이터, 패키지 관리자 설치와 실제 실행을 함께 점검했다. 의존성 범위만으로 호환성을 단정하지 않는다. 개발일의 레지스트리와 웹 문서가 가리키는 버전은 다를 수 있다. 버전 고정은 실제 설치된 패키지 및 Windows용 휠을 기준으로 한다.

- [React](https://react.dev/versions) 19, [Vite](https://vite.dev/guide/) 8, TypeScript 5.9.3. Node 24.15.0에서 빌드했다. 배포 ZIP은 빌드 결과를 포함하므로 실행 시 Node가 필요 없다. [Node 지원 주기](https://nodejs.org/en/about/previous-releases)
- [FastAPI](https://fastapi.tiangolo.com/), [Pydantic](https://docs.pydantic.dev/latest/), Uvicorn. 단일 프로세스 루프백 API. Ubuntu에서는 Python 3.10의 배포판 환경을 활용했고 Windows는 [Python 3.12 x64](https://docs.python.org/3.12/using/windows.html)를 목표로 한다. 플랫폼별 실제 설치 후보는 별도 목록으로 분리했다.
- [openpyxl](https://openpyxl.readthedocs.io/en/stable/) 3.1.5, defusedxml 및 zipfile 사전 검사로 XLSX를 읽는다. CSV와 JSON은 표준 라이브러리, 수치 계산은 [NumPy](https://numpy.org/doc/stable/), [SciPy](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.ttest_ind.html)와 [Rscript](https://stat.ethz.ch/R-manual/R-devel/library/utils/html/Rscript.html)에서 수행한다. R은 stats 및 jsonlite만 사용한다. [R t.test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/t.test.html)와 Welch 양측 검정 옵션을 대조했다. 로컬 Ubuntu R 4.1.2는 연동 시험용이다. Windows 배포 시 [공식 Windows R](https://cran.r-project.org/bin/windows/base/)의 지원 버전을 새로 확인한다.

## 보류
- Tailwind, shadcn/ui, Radix UI는 CSS 토큰과 native dialog·select로 시작해 필요할 때 검토한다. 거대한 상태 트리나 원격 캐시가 없어 Zustand와 TanStack Query도 보류한다. [AG Grid Community](https://www.ag-grid.com/react-data-grid/community-vs-enterprise/)의 기능 경계와 라이선스는 대량 편집 단계에 재검토한다.
- pandas·Polars·Arrow·DuckDB, Statsmodels·scikit-learn, tidyverse와 개별 확장 R 패키지는 현재 설치하지 않는다. 파일 크기 증가, 시계열, 다중회귀, ML 단계에서 실제 선택한 버전별로 호환성·지원 상태·라이선스를 검토한다.
- [Tauri 2](https://v2.tauri.app/start/prerequisites/)는 WebView2와 빌드 툴체인, Electron은 별도 런타임의 업데이트 비용을 고려해 보류한다. Windows 10, WebView2와 설치 패키지는 아직 검증하지 않았다.
