# 취합함 2단계-가(이수증과 현황) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 교직원이 이수증을 올리면 앱이 내용을 읽어 정리하고, 본인은 "내 연수 현황"을, 모두는 "법정꾸러미 현황"을 볼 수 있게 한다.

**Architecture:** 1단계 구조를 그대로 잇는다. 순수 로직(`backend/src/core/`)에 이수증 글자 해석·필수연수·이수 판정을 더하고, 파일 저장과 글자 뽑기는 새 `Files` 인터페이스 뒤에 둔다(구글 드라이브 구현은 `backend/src/gas/files.js`, 시험·데모는 메모리 구현). 화면은 `web/js/views/`에 두 화면을 더한다.

**Tech Stack:** 1단계와 같음(순수 JS 전역 함수, `node:test`, Playwright, 의존성 추가 없음). 구글 쪽은 `DriveApp`과 `UrlFetchApp`(드라이브 REST v3로 PDF·사진을 구글 문서로 바꿔 글자를 얻음).

**Spec:** `docs/superpowers/specs/2026-12-18-school-collection-app-design.md` — 6.4, 7.1(실제 이수증에서 확인한 것 포함), 7.2, 8장. 설계서 11장의 2단계 가운데 **이수증 올리기·읽기, 내 연수 현황, 법정꾸러미 현황**만 다룬다. 취합 요청과 연수 이수 조사·내려받기는 다음 계획(2단계-나)에서 다룬다.

## Global Constraints

- 1단계 계획의 Global Constraints를 모두 잇는다(가짜 이름만, 평문 비밀 금지, 권한 검사는 서버에서, 한국어 문구, 색·글꼴, 버튼 44px, 커밋 꼬리말, 브랜치 `claude/elegant-gauss-sn0dox`).
- 실제 이수증 파일과 거기서 나온 실제 이름·생년월일·이수번호를 저장소에 넣지 않는다. 시험 표본은 가짜 값(이름 `김하늘`, 번호 `가상교연-2026-000001` 꼴, 학교 `가상초등학교`)으로 만든다.
- 생년월일은 읽지도 저장하지도 않는다. 이수증 글자 전체(원문)도 시트에 저장하지 않는다.
- 이수증 파일과 읽은 값은 본인만 본다. 다른 사람(관리자 포함)이 이 단계에서 볼 수 있는 것은 "법정꾸러미 이수 여부와 이수일"뿐이다.
- 이수증 글자는 AI 서비스로 보내지 않는다.
- 올릴 수 있는 파일: PDF, JPG, PNG. 한 파일 10MB(10 × 1024 × 1024 바이트)까지.
- 본인이 **확인**한 이수증만 판정에 쓴다.
- 날짜는 시트에 `YYYY-MM-DD` 글자로, 시간은 분(정수 글자)으로 저장한다.

## 자료 모양

**탭 `필수연수`** 머리글: `이름`, `대상직종`, `주기`, `필요시간`, `찾는낱말`, `꾸러미`

- `대상직종`: 쉼표로 나눈 직종 이름. `전체`면 모든 직종.
- `주기`: 년 수(빈칸은 1). `필요시간`: 분(빈칸 가능). `찾는낱말`: 쉼표로 나눈 낱말(빈칸이면 `이름`을 낱말로 씀). `꾸러미`: `TRUE`면 법정꾸러미 현황에서 세는 연수.
- 기본 줄 16개(모두 `대상직종`=`교원`, `주기`=`1`, `필요시간`=빈칸, `꾸러미`=`TRUE`). `이름`(`찾는낱말`):
  `긴급복지`(긴급복지), `장애인식`(장애인식), `장애인학대`(장애인학대), `부정청탁`(부정청탁,청탁금지), `부패방지`(부패방지,청렴), `정보공개`(정보공개), `감염병예방`(감염병), `공직자안보`(공직자안보,안보), `인성`(인성), `교육활동침해`(교육활동침해,교권), `아동학대`(아동학대), `학교폭력`(학교폭력), `다문화교육`(다문화), `적극행정`(적극행정), `이해충돌방지`(이해충돌), `4대폭력`(4대폭력,성희롱,성폭력,성매매,가정폭력)

**탭 `이수증`** 머리글: `번호`, `아이디`, `연수명`, `시작일`, `이수일`, `시간`, `이수번호`, `발급기관`, `꾸러미`, `꾸러미연도`, `주제`, `연결연수`, `파일`, `파일이름`, `파일종류`, `올린때`, `확인`

- `번호`: `platform.randomHex(8)`. `주제`: 꾸러미 이수증에 적힌 주제를 다듬은 이름들(쉼표). `연결연수`: 꾸러미가 아닌 이수증이 채우는 필수연수 이름 하나(없으면 빈칸). `파일`: Files가 준 id. `확인`: `TRUE`/`FALSE`.

**Cert 객체**(화면으로 가는 모양): `{id, courseName, startDate, endDate, minutes, certNo, issuer, isPackage, packageYear, topics:[...], course, fileName, uploadedAt, confirmed}` — `minutes`·`packageYear`는 숫자 또는 `null`, 나머지 빈 값은 `''`. 주인 아이디와 파일 id는 화면으로 보내지 않는다.

**Files 인터페이스** (core가 파일을 다루는 유일한 통로)

```js
files.save(ownerId, fileName, mimeType, base64) // -> fileId (문자열)
files.extractText(fileId)                       // -> 뽑은 글자. 못 뽑으면 '' (예외를 던지지 않는다)
files.read(fileId)                              // -> {fileName, mimeType, base64} 또는 null
files.remove(fileId)                            // -> void (없어도 조용히)
```

`handle(request, store, platform, files)` — 네 번째 인자를 더한다. 1단계 action은 `files` 없이도 그대로 돈다.

**새 오류 문구**(모두 code `INVALID`, 따로 적은 것 제외)

| 상황 | message |
|---|---|
| 파일 형식 | `PDF, JPG, PNG 파일만 올릴 수 있습니다.` |
| 크기 초과 | `파일이 10MB보다 큽니다. 더 작은 파일로 올려 주세요.` |
| 빈 파일 | `파일 내용이 비어 있습니다. 다시 골라 주세요.` |
| 연수명 없음 | `연수명을 적어 주세요.` |
| 이수일 형식 | `이수일은 2026-03-22처럼 적어 주세요.` |
| 시작일이 이수일보다 뒤 | `시작일이 이수일보다 뒤입니다.` |
| 시간 형식 | `시간은 분 단위 숫자로 적어 주세요. 예: 25시간이면 1500` |
| 없는 필수연수 | `고른 연수가 기준표에 없습니다. 다시 골라 주세요.` |
| 남의·없는 이수증 | code `NOT_FOUND`, `이수증을 찾을 수 없습니다.` |
| 꾸러미 현황 비공개 | code `FORBIDDEN`, `법정꾸러미 현황은 관리자만 볼 수 있게 설정되어 있습니다.` |

## 파일 구조 (더하거나 고치는 것)

```
backend/src/core/certparse.js      이수증 글자 해석 (순수)
backend/src/core/courses.js        필수연수 읽기, 주제·연수명 맞추기
backend/src/core/status.js         기준 기간, 이수 판정, 꾸러미 판정
backend/src/core/certs.js          올리기·확인·목록·삭제·파일 받기
backend/src/core/router.js         action 더하기 (고침)
backend/src/gas/files.js           Files 구현 (드라이브)
backend/src/gas/sheets.js          SCHEMA·DEFAULT_ROWS에 두 탭 더하기 (고침)
backend/src/gas/main.js            handle에 files 넘기기 (고침)
backend/build.mjs                  새 파일 순서에 넣기 (고침)
backend/test/fixtures/cert-texts.js  가짜 이수증 글자 표본
backend/test/helpers.js            makeMemFiles() 더하기, loadCore에 새 core 파일 (고침)
backend/test/certparse.test.js  courses.test.js  status.test.js  certs.test.js
web/js/views/certs.js              내 이수증 화면
web/js/views/package.js            법정꾸러미 현황 화면
web/js/views/home.js  shell.js     내 연수 현황 카드, 메뉴 열기 (고침)
web/js/app.js  index.html  css/app.css  demo-backend.js (고침)
docs/install.md                    새 버전으로 바꾸는 절차와 확인표 (고침)
```

`loadCore`·`build.mjs`·`demo-backend.js`의 core 읽는 순서: `util, password, accounts, auth, settings, certparse, courses, status, certs, router`.

## Review Focus

1. **뽑힌 글자의 순서가 뒤섞임**: PDF 글자 층은 항목 이름이 먼저 몰려 나오고 값이 뒤에 나온다. 구글 문서 변환은 화면 순서로 나온다. 두 순서 모두에서 같은 값이 읽힌다. → Task 1
2. **주제 이름의 변형**: `다문화5`, `적극행정3시간`, `4대폭력예방`, 줄이 바뀌어 끊긴 `교\n육활동침해`, `공직자안\n보1`이 각각 맞는 필수연수로 이어진다. `장애인식`과 `장애인학대`, `학교폭력`과 `4대폭력`은 서로 섞이지 않는다. → Task 1, 2
3. **남의 이수증 번호로 확인·삭제·파일 받기**: 번호를 알아도 주인이 아니면 `NOT_FOUND`이고 아무것도 바뀌지 않는다. 관리자도 마찬가지다. → Task 4, 5
4. **글자를 못 읽는 파일(사진, 스캔본, 깨진 PDF)과 글자 뽑기 실패**: 파일은 저장되고 빈 칸을 직접 채워 확인할 수 있다. 화면은 "읽지 못했습니다"를 알린다. → Task 4, 7
5. **기준 연도 경계와 미확인 이수증**: 시작일이 `03-01`이면 2026-02-28 이수증은 2025년도에 속한다. 확인하지 않은 이수증과 기간 밖 이수증은 판정에 쓰이지 않는다. → Task 3

---

### Task 1: 이수증 글자 해석

**Files:**
- Create: `backend/src/core/certparse.js`, `backend/test/fixtures/cert-texts.js`, `backend/test/certparse.test.js`
- Modify: `backend/test/helpers.js`(loadCore 순서)

**Interfaces:**
- Produces:
  - `parseCertificateText(text) -> {courseName, startDate, endDate, minutes, certNo, issuer, personName, isPackage, packageYear, packageJob, topics}` — 못 찾은 글자 값은 `''`, `minutes`·`packageYear`는 `null`, `topics`는 `[]`. `text`가 문자열이 아니거나 비어도 같은 모양을 돌려준다(예외 없음).
  - `normalizeTopic(raw) -> string` — 공백을 모두 없애고 끝의 `숫자`와 `숫자+시간`을 뗀다(`다문화5`→`다문화`, `적극행정3시간`→`적극행정`, `4대폭력`→`4대폭력`).

표본(`cert-texts.js`, `module.exports = {SCRAMBLED_2026, SCRAMBLED_2025, VISUAL_2024, PLAIN_COURSE, GARBAGE}`). 값은 가짜로 바꾸되 **줄 순서와 줄바꿈 위치는 실제 이수증과 같게** 둔다.

```
SCRAMBLED_2026 =
이 수 증
위와 같이 이수하였음을 증명합니다.
2026
근 무 기 관 :
직 급 :
성 명 :
생 년 월 일 :
연 수 종 류 :
가상도교육청 가상교육지원
청 가상초등학교
교사
김하늘
90.01.01.
직무연수 (원격과정)
년 3월 22일
제 가상교연-2026-000001 호
이 수 시 간 : 25시간 (1500분)
과 정 명 : (교원)2026년 법정의무연수 꾸러미 과정
I, II (통합)
연 수 기 간 : 2026.03.21.~2026.03.22.
법정의무연수 차 긴급복지, 장애인식, 장애인학대, 부정청탁, 부패방지, 정보공개, 감염병예방, 공직자안보, 인성, 교
육활동침해, 아동학대, 학교폭력, 다문화교육, 적극행정, 이해충돌방지, 4대폭력
```

- `SCRAMBLED_2025`: 같은 순서. 번호 `가상교연-2025-000002`, `23시간4분 (1384분)`, 과정명 `(교원)2025년 법정의무연수 꾸러미 과정` + 다음 줄 `A, B (통합)`, 기간 `2025.06.26.~2025.07.15.`, 주제 두 줄 `긴급복지1,장애인식1,장애인학대1,부정청탁1,부패방지2,정보공개1,감염병예방1, 공직자안` / `보1,인성1,교육활동침해1,아동학대1,학교폭력2,다문화5,적극행정3시간,이해충돌방지1`.
- `VISUAL_2024`: 화면 순서(번호 → `이 수 증` → `과 정 명 : (교원)2024년 법정의무연수 꾸러미` → `성 명 : 김하늘` → `생 년 월 일 : 90.01.01.` → `직 급 : 교사` → `근 무 기 관 : …` → `연 수 기 간 : 2024.03.08.~2024.04.11.` → `연 수 종 류 : 직무연수 (원격과정)` → `이 수 시 간 : 25시간30분 (1530분)` → `법정의무연수 차 아동학대, 4대폭력예방, 부패방지, 긴급복지, 장애인학대, 인성, 부정청탁, 장애인식, 교육활동침해,` / `정보공개, 이해충돌방지, 학교폭력, 통일의식, 다문화5, 공직자안보, 적극행정` → `위와 같이 이수하였음을 증명합니다.` → `2024년 4월 11일` → `가상도교육청 교육연수원장`).
- `PLAIN_COURSE`: 화면 순서, 과정명 `학교폭력 예방 및 대처 역량 강화`, 기간 `2026.05.01.~2026.05.10.`, `이 수 시 간 : 15시간`(괄호 없음), 번호 `가상교연-2026-000003`, 주제 줄 없음.
- `GARBAGE`: `사진 파일\n1234`.

- [ ] **Step 1: 실패하는 시험 작성** (`certparse.test.js`)

  - `뒤섞인 순서(2026)`: `courseName === '(교원)2026년 법정의무연수 꾸러미 과정 I, II (통합)'`, `startDate '2026-03-21'`, `endDate '2026-03-22'`, `minutes 1500`, `certNo '가상교연-2026-000001'`, `isPackage true`, `packageYear 2026`, `packageJob '교원'`, `topics` 길이 16이고 `'교육활동침해'`·`'4대폭력'`·`'다문화교육'` 포함, `'교'`나 `'육활동침해'` 같은 조각 없음.
  - `뒤섞인 순서(2025)`: `minutes 1384`, `topics` 길이 15, `'공직자안보'`·`'다문화'`·`'적극행정'` 포함, `'4대폭력'` 없음, 숫자가 붙은 이름 없음.
  - `화면 순서(2024)`: `certNo '가상교연-2024-000004'`(표본 값), `endDate '2024-04-11'`, `minutes 1530`, `personName '김하늘'`, `issuer '가상도교육청 교육연수원'`, `topics`에 `'통일의식'`·`'4대폭력예방'` 포함, `courseName === '(교원)2024년 법정의무연수 꾸러미'`.
  - `일반 연수`: `isPackage false`, `packageYear null`, `topics []`, `minutes 900`, `courseName '학교폭력 예방 및 대처 역량 강화'`.
  - `못 읽는 글자`: `GARBAGE`, `''`, `null`, `undefined` 모두 예외 없이 빈 결과(`courseName ''`, `minutes null`, `isPackage false`).
  - `생년월일을 돌려주지 않는다`: 모든 표본에서 `JSON.stringify(결과)`에 `90.01.01`이 없다.
  - `normalizeTopic`: 위 세 가지 예 + `' 공직자 안보1 '` → `'공직자안보'`.

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (`core.parseCertificateText is not a function`)
- [ ] **Step 3: 구현.** 줄 순서에 기대지 않고 값의 모양으로 찾는다.
  - 이수번호 `제\s*(\S+-\d{4}-\d+)\s*호`
  - 기간 `(\d{4})\.(\d{2})\.(\d{2})\.?\s*~\s*(\d{4})\.(\d{2})\.(\d{2})`
  - 시간: 먼저 `\((\d+)\s*분\)`, 없으면 `(\d+)\s*시간(?:\s*(\d+)\s*분)?`을 분으로 환산
  - 과정명: `과\s*정\s*명\s*:` 뒤부터 다음 항목 이름(`성\s*명`, `생\s*년`, `직\s*급`, `근\s*무`, `연\s*수\s*기\s*간`, `연\s*수\s*종\s*류`, `이\s*수\s*시\s*간`, `법정의무연수\s*차`) 앞까지. 줄바꿈은 빈칸 하나로.
  - 주제: `법정의무연수\s*차` 뒤부터 `위와 같이` 또는 글 끝 앞까지에서 공백·줄바꿈을 모두 없앤 뒤 쉼표로 나누고 `normalizeTopic`. 빈 것은 버린다.
  - 꾸러미: 공백을 없앤 과정명에 `법정의무연수`와 `꾸러미`가 모두 있음. 연도는 과정명의 `(\d{4})년`, 없으면 `endDate`의 연도. 직종은 과정명 맨 앞 `(…)`.
  - 성명: `성\s*명\s*:\s*([가-힣]{2,5})`(못 찾으면 `''`). 발급기관: `연수원`으로 끝나는 한글·빈칸 낱말 묶음의 마지막 것(`장`은 뗀다).
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add certificate text parser"`

---

### Task 2: 필수연수 기준표

**Files:**
- Create: `backend/src/core/courses.js`, `backend/test/courses.test.js`
- Modify: `backend/src/gas/sheets.js`(SCHEMA, DEFAULT_ROWS), `backend/test/sheets.test.js`

**Interfaces:**
- Consumes: `normalizeTopic` (Task 1), `store.readAll`
- Produces:
  - `TAB_COURSES = '필수연수'`, `DEFAULT_COURSES`(위 16줄, 시트 줄 모양의 객체 배열 — `sheets.js`의 DEFAULT_ROWS와 데모가 함께 쓴다)
  - `listCourses(store) -> Array<{name, jobs:[...]|'전체', cycleYears, minutes|null, keywords:[...], inPackage}>` — 이름이 빈 줄은 무시, `주기`가 1 미만·숫자 아님이면 1.
  - `courseAppliesTo(course, jobType) -> boolean`
  - `matchTopic(courses, topic) -> course.name | ''` — `normalizeTopic(topic)`이 어떤 연수의 낱말(2자 이상)을 **포함**하면 그 연수. 여럿이면 가장 긴 낱말이 맞은 연수.
  - `matchCourseName(courses, courseName) -> course.name | ''` — 공백을 없앤 연수명에 같은 규칙.

- [ ] **Step 1: 실패하는 시험 작성**
  - `기본 기준표는 16개이고 모두 교원 대상 꾸러미 연수다`
  - `주제 맞추기`: `다문화5`→`다문화교육`, `4대폭력예방`→`4대폭력`, `장애인식1`→`장애인식`, `장애인학대`→`장애인학대`, `학교폭력2`→`학교폭력`, `통일의식`→`''`, `교`→`''`.
  - `연수명 맞추기`: `학교폭력 예방 및 대처 역량 강화`→`학교폭력`, `수업 나눔 직무연수`→`''`.
  - `대상직종`: `전체`는 모든 직종 true, `교원, 일반직`은 공무직 false. 빈칸은 누구에게도 false.
  - `관리자가 고친 줄`: 이름 빈 줄 무시, `주기` `2`→2, `abc`→1, `필요시간` `60`→60, 빈칸→null, `찾는낱말` 빈칸이면 이름이 낱말, `꾸러미` 빈칸은 false.
  - `sheets.test.js`: `ensureTabs`가 `필수연수`(기본 16줄)와 `이수증`(머리글만) 탭을 만든다. 이미 `필수연수` 탭이 있으면 줄을 더하지 않는다.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add required-course table and topic matching"`

---

### Task 3: 기준 기간과 이수 판정

**Files:**
- Create: `backend/src/core/status.js`, `backend/test/status.test.js`

**Interfaces:**
- Consumes: `listCourses`, `courseAppliesTo`, `matchTopic` (Task 2). 이수증은 **시트 줄 모양**(`{아이디, 이수일, 꾸러미, 주제, 연결연수, 확인, …}`)으로 받는다.
- Produces:
  - `periodOf(yearStart, year) -> {year, from, to, label}` — `yearStart`는 `MM-DD`. `from`=`year-MM-DD`, `to`=그다음 해 시작 전날. `label`은 시작이 `01-01`이면 `2026년`, 아니면 `2026학년도`.
  - `currentYear(yearStart, now) -> number` — `now`가 속한 기준 연도.
  - `judgeCourse(course, certRows, person, period) -> {state, date, minutes, certNo, via, certId, short}` — `state`는 `'이수'`/`'미이수'`/`'해당 없음'`. `via`는 `'꾸러미'`/`'개별'`/`''`. 인정 범위는 `period.to`에서 거슬러 `course.cycleYears`년(시작은 `period.from`에서 `cycleYears-1`년 앞). 근거가 여럿이면 이수일이 가장 늦은 것. `short`는 `course.minutes`가 있고 근거가 **개별** 이수증이며 그 시간이 모자랄 때만 true.
  - `myStatus(courses, certRows, person, period) -> Array<{course, …judgeCourse 결과}>` — 본인 직종에 해당하는 연수만, 기준표 순서.
  - `packageStatus(courses, certRows, person, period) -> {state, done, total, missing:[...], date}` — 꾸러미 연수(`inPackage`) 가운데 본인 직종 것이 대상. 대상이 없으면 `'해당 없음'`. 모두 이수면 `'이수'`. 일부면: 기간 안에 확인된 꾸러미 이수증이 있으면 `'이수 · 빠진 연수 N개'`, 없으면 `'일부 이수 (done/total)'`. 하나도 없으면 `'미이수'`. `date`는 기간 안 꾸러미 이수증의 이수일(없으면 `''`).

사람이 연수 C를 채우는 이수증: `아이디`가 그 사람, `확인`이 참, `이수일`이 인정 범위 안이고, (`꾸러미`가 참이면 `주제` 가운데 `matchTopic`이 C인 것이 있음) 또는 (`연결연수`가 C).

- [ ] **Step 1: 실패하는 시험 작성** (기준표는 `DEFAULT_COURSES`에 `{이름:'심폐소생술', 대상직종:'전체', 주기:'2', 필요시간:'240', 찾는낱말:'심폐소생', 꾸러미:''}` 한 줄을 더해 쓴다)
  - `periodOf`: `('01-01', 2026)` → `2026-01-01`~`2026-12-31`, `2026년`. `('03-01', 2026)` → `2026-03-01`~`2027-02-28`, `2026학년도`. `('03-01', 2027)`의 `to`는 `2028-02-29`.
  - `currentYear`: `('03-01', 2026-02-28)` → 2025, `('03-01', 2026-03-01)` → 2026, `('01-01', 2026-12-18)` → 2026.
  - `꾸러미 이수증 한 장이 주제에 적힌 연수를 모두 채운다`(2026 주제 16개 → 교원 `packageStatus.state '이수'`, `done 16`, `via '꾸러미'`).
  - `주제에 없는 연수는 빠진 연수로 센다`(2025 주제 → `'이수 · 빠진 연수 1개'`, `missing ['4대폭력']`).
  - `빠진 연수를 개별 이수증으로 채우면 이수가 된다`.
  - `꾸러미 없이 개별만 3개` → `'일부 이수 (3/16)'`. 하나도 없음 → `'미이수'`.
  - `확인하지 않은 이수증은 쓰지 않는다`, `기간 밖 이수증은 쓰지 않는다`(2025-12-31 이수증은 2026년에 미이수), `남의 이수증은 쓰지 않는다`.
  - `기준 연도 시작이 03-01이면 2026-02-28 이수증은 2025학년도에 속한다`.
  - `공무직은 교원 연수가 해당 없음`: `packageStatus.state '해당 없음'`, `myStatus`에는 `심폐소생술`만.
  - `주기 2년`: 2025-06-01 `심폐소생술` 이수증이 2026년에 `'이수'`, 2024-06-01 것은 `'미이수'`.
  - `시간 부족 표시`: 개별 `심폐소생술` 120분 → `state '이수'`, `short true`. 꾸러미로 채운 연수는 `short false`.
  - `근거가 둘이면 늦은 이수일`.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 3: 구현** (날짜는 `YYYY-MM-DD` 글자 비교로 충분하다. 달력 계산은 `Date.UTC`만 쓴다.)
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add completion and package status rules"`

---

### Task 4: 이수증 올리기·확인·삭제

**Files:**
- Create: `backend/src/core/certs.js`, `backend/test/certs.test.js`
- Modify: `backend/test/helpers.js`

**Interfaces:**
- Consumes: `parseCertificateText`, `listCourses`, `matchCourseName`, `matchTopic`, `normalizeId`, Files 인터페이스
- Produces:
  - `helpers.makeMemFiles(textById?) -> files` + `files.items`(저장된 것 들여다보기), `files.setText(text)`(다음 `extractText`가 돌려줄 글자), `files.failExtract()`(다음 `extractText`가 예외를 던지게)
  - `TAB_CERTS = '이수증'`, `MAX_FILE_BYTES = 10485760`, `ALLOWED_TYPES = ['application/pdf','image/jpeg','image/png']`
  - `toCert(row) -> Cert`
  - `uploadCertificate(store, platform, files, user, payload{fileName, mimeType, base64}) -> ok({cert, read, nameMismatch}) | fail` — 검사 → `files.save` → `files.extractText`(예외는 잡아 `''`로) → 해석 → `확인 FALSE`로 줄 추가. `read`는 연수명을 읽었으면 true. `nameMismatch`는 읽은 성명이 있고 `normalizeId`한 값이 `user.id`와 다를 때 true. 꾸러미가 아니면 `연결연수`에 `matchCourseName` 결과.
  - `confirmCertificate(store, user, payload{id, courseName, startDate, endDate, minutes, certNo, issuer, isPackage, packageYear, topics, course}) -> ok({cert}) | fail` — 주인만. 값 검사 뒤 줄을 고치고 `확인 TRUE`. `isPackage`면 `course`는 빈칸으로, 아니면 `topics`·`packageYear`를 비운다. `packageYear`가 비었으면 `endDate`의 연도. 이미 확인한 것도 다시 고칠 수 있다.
  - `listCertificates(store, user) -> ok({certs})` — 내 것만, 올린 때가 늦은 순.
  - `deleteCertificate(store, files, user, id) -> ok({}) | fail` — 주인만. 줄과 파일을 지운다.
  - `certificateFile(store, files, user, id) -> ok({fileName, mimeType, base64}) | fail` — 주인만.

파일 크기는 base64 길이에서 계산한다(`floor(len*3/4) - 패딩 수`). `fileName`은 길이 100자로 자르고 `/`·`\`를 `_`로 바꾼다.

- [ ] **Step 1: 실패하는 시험 작성**
  - `올리면 읽은 값이 미확인으로 저장된다`(`SCRAMBLED_2026` → `cert.isPackage true`, `topics` 16, `confirmed false`, `read true`, 시트 줄의 `아이디`가 올린 사람).
  - `시트에 생년월일과 글자 원문이 남지 않는다`(줄 전체를 이어 붙인 글자에 `90.01.01` 없음).
  - `글자를 못 읽어도 저장된다`(`setText('')` → `ok`, `read false`, 빈 값. `failExtract()`도 같은 결과).
  - `일반 연수는 필수연수에 이어진다`(`PLAIN_COURSE` → `course '학교폭력'`).
  - `다른 사람 이름의 이수증은 알려 준다`(박서연이 김하늘 표본을 올림 → `nameMismatch true`, 저장은 됨).
  - `형식·크기·빈 파일 거절`(`text/plain`, 10MB+1바이트, `base64 ''` → 위 문구, 파일이 저장되지 않음).
  - `확인하면 고친 값이 저장되고 판정에 쓰인다`(확인 전 `packageStatus` `'미이수'` → 확인 뒤 `'이수'`).
  - `확인 값 검사`: 연수명 빈칸, 이수일 `2026.3.22`, 이수일 `2026-02-30`, 시작일이 뒤, 시간 `-5`·`abc`, 없는 연수 이름 → 각 문구. 실패하면 줄이 바뀌지 않는다.
  - `꾸러미가 아니면 주제를 비운다 / 꾸러미면 연결연수를 비운다`.
  - `남의 이수증은 확인·삭제·받기 모두 NOT_FOUND이고 아무것도 바뀌지 않는다`(관리자 김하늘이 박서연 것에 시도).
  - `삭제하면 줄과 파일이 함께 사라진다`, `목록에는 내 것만 늦게 올린 순으로 나온다`, `파일 받기는 올린 내용 그대로 돌려준다`.
  - `Cert 객체에 주인 아이디와 파일 id가 없다`.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add certificate upload, confirm and delete"`

---

### Task 5: 요청 분배와 권한

**Files:**
- Modify: `backend/src/core/router.js`, `backend/test/router.test.js`

**Interfaces:**
- Consumes: Task 2~4의 함수, `getSettings`, `listStaff`
- Produces: `handle(request, store, platform, files)`와 action(모두 `auth: true`, 첫 비밀번호 변경 전에는 불가):

| action | payload | data |
|---|---|---|
| `cert.upload` | `{fileName, mimeType, base64}` | `{cert, read, nameMismatch}` |
| `cert.list` | — | `{certs}` |
| `cert.confirm` | Task 4의 payload | `{cert}` |
| `cert.delete` | `{id}` | `{}` |
| `cert.file` | `{id}` | `{fileName, mimeType, base64}` |
| `courses.list` | — | `{courses:[{name, inPackage, applies}]}` (`applies`: 내 직종 해당 여부) |
| `status.mine` | `{year?}` | `{period, years, rows:[{course, state, date, minutes, via, short}], package:{state, done, total, missing, date}}` |
| `status.package` | `{year?}` | `{period, years, public, rows:[{id, jobType, state, date}]}` |

- `year`가 없거나 정수가 아니면 `currentYear`. `years`는 고를 수 있는 연도 `[올해, 올해-1, 올해-2]`. 범위 밖 `year`는 `INVALID` `볼 수 있는 연도가 아닙니다.`
- `status.package`: 계정 상태가 `사용 중`·`첫 로그인 전`·`잠김`인 사람만, 명단 순서. `packagePublic`이 false이고 관리자가 아니면 `FORBIDDEN`(위 문구). 응답에는 이름·직종·상태·이수일만 싣는다(`missing`, 시간, 이수번호, 파일 없음).
- `status.mine`의 `rows`에는 `certNo`·`certId`를 싣지 않는다.

- [ ] **Step 1: 실패하는 시험 작성**
  - `로그인 없이 cert.* / status.* 는 AUTH`, `첫 비밀번호 변경 전에는 MUST_CHANGE_PASSWORD`.
  - `올리고 → 확인하고 → status.mine에 이수로 보인다`(handle만으로 끝까지).
  - `status.package: 모두에게 이름과 이수 여부만 보인다`(응답 글자에 이수번호·파일 이름·`missing` 없음. 사용 중지·미발급인 사람은 없음).
  - `꾸러미 현황을 비공개로 바꾸면 일반 교직원은 FORBIDDEN, 관리자는 본다`.
  - `다른 사람의 cert.file / cert.confirm / cert.delete 는 NOT_FOUND`.
  - `year: 2025를 주면 그해 이수증으로 판정한다`, `year: 1999는 INVALID`.
  - `files 없이 부른 1단계 action은 그대로 돈다`.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add certificate and status actions"`

---

### Task 6: 구글 드라이브 연결과 설치 안내

**Files:**
- Create: `backend/src/gas/files.js`
- Modify: `backend/src/gas/main.js`, `backend/build.mjs`, `backend/test/build.test.js`, `backend/test/docs.test.js`, `docs/install.md`

**Interfaces:**
- Produces: `makeDriveFiles() -> files`(Files 인터페이스), `doPost`가 `handle(request, store, platform, makeDriveFiles())`를 부른다.

`files.js` 동작(실제 구글에서만 돌므로 Node 시험은 빌드 포함 여부까지만 한다):
- `save`: 내 드라이브의 `취합함/이수증/<아이디>/` 폴더(없으면 만든다. 폴더 id는 `PropertiesService.getScriptProperties()`에 `folder.<경로>`로 기억)에 `Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName)`으로 만든다. 공유 설정은 건드리지 않는다(비공개 그대로).
- `extractText`: `UrlFetchApp`으로 `POST https://www.googleapis.com/drive/v3/files/<id>/copy`(본문 `{"mimeType":"application/vnd.google-apps.document","name":"임시-글자뽑기"}`, 머리글 `Authorization: Bearer ` + `ScriptApp.getOAuthToken()`) → 생긴 문서를 `GET …/files/<문서id>/export?mimeType=text/plain`으로 받는다 → 임시 문서는 `finally`에서 휴지통으로. 어느 단계든 실패하면 `''`.
- `read`: `DriveApp.getFileById` → `{fileName, mimeType, base64}`. 없으면 `null`.
- `remove`: `setTrashed(true)`. 없으면 조용히.
- `main.js`에 `function 설치_3_드라이브권한()`을 둔다: `makeDriveFiles()`로 작은 글자 파일을 `설치확인` 폴더에 저장하고, `extractText`를 한 번 부른 뒤, 그 파일을 지운다. 관리자가 한 번 실행해 드라이브·외부 요청 권한을 허용하게 하려는 것이다.

`docs/install.md`에 **"2단계로 올릴 때"** 절을 더한다: ① 새 `Code.gs` 붙여 넣기 ② `설치_1_시트준비` 다시 실행(`필수연수`, `이수증` 탭이 생김) ③ `설치_3_드라이브권한` 실행 후 권한 허용 ④ `배포 관리 → 수정 → 새 버전` ⑤ 확인표: PDF 이수증을 올리면 연수명·이수일이 채워져 나온다 / 드라이브 `취합함/이수증/<이름>/`에 파일이 있다 / 드라이브에 `임시-글자뽑기` 문서가 남아 있지 않다 / 사진(JPG) 이수증도 올라간다(글자를 못 읽으면 직접 입력) / `필수연수` 탭에서 직종별 대상을 고친다.

- [ ] **Step 1: 실패하는 시험 작성** — `build.test.js`: 빌드 결과에 `function makeDriveFiles(`, `function 설치_3_드라이브권한(`, `function parseCertificateText(`, `function packageStatus(`가 있고 `handle(` 호출에 `makeDriveFiles()`가 넘어간다. 빌드 결과를 `new Function`으로 문법 검사한다. `docs.test.js`: 안내에 `설치_3_드라이브권한`, `필수연수`, `임시-글자뽑기`, `새 버전`이 있다.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add Drive file storage and stage 2 install steps"`

---

### Task 7: 내 이수증 화면

**Files:**
- Create: `web/js/views/certs.js`
- Modify: `web/js/demo-backend.js`, `web/js/app.js`, `web/js/views/shell.js`, `web/index.html`, `web/css/app.css`, `web/test/e2e.test.js`

**Interfaces:**
- Consumes: `cert.*`, `courses.list` action, `App.shell`, `App.el`, `App.notice`, `App.field`
- Produces: `App.showCerts()`, 주소 `#certs`, 메뉴 `내 이수증`이 열림(준비 중 꼬리표 없음). 데모 뒷단: 브라우저 안 `files` 구현(`sessionStorage`에 함께 보관, `extractText`는 올린 내용을 UTF-8 글자로 풀어 `이 수 증`이 들어 있으면 그대로, 아니면 `''`), 기본 `필수연수` 16줄, `App.demo.handle`이 `files`를 넘김.

화면:
- 제목 `내 이수증`, 설명 `이수증을 올려 두면 조사가 올 때마다 다시 내지 않아도 됩니다. 파일은 본인만 볼 수 있습니다.`
- `이수증 올리기` 카드: 파일 고르기(`accept=".pdf,.jpg,.jpeg,.png"`, 라벨 `이수증 파일 (PDF, JPG, PNG · 10MB까지)`) + `올리기` 버튼. 올리는 동안 버튼 글자 `올리는 중…`, 비활성. 10MB 초과·형식 오류는 올리기 전에 화면에서도 같은 문구로 막는다(서버도 다시 검사).
- 올린 뒤 곧바로 그 이수증의 **확인 양식**이 열린다. 위에 안내: 읽었으면 `이수증에서 읽은 내용입니다. 맞는지 확인하고 저장해 주세요.`, 못 읽었으면 `이수증 글자를 읽지 못했습니다. 아래 칸을 직접 채워 주세요.`(경고색), `nameMismatch`면 `이수증의 이름이 로그인한 이름과 다릅니다. 본인 이수증이 맞는지 확인해 주세요.`를 더 보여 준다.
- 확인 양식 칸: `연수명`, `시작일`(date), `이수일`(date), `시간(분)`(숫자, 옆에 `25시간 = 1500분` 도움말), `이수번호`, `발급 기관`, 체크 `법정의무연수 꾸러미 이수증입니다`. 체크하면 `꾸러미 연도`(숫자)와 `포함된 연수`(꾸러미 연수 체크 목록 — 읽은 주제와 맞는 것은 미리 체크, 맞는 연수가 없는 주제는 아래에 `기준표에 없는 주제: 통일의식`으로만 보여 주고 그대로 보관)가 나오고, 체크를 풀면 `해당하는 필수연수`(select: `없음(일반 연수)` + 내 직종 연수)가 나온다. 버튼 `확인하고 저장`, `취소`.
- 목록(카드 안 줄들, 늦게 올린 순): 연수명(없으면 `(연수명 없음)`), `이수일 · 시간 · 이수번호` 한 줄, 알약 `확인함`(강조색)/`확인 필요`(경고색), 꾸러미면 꼬리표 `꾸러미 2026`, 버튼 `고치기`·`파일 받기`·`삭제`(누르면 그 줄 아래에 `이 이수증을 지울까요? 파일도 함께 지워집니다.` `삭제` `취소` — `confirm()` 금지). 비었으면 `아직 올린 이수증이 없습니다.`
- `파일 받기`는 base64를 Blob으로 바꿔 원래 이름으로 내려받게 한다.
- 시간 표시는 `25시간`, `23시간 4분`, 분이 없으면 `-`.

- [ ] **Step 1: 실패하는 시험 추가** (e2e. 올릴 파일은 시험 안에서 `Buffer.from(표본 글자)`로 만들고 이름만 `.pdf`·`mimeType application/pdf`로 준다. 표본은 `backend/test/fixtures/cert-texts.js`를 쓴다)
  - `이수증을 올리면 읽은 값이 확인 양식에 채워진다` — `SCRAMBLED_2026` → 연수명 칸 값, 이수일 `2026-03-22`, 시간 `1500`, 꾸러미 체크됨, 포함된 연수 16개 체크 → `확인하고 저장` → 목록에 `확인함`, `꾸러미 2026`.
  - `글자를 못 읽은 파일은 직접 채워 저장한다` — `GARBAGE`를 `.png`로 → 경고 안내 → 연수명 `수업 나눔 직무연수`, 이수일 입력 → 저장 → 목록에 보임.
  - `확인 양식의 잘못된 값은 안내가 보인다` — 연수명을 지우고 저장 → `연수명을 적어 주세요.`
  - `올릴 수 없는 파일은 안내가 보인다` — `.txt` 파일 → `PDF, JPG, PNG 파일만 올릴 수 있습니다.`
  - `다른 사람 이름의 이수증은 알려 준다` — 박서연으로 로그인해 김하늘 표본.
  - `삭제하면 목록에서 사라지고 새로고침해도 없다`.
  - `파일 받기는 올린 파일을 그대로 내려준다` — `page.waitForEvent('download')`, 이름과 크기 비교.
  - `확인 전인 이수증은 새로고침 뒤에도 확인 필요로 남고 고치기로 다시 열린다`.
  - `좁은 화면(390px)에서 내 이수증이 가로로 넘치지 않는다`.
- [ ] **Step 2: 실패 확인** — Run: `npm run test:e2e` / Expected: 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test && npm run test:e2e` / Expected: 모두 PASS
- [ ] **Step 5: 화면 한 번 보기** — 올리기 전·확인 양식(꾸러미)·목록을 1280px·390px으로 캡처해 잘림·겹침을 고친다.
- [ ] **Step 6: Commit** — `git commit -m "Add my certificates screen"`

---

### Task 8: 내 연수 현황과 법정꾸러미 현황

**Files:**
- Create: `web/js/views/package.js`
- Modify: `web/js/views/home.js`, `web/js/views/shell.js`, `web/js/app.js`, `web/index.html`, `web/css/app.css`, `web/test/e2e.test.js`, `README.md`

**Interfaces:**
- Consumes: `status.mine`, `status.package`
- Produces: `App.showPackage()`, 주소 `#package`, 메뉴 `법정꾸러미 현황`이 열림. `내가 만든 요청`·`새 취합 요청`은 계속 준비 중.

화면:
- **내 할 일**의 `내 연수 현황` 카드: 맨 위 한 줄 `법정꾸러미` + 알약(상태 글자 그대로. `이수`는 강조색, 나머지는 경고색, `해당 없음`은 회색) + 빠진 연수가 있으면 `빠진 연수: 4대폭력`. 그 아래 표(`연수`, `상태`, `이수일`, `근거`) — 상태 `이수`/`미이수`, 근거 `꾸러미`/`개별`, 시간이 모자라면 상태 옆 `시간 부족`. 표 아래 버튼 `이수증 올리기`(→ `#certs`). 해당 연수가 하나도 없으면 `내 직종에 해당하는 필수연수가 없습니다.` 제목 옆에 기간 이름(`2026년`). 확인하지 않은 이수증이 있으면 카드 위에 `확인이 필요한 이수증이 N장 있습니다.` + `확인하러 가기`.
- **법정꾸러미 현황**: 제목, 설명 `전 교직원의 법정꾸러미 이수 여부입니다. 이수증 파일과 자세한 내용은 본인만 볼 수 있습니다.`, 연도 고르기(select, 라벨 `연도`, `years`), 요약 한 줄 `대상 N명 가운데 M명 이수`(해당 없음은 대상에서 뺌), 표(`이름`, `직종`, `이수 여부`, `이수일`). 내 줄은 이름 옆 `나` 꼬리표. 비공개 설정이고 관리자가 아니면 표 대신 서버 문구를 `role="alert"`로.
- 관리 화면 설정의 `법정꾸러미 현황 공개` 체크가 실제로 이 화면에 반영된다(1단계에 저장만 되던 값).

- [ ] **Step 1: 실패하는 시험 추가**
  - `이수증을 확인하면 내 연수 현황이 이수로 바뀐다` — 김하늘: 처음엔 법정꾸러미 `미이수` → `SCRAMBLED_2026` 올리고 확인 → 내 할 일에서 `이수`, 표의 `학교폭력` 줄이 `이수`·`꾸러미`.
  - `빠진 연수가 보인다` — 데모 시계를 고정하지 않으므로, 올해 연도로 바꾼 표본(`SCRAMBLED_2025`의 연도·날짜를 올해로 치환)을 올려 `이수 · 빠진 연수 1개`와 `빠진 연수: 4대폭력`.
  - `공무직에게는 해당 연수가 없다고 보인다` — 한지우.
  - `법정꾸러미 현황에는 모두의 이수 여부만 보인다` — 박서연으로: 표 6줄, 김하늘 줄 `이수`(앞 시험처럼 김하늘이 올린 뒤), 이수번호 글자가 페이지에 없음, 내 줄에 `나`.
  - `비공개로 바꾸면 일반 교직원에게는 안내만 보인다` — 김하늘이 설정에서 체크 해제·저장 → 박서연으로 `#package` → 안내, 표 없음. 김하늘은 본다.
  - `연도를 바꾸면 그해 기준으로 다시 보인다` — 작년으로 바꾸면 김하늘 `미이수`.
  - `확인이 필요한 이수증 알림` — 올리고 확인하지 않은 채 내 할 일 → `확인이 필요한 이수증이 1장 있습니다.`
  - `좁은 화면(390px)에서 두 화면이 가로로 넘치지 않는다`.
- [ ] **Step 2: 실패 확인** — Run: `npm run test:e2e` / Expected: 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test && npm run test:e2e` / Expected: 모두 PASS
- [ ] **Step 5: 화면 한 번 보기** — 내 할 일(이수 전·후), 법정꾸러미 현황을 1280px·390px으로 캡처해 고친다.
- [ ] **Step 6: README의 "지금은 1단계까지" 문장을 고치고 Commit, push** — `git commit -m "Add my training status and package board"` 후 `git push -u origin claude/elegant-gauss-sn0dox`

---

## 이 단계에서 자동으로 확인할 수 없는 것

- 구글 드라이브에 파일을 저장하고 PDF·사진을 구글 문서로 바꿔 글자를 얻는 부분(`backend/src/gas/files.js`)은 실제 구글에서만 돈다. 바꾼 글자의 줄 순서가 표본과 다를 수 있으므로, 배포 뒤 실제 이수증 한 장을 올려 연수명·이수일·시간·이수번호·주제가 채워지는지 관리자가 `docs/install.md`의 확인표로 본다. 다르게 읽히면 그 글자 모양을 가짜 값 표본으로 더해 Task 1의 규칙을 고친다.
- 10MB 가까운 파일을 올릴 때의 속도와 앱스 스크립트 한계.
- `main` 반영과 페이지 재배포는 사용자가 정한다(코드를 `main`에 올리면 화면은 자동으로 다시 배포되지만, 뒷단은 관리자가 새 `Code.gs`를 붙여 넣고 새 버전으로 배포해야 맞물린다. **화면만 먼저 올라가면 새 메뉴가 "알 수 없는 요청입니다"를 낸다**).
