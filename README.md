# 취합함

학교 교직원에게 받아야 하는 것(연수 이수 현황, 파일, 표 입력)을 한곳에서 요청하고 모으는 앱입니다.
구글 계정이 없어도 이름과 비밀번호로 로그인하며, 자료는 학교 관리자의 구글 드라이브에 저장됩니다.
지금은 1단계(로그인, 계정 일괄 발급, 관리 화면)까지 들어 있습니다.

- 설계서: [docs/superpowers/specs/2026-12-18-school-collection-app-design.md](docs/superpowers/specs/2026-12-18-school-collection-app-design.md)
- 설치 안내(관리자용): [docs/install.md](docs/install.md)

## 폴더

| 폴더 | 내용 |
|---|---|
| `web/` | 화면. 빌드 없이 그대로 깃허브 페이지에 올라갑니다. `web/schools.json`에 학교별 뒷단 주소를 적습니다. |
| `backend/src/core/` | 로그인·계정·설정 로직. 구글 서비스에 기대지 않아 Node에서 시험합니다. |
| `backend/src/gas/` | 구글 앱스 스크립트 연결부(시트 읽기·쓰기, `doPost`, 설치 함수). |
| `backend/dist/Code.gs` | `npm run build`로 만드는 파일. 앱스 스크립트에 붙여 넣습니다. (저장소에는 넣지 않습니다.) |
| `docs/` | 설계서, 구현 계획, 화면 시안, 설치 안내. |

## 개발

Node 22 이상이 필요합니다. 설치할 패키지는 없습니다(브라우저 시험만 Playwright가 필요합니다).

```bash
npm test            # 로직 시험
npm run test:e2e    # 브라우저 흐름 시험
npm run build       # backend/dist/Code.gs 만들기
```

## 연습용(데모) 화면

구글 시트 없이 내 컴퓨터에서 화면을 눌러 볼 수 있습니다. 자료는 브라우저 탭 안에만 있고 탭을 닫으면 사라집니다.

```bash
node web/test/server.js
```

출력된 주소(`http://127.0.0.1:8080/web/index.html?s=demo`)를 열고 가짜 계정 `김하늘` / `0123`(관리자)로 로그인합니다. 다른 가짜 계정: `박서연`/`4821`, `정다은`/`0007`. 연습용 화면은 내 컴퓨터 주소에서만 열립니다.

## 지킬 것

- 실제 교직원 이름·전화번호·이수증을 저장소에 넣지 않습니다. 시험 자료는 가짜 이름만 씁니다.
- 비밀번호·토큰·API 키를 코드나 문서에 적지 않습니다.
