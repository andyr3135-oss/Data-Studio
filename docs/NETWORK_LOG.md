# Data Studio와 Network.Log

이 개발 호스트에서만 실행한다. 앱 실행, 사용자 데이터 가져오기, 분석과 내보내기는 전송을 유발하지 않는다. Portfolio-Data의 README.md가 공개 기록 관리 기준이다. 웹사이트가 이 저장소를 읽는 시점은 별도다.

## 작업 단위
공개 요약은 커밋된 portfolio/project.json과 portfolio/roadmap.json에서 가져온다. 검증 환경과 미검증 범위를 함께 적고 로드맵이 바뀐 날의 커밋 날짜로 updated_on을 지정한다. portfolio/history.json은 연동 전 7건의 검토된 이력으로 고정한다. 이후 기록은 완료 커밋 끝에 빈 줄 뒤 아래 세 줄을 사용한다.

```text
Portfolio-Change: 문제 원인과 해결 방법을 공개 가능한 문장으로 작성
Portfolio-Verification: 실제로 수행한 시험과 남은 검증을 작성
Portfolio: 같은 날 중복되지 않는 공개 제목
```

본문과 파일 목록은 전송하지 않는다. 검증 문구가 없으면 별도 확인이 필요하다고 표시한다. 비공개 개발 커밋 ID는 생략하고 프로젝트·기록일·제목으로 중복을 제거한다. 기록일은 출시일을 뜻하지 않는다. 단계 완료는 모든 하위 기능의 검증 근거와 완료 조건을 사람이 대조한 뒤에만 지정한다. 자유 문장에 들어간 개인정보와 업무상 기밀을 자동으로 모두 탐지할 수 없으므로 커밋 전에 직접 검토한다.

## 실행과 복구
이 호스트에서는 scripts/network-log/post-commit을 .git/hooks/post-commit으로 설치한다. 같은 폴더의 서비스와 타이머는 사용자 범위로 설치한다. main 완료 직후와 매일 한국 시간 23시 00분 45초에 확인하며 다른 브랜치에서는 다음 main 실행까지 대기한다. 사용자 서비스가 비활성인 동안 놓친 예약은 타이머가 다시 시작할 때 확인한다. 미전송 내역이 없으면 원격 통신을 생략한다.

- 수동 재시도는 저장소 루트에서 `python3 scripts/portfolio_sync.py`로 실행한다. 상태는 `systemctl --user status data-studio-portfolio.timer`와 `systemctl --user status data-studio-portfolio.service`로 확인한다.
- 원격 주소, 미완료 커밋, 중복 제목, 민감정보, 로드맵 상태와 근거, 원격 수동 수정 충돌을 확인한다. 기존 변경을 버리거나 강제 전송하지 않는다. 비공개 전송 대기 커밋에 오류가 있으면 원본을 보존하고 승인된 수정 절차를 거친다.
- 별도 Git 인덱스에서 최신 Portfolio-Data 원격 main을 기준으로 JSON 3개만 반영한다. 원격에서 새 커밋을 확인하고 로컬을 fast-forward한 뒤에만 .git/network-log.synced에 마지막 개발 커밋을 기록한다. 실패하면 다음 실행 때 누락분을 다시 읽는다.
- 기능 시험은 격리된 저장소에서 `python -m pytest tests/integration/test_portfolio.py -q`로 수행한다.
