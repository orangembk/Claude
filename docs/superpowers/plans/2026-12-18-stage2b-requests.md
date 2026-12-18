# 취합함 2단계-나(취합 요청과 연수 이수 조사) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 누구나 "연수 이수 조사" 요청을 만들고, 쌓인 이수증으로 대상자별 이수 여부를 바로 보고, 현황 엑셀·서식에 채운 엑셀·이수증 묶음을 내려받게 한다. 이수증을 받아 가면 기록이 남고 본인이 그 기록을 본다.

**Architecture:** 2단계-가 구조를 잇는다. 순수 로직(`backend/src/core/`)에 대상자 계산·요청·조사 판정·엑셀 만들기·서식 칸 추측·묶음 범위를 더한다. 구글이 꼭 필요한 일(엑셀 서식을 읽고 채우기, 파일 크기, 압축)은 `Files` 인터페이스에 네 함수를 더해 그 뒤에 둔다. 화면은 `web/js/views/`에 세 화면(새 요청, 내가 만든 요청, 요청 결과)을 더하고 첫 화면·관리 화면을 채운다.

**Tech Stack:** 지금과 같음(순수 JS 전역 함수, `node:test`, Playwright, 의존성 추가 없음). 구글 쪽은 `DriveApp`, `UrlFetchApp`(드라이브 REST v3), `SpreadsheetApp.openById`, `Utilities.zip`.

**Spec:** `docs/superpowers/specs/2026-12-18-school-collection-app-design.md` — 6.4, 7.2, 7.3, 7.4, 7.8(받은 기록), 8, 9장. 11장의 2단계-나만 다룬다. 파일 취합(7.5), 표 입력 취합(7.6), 공문 읽기(7.7)는 다루지 않는다.

## Global Constraints

- 앞 단계 계획의 Global Constraints를 모두 잇는다(가짜 이름만, 평문 비밀 금지, 권한 검사는 서버에서, 한국어 문구, `App.el`만, `confirm()`·`alert()` 금지, 버튼 44px, 커밋 꼬리말, 브랜치 `claude/elegant-gauss-sn0dox`, `main`은 사용자가 말할 때만).
- 요청의 결과·내려받기는 **만든 사람과 관리자만** 본다. 그 밖의 사람에게는 code `NOT_FOUND`로 답한다(있는지도 알리지 않는다).
- 이수증 파일은 **"이수증 사본도 받기"를 켜고 사유를 적은 요청**에서만 나간다. 관리자도 같다. 나갈 때마다 이수증 한 장에 열람기록 한 줄.
- 묶음에 들어가는 것은 서버가 다시 계산한다: 그 요청의 대상자, 본인이 확인한 이수증, 판정에 쓰인 근거 한 장.
- 한 요청의 연수 조사는 연수 하나(필수연수 하나 또는 낱말 하나).
- 날짜는 `YYYY-MM-DD` 글자, 때(시각)는 ISO 글자. 엑셀·시트에 쓰는 값은 모두 글자로 쓴다(`=`로 시작해도 수식이 되지 않게).
- 요청 종류는 자료에 `연수`·`파일`·`표`로 적지만 이 단계에서 만들 수 있는 것은 `연수`뿐이다. 다른 종류는 `INVALID` `아직 준비 중인 종류입니다.`

## Review Focus

1. 만든 사람도 관리자도 아닌 사람이 요청 번호를 알아내 `request.result`·`request.excel`·`request.bundle.get`·`request.template.*`·`request.close`·`request.delete`를 부른다 → 모두 `NOT_FOUND`, 열람기록도 남지 않는다. (Task 2·3·6)
2. 사본을 켜지 않은 요청, 확인 전 이수증, 대상에서 뺀 사람의 이수증은 묶음에 들어가지 않는다. 묶음을 두 번 받으면 기록도 두 번 남는다. (Task 6)
3. 요청을 만든 뒤 대상자가 사용 중지되거나 명단에서 지워졌다 → 결과 표는 깨지지 않고 그 줄을 `명단에 없음`/`사용 중지`로 보여 준다. (Task 3)
4. 서식 엑셀에 같은 이름이 두 번 있거나, 대상자가 서식에 없거나, 머리글 줄을 못 찾는다 → 채우지 않고 무엇이 문제인지 알려 준다. 이름이 `=1+1` 같은 글자여도 수식이 되지 않는다. (Task 5)
5. 드라이브에서 지워진 이수증 파일, 30MB를 넘는 묶음, 같은 이름의 파일 두 개 → 빠진 파일을 알려 주고, 여러 묶음으로 나누고, 이름 뒤에 번호를 붙인다. (Task 6)

---

## 자료 모양

**탭 `요청`** 머리글: `번호`, `종류`, `제목`, `안내`, `만든이`, `만든때`, `기한`, `대상조건`, `설정`, `사본`, `사유`, `상태`

- `번호`: `platform.randomHex(6)`. `종류`: `연수`. `상태`: `진행`/`마감`.
- `대상조건`(JSON 글자): `{jobTypes:[], depts:[], grades:[], roles:[], add:[], remove:[]}`. 빈 배열은 "전체".
- `설정`(JSON 글자, 연수): `{course:'필수연수 이름' 또는 '', keyword:'낱말' 또는 '', from:'YYYY-MM-DD', to:'YYYY-MM-DD'}`. `course`와 `keyword` 중 하나만 채운다.

**탭 `요청대상`** 머리글: `요청`, `아이디`, `상태`, `제출때` — 연수 조사에서는 `상태`·`제출때`를 비워 둔다(이수 여부는 볼 때마다 계산).

**탭 `열람기록`** 머리글: `받은사람`, `주인`, `이수증`, `연수명`, `요청`, `요청제목`, `사유`, `때`

**Request 객체**(화면으로): `{id, kind, title, notice, maker, createdAt, due, cond, survey:{course, keyword, from, to, label}, copies, reason, status, targetCount}` — `label`은 `course || keyword`.

**조사 결과 줄**: `{id, jobType, dept, grade, state, date, minutes, certNo, via, hasFile}` — `state`는 `이수`/`미이수`/`해당 없음`/`사용 중지`/`명단에 없음`. `hasFile`은 근거 이수증이 있고 그 줄의 `파일`이 비어 있지 않을 때 true(드라이브를 열어 보지는 않는다).

**Files 인터페이스에 더하는 것**

```js
files.size(fileId)                          // -> 바이트 수. 없으면 -1
files.zip(entries)                          // entries: [{fileId, name}] -> {base64, missing:[name...]}  (없는 파일은 건너뛰고 이름을 missing에)
files.sheetRows(fileName, base64)           // 엑셀 첫 시트의 보이는 값 -> [[글자...]...] (최대 60줄 × 40칸). 못 읽으면 null
files.sheetFill(fileName, base64, cells)    // cells: [{row, col, value}] (0부터) 를 글자로 써넣은 xlsx -> base64. 실패하면 null
```

**한계 값**: 제목 1~100자, 안내 0~2000자, 사유 5~200자(사본을 켰을 때만 필수), 낱말 2~30자, 대상 1명 이상, 기한은 만드는 날(한국 날짜) 이후, 묶음 한 개 30MB(`BUNDLE_BYTES = 31457280`, 크기를 모르는 파일은 10MB로 셈), 서식 파일 5MB까지·`.xlsx`만.

> 설계서는 묶음을 40MB로 나누라고 했지만, 파일을 글자(base64)로 실어 보내면 1/3이 늘어 앱스 스크립트 응답 한계(약 50MB)를 넘는다. 그래서 30MB로 한다.

**새 action**

| action | 누가 | payload → data |
|---|---|---|
| `request.options` | 로그인 | → `{jobTypes, depts, grades, roles, staff:[{id, jobType, dept, grade, role}], courses:[이름...], period:{from,to}}` (사용 중인 사람만, 기본 이수 기간은 올해 기준 기간) |
| `request.preview` | 로그인 | `{cond}` → `{ids:[...]}` |
| `request.create` | 로그인 | `{kind, title, notice, due, cond, survey, copies, reason}` → `{request}` |
| `request.mine` | 로그인 | → `{requests:[Request...]}` 내가 만든 것(최근 것부터). 관리자는 `{all:true}`로 전체 |
| `request.get` | 만든이·관리자 | `{id}` → `{request, targets:[ids]}` |
| `request.result` | 만든이·관리자 | `{id}` → `{request, rows, summary:{done, total}}` (`total`은 `해당 없음`·`사용 중지`·`명단에 없음`을 뺀 수) |
| `request.setTargets` | 만든이·관리자 | `{id, ids}` → `{request}` (진행 중일 때만) |
| `request.close` / `request.delete` | 만든이·관리자 | `{id}` → `{}` |
| `request.inbox` | 로그인 | → `{items:[{id, title, notice, maker, due, late, label, state, date}]}` 내가 대상인 진행 중 요청, 기한 빠른 순. `late`는 오늘이 기한 뒤 |
| `request.excel` | 만든이·관리자 | `{id}` → `{fileName, base64}` |
| `request.template.read` | 만든이·관리자 | `{id, fileName, base64}` → `{headerRow, columns:{name, date, jobType, dept, minutes, certNo, course, state}, header:[글자...], named:n}` (칸은 번호 또는 `null`) |
| `request.template.fill` | 만든이·관리자 | `{id, fileName, base64, headerRow, columns}` → `{fileName, base64, filled:n, notInTemplate:[ids]}` |
| `request.bundle.list` | 만든이·관리자 | `{id}` → `{parts:[{count, bytes}], items:[{id, name}], none:[ids]}` (`none`은 이수했지만 파일이 없는 사람) |
| `request.bundle.get` | 만든이·관리자 | `{id, part}` → `{fileName, base64, missing:[name...]}` + 열람기록 |
| `access.mine` | 로그인 | → `{rows:[{who, course, title, reason, at}]}` 최근 것부터 |
| `admin.access.list` | 관리자 | → `{rows:[{who, owner, course, title, reason, at}]}` |

**새 오류 문구**(모두 code `INVALID`, 따로 적은 것 제외)

| 상황 | message |
|---|---|
| 없는·남의 요청 | code `NOT_FOUND`, `요청을 찾을 수 없습니다.` |
| 제목 | `제목을 100자 안으로 적어 주세요.` |
| 안내 길이 | `안내문은 2000자까지 적을 수 있습니다.` |
| 기한 | `기한은 오늘 이후 날짜로 골라 주세요.` |
| 대상 없음 | `대상자가 한 명도 없습니다. 대상 조건을 확인해 주세요.` |
| 연수 미선택 | `확인할 연수를 고르거나 낱말을 적어 주세요.` |
| 낱말 길이 | `낱말은 2자 이상 30자 이하로 적어 주세요.` |
| 이수 기간 | `이수 기간을 2026-01-01처럼 적고, 시작이 끝보다 뒤가 되지 않게 해 주세요.` |
| 사유 | `이수증 사본을 받으려면 사유를 5자 이상 200자 이하로 적어 주세요.` |
| 마감된 요청 고치기 | `마감한 요청은 고칠 수 없습니다.` |
| 사본을 켜지 않은 요청의 묶음 | code `FORBIDDEN`, `이 요청은 이수증 사본을 받지 않기로 만든 요청입니다.` |
| 없는 묶음 번호 | `받을 묶음이 없습니다. 목록을 다시 불러와 주세요.` |
| 서식 형식·크기 | `엑셀(.xlsx) 파일만 올릴 수 있습니다.` / `서식 파일이 5MB보다 큽니다.` |
| 서식을 못 읽음 | `서식 파일을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.` |
| 이름 칸 없음 | `이름을 적을 칸을 골라 주세요.` |
| 서식에 같은 이름 | `서식에 같은 이름이 두 번 있습니다: {이름들}. 한 줄만 남기고 다시 올려 주세요.` |
| 채우기 실패 | code `SERVER`, `서식에 채우지 못했습니다. 잠시 뒤 다시 시도해 주세요.` |

## 파일 구조 (더하거나 고치는 것)

```
backend/src/core/targets.js        대상 조건 → 대상자
backend/src/core/requests.js       요청 만들기·목록·마감·삭제·대상 고치기, 권한
backend/src/core/survey.js         연수 조사 판정(필수연수/낱말), 결과 줄, 받은 요청
backend/src/core/xlsx.js           CRC32, 무압축 zip, base64, 한 시트짜리 xlsx 만들기
backend/src/core/template.js       서식 머리글 줄·칸 추측, 채울 칸 계산
backend/src/core/bundle.js         묶음 범위·이름·나누기, 열람기록
backend/src/core/router.js         action 더하기 (고침)
backend/src/gas/files.js           size, zip, sheetRows, sheetFill (고침)
backend/src/gas/sheets.js          SCHEMA에 세 탭 (고침)
backend/src/gas/main.js            설치_4_엑셀권한 (고침)
backend/build.mjs                  core 순서: …certs, targets, requests, survey, xlsx, template, bundle, router (고침)
backend/test/helpers.js            makeMemFiles·makeFakeDrive에 새 함수 (고침)
backend/test/{targets,requests,survey,xlsx,template,bundle}.test.js
web/js/views/request-new.js        새 취합 요청 (#new)
web/js/views/requests.js           내가 만든 요청 (#requests)
web/js/views/request-result.js     요청 결과 (#request/번호)
web/js/views/home.js, admin.js, shell.js, web/js/app.js, web/js/base.js, web/js/demo-backend.js, web/css/app.css, web/index.html (고침)
docs/install.md, README.md (고침)
```

---

### Task 1: 대상자 계산

**Files:** Create `backend/src/core/targets.js`, `backend/test/targets.test.js`. Modify `backend/build.mjs`, `web/js/demo-backend.js`(CORE 목록), `backend/test/helpers.js`(loadCore 목록이 따로 있으면).

**Interfaces:**
- Consumes: `listStaff(store, now)` → `[{id, jobType, dept, grade, klass, role, isAdmin, status}]`, `normalizeId`.
- Produces:
  - `cleanCond(raw) -> {jobTypes, depts, grades, roles, add, remove}` — 배열이 아니면 빈 배열, 값은 글자로 다듬고(`add`·`remove`는 `normalizeId`), 중복 제거, 각 50개까지.
  - `resolveTargets(staff, cond) -> [id...]` — `status`가 `사용 중지`·`미발급`인 사람은 뺀다. 한 구분 안에서는 하나라도, 구분끼리는 모두. `add`는 조건과 상관없이 넣고(사용 가능한 사람만), `remove`는 마지막에 뺀다. 명단 순서.
  - `targetOptions(staff) -> {jobTypes, depts, grades, roles, staff:[{id, jobType, dept, grade, role}]}` — 사용 가능한 사람에게서 나온 값만, 빈 값 제외, 명단에 처음 나온 순서(학년은 숫자 순).

- [ ] **Step 1: 실패하는 시험** — `targets.test.js`. 명단은 데모 여섯 명(김하늘 교원·교무부·3·담임, 박서연 교원·교무부·비교과, 이준호 교원·교무부·전담, 정다은 교원·교무부·1·담임, 오세훈 일반직·행정실, 한지우 공무직·행정실)에 `사용 중지` 한 명(`가상인`)을 더한 것.
  - `resolveTargets(staff, cleanCond({}))` → 여섯 명 전부(가상인 없음).
  - `{jobTypes:['교원'], roles:['담임']}` → `['김하늘','정다은']`.
  - `{jobTypes:['일반직','공무직']}` → `['오세훈','한지우']`.
  - `{grades:['1'], add:['한지우','가상인','없는사람'], remove:['정다은']}` → `['한지우']`.
  - `{depts:['행정실'], roles:['담임']}` → `[]`.
  - `cleanCond({jobTypes:'교원', add:[' 김 하늘 ', '김하늘']})` → `jobTypes: []`, `add: ['김하늘']`.
  - `targetOptions(staff)` → `jobTypes ['교원','일반직','공무직']`, `depts ['교무부','행정실']`, `grades ['1','3']`, `roles ['담임','비교과','전담']`, `staff.length === 6`.
- [ ] **Step 2:** `npm test` → 새 시험이 `resolveTargets is not defined`로 실패.
- [ ] **Step 3:** `targets.js`에 세 함수를 쓴다. `build.mjs`와 데모·시험의 core 목록에 `targets.js`를 `certs.js` 뒤에 넣는다.
- [ ] **Step 4:** `npm test` → 모두 통과.
- [ ] **Step 5: Commit** `Add target selection for collection requests`

### Task 2: 요청 만들기·목록·마감·삭제

**Files:** Create `backend/src/core/requests.js`, `backend/test/requests.test.js`. Modify `router.js`, `gas/sheets.js`(SCHEMA 세 탭), `build.mjs`, `demo-backend.js`(CORE, seed에 빈 세 탭, 저장분에 `요청` 탭이 없으면 새로 seed), `backend/test/sheets.test.js`(필요하면).

**Interfaces:**
- Consumes: Task 1 전부, `listCourses`, `currentYear`, `periodOf`, `getSettings`, `ymd_`, `ok`, `fail`.
- Produces:
  - `TAB_REQUESTS = '요청'`, `TAB_TARGETS = '요청대상'`, `TAB_ACCESS = '열람기록'`, `REQUEST_NOT_FOUND_ = '요청을 찾을 수 없습니다.'`
  - `todayKst_(now) -> 'YYYY-MM-DD'`
  - `toRequest(row, targetCount) -> Request`
  - `findRequest_(store, user, id) -> row | null` — 만든이 또는 관리자일 때만.
  - `targetIdsOf_(store, requestId) -> [id...]`
  - `requestOptions(store, platform)`, `previewTargets(store, platform, payload)`, `createRequest(store, platform, user, payload)`, `listRequests(store, user, all)`, `getRequest(store, user, id)`, `setRequestTargets(store, platform, user, payload)`, `closeRequest(store, user, id)`, `deleteRequest(store, user, id)` — 모두 `ok(...)`/`fail(...)`을 돌려준다.
  - router action: `request.options`, `request.preview`, `request.create`, `request.mine`, `request.get`, `request.setTargets`, `request.close`, `request.delete`.

- [ ] **Step 1: 실패하는 시험** — `requests.test.js`(`handle`을 거쳐 부른다. 로그인 도우미는 `router.test.js`의 것을 따른다). 지금은 `2026-12-18T03:00:00Z`.
  - `request.options` → `courses.length === 16`, `period` = `{from:'2026-01-01', to:'2026-12-31'}`, `staff`에 비밀번호·상태 칸이 없다.
  - 박서연이 `request.create`(`kind:'연수'`, 제목 `2026 아동학대 예방교육 이수 조사`, `due:'2026-12-24'`, `cond:{jobTypes:['교원']}`, `survey:{course:'아동학대', from:'2026-01-01', to:'2026-12-31'}`) → `request.targetCount === 4`, `status '진행'`, `survey.label '아동학대'`, `maker '박서연'`. `요청대상` 탭에 네 줄.
  - 잘못된 입력마다 위 표의 문구: 제목 빈칸/101자, `due:'2026-12-17'`, `cond:{depts:['없는부서']}`, `survey:{}`, `survey:{keyword:'가'}`, `survey:{course:'아동학대', keyword:'아동'}`(→ 연수 미선택 문구), `survey:{course:'없는연수'}`(→ `고른 연수가 기준표에 없습니다. 다시 골라 주세요.`), `from > to`, `copies:true`에 사유 4자, `kind:'파일'`(→ `아직 준비 중인 종류입니다.`).
  - `request.mine`: 박서연에게 1건, 이준호에게 0건, 관리자 김하늘이 `{all:true}`면 1건, 이준호가 `{all:true}`여도 0건.
  - 이준호가 그 번호로 `request.get`·`request.close`·`request.delete`·`request.setTargets` → 모두 `NOT_FOUND` `요청을 찾을 수 없습니다.`, 자료는 그대로.
  - `request.setTargets {ids:['김하늘','한지우','없는사람']}` → `targetCount 2`. `ids:[]` → 대상 없음 문구. 마감 뒤에는 `마감한 요청은 고칠 수 없습니다.`
  - `request.close` → `status '마감'`. `request.delete` → `요청`·`요청대상` 줄이 사라지고 다시 `get`하면 `NOT_FOUND`.
  - 명단이 바뀌어도 대상은 그대로: 만든 뒤 `교직원`에 새 교원을 더해도 `targetCount 4`.
- [ ] **Step 2:** `npm test` → 새 시험 실패(`UNKNOWN_ACTION`).
- [ ] **Step 3:** `requests.js`를 쓰고 router에 action을 더한다. SCHEMA에 세 탭을 더한다. 삭제는 `요청대상` 줄도 지운다(열람기록은 남긴다).
- [ ] **Step 4:** `npm test` → 모두 통과. `npm run build` → 성공.
- [ ] **Step 5: Commit** `Add collection requests with targets, closing and deletion`

### Task 3: 연수 조사 판정, 결과, 받은 요청

**Files:** Create `backend/src/core/survey.js`, `backend/test/survey.test.js`. Modify `router.js`, `build.mjs`, `demo-backend.js`.

**Interfaces:**
- Consumes: `judgeCourse(course, certRows, person, period)`, `certIsUsable_`, `toBool`, `normalizeTopic`, Task 2의 `findRequest_`, `targetIdsOf_`, `toRequest`, `todayKst_`.
- Produces:
  - `judgeKeyword(keyword, certRows, person, period) -> {state:'이수'|'미이수', date, minutes, certNo, via, certId}` — 본인이 확인했고 이수일이 기간 안인 이수증 가운데 `연수명` 또는 `주제`(꾸러미)에 낱말이 들어 있는 것(공백 무시, NFC). 여럿이면 이수일이 가장 늦은 것.
  - `surveyRows(store, platform, requestRow) -> [결과 줄...]` — 대상 순서대로. 명단에 없으면 `명단에 없음`, 사용 중지면 `사용 중지`(둘 다 나머지 칸은 빈 값). 내부용으로 줄마다 `certId`도 갖는다(화면에는 싣지 않는다).
  - `requestResult(store, platform, user, id)`, `requestInbox(store, platform, user)`.
  - router action: `request.result`, `request.inbox`.

- [ ] **Step 1: 실패하는 시험** — `survey.test.js`. 이수증 줄은 `status.test.js`의 도우미 모양을 따른다.
  - `judgeKeyword('학교 안전', ...)`: 연수명 `2026 학교안전교육 직무연수`(확인, 2026-05-02, 900분) → `이수`, `via '개별'`, `minutes 900`. 확인 전이면 `미이수`. 기간 밖(2025-12-30)이면 `미이수`. 남의 이수증이면 `미이수`. 꾸러미 주제에 `학교안전`이 있으면 `이수`, `via '꾸러미'`.
  - 필수연수 조사(`course:'아동학대'`, 대상 교원 넷 + 오세훈): 김하늘은 2026 꾸러미(주제에 아동학대)로 `이수`·`via '꾸러미'`·`hasFile true`, 박서연은 개별 이수증으로 `이수`·`via '개별'`, 이준호 `미이수`, 오세훈(일반직) `해당 없음`. `summary` = `{done:2, total:4}`(정다은 포함 교원 넷이 분모).
  - 대상자 정다은을 `상태: 중지`로 바꾸고, 이준호 줄을 명단에서 지우면 → `사용 중지`, `명단에 없음`으로 나오고 `summary.total`에서 빠진다.
  - 응답 줄에 `certId`·`파일` 칸이 없다.
  - `request.inbox`: 이준호에게 1건(`state '미이수'`, `label '아동학대'`, `maker '박서연'`, `late false`). 지금을 `2026-12-25`로 옮기면 `late true`. 마감하면 0건. 대상이 아닌 한지우는 0건. 두 요청이면 기한 빠른 것이 먼저.
  - 만든이도 관리자도 아닌 이준호가 `request.result` → `NOT_FOUND`.
- [ ] **Step 2:** `npm test` → 새 시험 실패.
- [ ] **Step 3:** `survey.js`를 쓰고 action을 더한다.
- [ ] **Step 4:** `npm test` → 모두 통과.
- [ ] **Step 5: Commit** `Add training survey results and the staff inbox`

### Task 4: 현황 엑셀

**Files:** Create `backend/src/core/xlsx.js`, `backend/test/xlsx.test.js`. Modify `router.js`(또는 `survey.js`에 `requestExcel`), `build.mjs`, `demo-backend.js`.

**Interfaces:**
- Produces:
  - `crc32_(bytes) -> 부호 없는 32비트 수`
  - `utf8Bytes_(text) -> [0..255...]` (TextEncoder 없이)
  - `bytesToBase64_(bytes) -> 글자`
  - `zipStore_(entries) -> bytes` — `entries: [{name, bytes}]`, 압축 없이 담는다(이름은 UTF-8 깃발 `0x0800`).
  - `buildXlsx(sheetName, rows) -> base64` — `rows`는 글자의 2차원 배열. 모든 칸은 인라인 글자(`t="inlineStr"`), 첫 줄은 굵게. XML에서 `& < > "`를 바꾸고 제어 글자를 뺀다. 시트 이름은 31자·금지 글자(`\ / ? * [ ] :`) 처리.
  - `safeFileName_(text) -> 글자` — `\ / : * ? " < > |`와 줄바꿈을 `_`로, 앞뒤 공백·마침표 제거, 80자까지, 비면 `취합함`.
  - `minutesText_(minutes) -> '25시간'`/`'23시간 4분'`/`'40분'`/`''`
  - `requestExcel(store, platform, user, id) -> ok({fileName, base64})` — 줄: `이름, 직종, 부서, 연수명, 이수일, 시간, 이수번호, 이수 여부`. 연수명은 조사 `label`. 파일 이름 `safeFileName_(제목) + '_현황.xlsx'`.
  - router action `request.excel`.

- [ ] **Step 1: 실패하는 시험** — `xlsx.test.js`. 시험 안에 무압축 zip을 읽는 작은 도우미(`readZip(buffer) -> {이름: Buffer}`: 끝의 중앙 목록을 따라가며 이름·크기·위치를 읽고, 각 항목의 CRC를 `zlib.crc32`가 있으면 그것으로, 없으면 시험 안의 표 방식으로 다시 계산해 비교)를 둔다.
  - `crc32_(utf8Bytes_('123456789')) === 0xCBF43926`.
  - `bytesToBase64_([104,105]) === 'aGk='`, 빈 배열 → `''`, 3바이트·4바이트 경계.
  - `utf8Bytes_('가a')` → `[0xEA,0xB0,0x80,0x61]`, 이모지(대리 쌍) 4바이트.
  - `buildXlsx('현황', [['이름','이수일'],['김하늘','2026-03-22'],['=1+1','<a&b>']])` → base64를 풀면 `PK`로 시작, 항목에 `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`이 있고 CRC가 맞다. 시트 XML에 `김하늘`, `=1+1`(수식 `<f>` 없이 `<is><t`), `&lt;a&amp;b&gt;`가 있다.
  - `safeFileName_('2026 아동학대/예방: 조사?')` → `2026 아동학대_예방_ 조사_`. `safeFileName_(' .. ')` → `취합함`.
  - `minutesText_(1500)`·`(1384)`·`(40)`·`(null)`.
  - `request.excel`: Task 3의 조사에서 → `fileName '2026 아동학대 예방교육 이수 조사_현황.xlsx'`, 시트에 `김하늘`·`이수`·`이준호`·`미이수`·`해당 없음`이 있다. 이준호가 부르면 `NOT_FOUND`.
- [ ] **Step 2:** `npm test` → 새 시험 실패.
- [ ] **Step 3:** `xlsx.js`를 쓴다. 날짜·시각은 zip 머리에 고정값(1980-01-01)을 쓴다.
- [ ] **Step 4:** `npm test` → 통과. 만든 파일을 한 번 `python3 -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).testzip()"`과 (있으면) `openpyxl`로 열어 값이 읽히는지 손으로 확인한다.
- [ ] **Step 5: Commit** `Add the survey status Excel download`

### Task 5: 서식에 채워 받기 (순수 로직과 action)

**Files:** Create `backend/src/core/template.js`, `backend/test/template.test.js`. Modify `router.js`, `build.mjs`, `demo-backend.js`, `backend/test/helpers.js`(`makeMemFiles`에 `sheetRows`·`sheetFill`).

**Interfaces:**
- Consumes: `surveyRows`, `findRequest_`, `safeFileName_`, `minutesText_`, `files.sheetRows`, `files.sheetFill`.
- Produces:
  - `TEMPLATE_FIELDS = {name:['이름','성명'], date:['이수일','이수일자','수료일','이수날짜'], jobType:['직종'], dept:['부서','소속'], minutes:['이수시간','연수시간','시간'], certNo:['이수번호','수료번호','이수증번호'], course:['연수명','과정명','연수과정'], state:['이수여부','이수 여부','이수확인']}`
  - `guessTemplate(rows) -> {headerRow, columns}` — 위에서 30줄 안에서 `name` 낱말과 (공백을 뺀) 칸 글자가 같거나 그 낱말을 담은 칸이 있는 첫 줄이 머리글. 못 찾으면 `headerRow: -1`, 칸은 모두 `null`. 한 칸은 한 항목에만(먼저 맞은 항목, 낱말 긴 것 먼저). `이름`은 정확히 같은 칸을 먼저 고른다(`연수기관 이름` 같은 칸보다).
  - `planFill(rows, headerRow, columns, resultRows, label) -> {cells:[{row, col, value}], filled, notInTemplate:[ids], duplicates:[이름...]}` — 머리글 아래에서 이름 칸이 채워진 줄이 하나라도 있으면 **이름이 맞는 줄에만** 채운다(`normalizeId`로 비교, 이름 칸은 건드리지 않음). 하나도 없으면 머리글 바로 아래부터 결과 줄 순서대로(`해당 없음`·`사용 중지`·`명단에 없음` 제외) 이름까지 써넣는다. 값: 이수일 `date`, 시간 `minutesText_`, 이수 여부 `state`, 연수명 `label`. `미이수`인 사람의 이수일·시간·이수번호는 빈 글자로 쓴다. 서식에 같은 이름이 두 줄이면 `duplicates`에 담고 `cells`는 빈 배열.
  - `readTemplate(store, platform, files, user, payload)`, `fillTemplate(store, platform, files, user, payload)`.
  - router action `request.template.read`, `request.template.fill`.
  - `makeMemFiles`의 가짜 엑셀: 파일 내용(base64를 푼 UTF-8)이 탭과 줄바꿈으로 나눈 표라고 본다. `sheetRows`는 그것을 2차원 배열로, `sheetFill`은 칸을 써넣은 표를 다시 같은 글자 모양으로 돌려준다. 내용이 `읽기실패`면 `sheetRows`가 `null`, `files.failFill = true`면 `sheetFill`이 `null`.

- [ ] **Step 1: 실패하는 시험** — `template.test.js`.
  - `guessTemplate([['2026 연수 이수 현황'],[],['연번','소속','성 명','이수일자','연수시간','비고']])` → `headerRow 2`, `columns` = `{name:2, date:3, dept:1, minutes:4, 나머지 null}`.
  - `[['연수기관 이름','이름','이수 여부']]` → `name 1`, `state 2`.
  - 머리글이 없는 표 → `headerRow -1`.
  - `planFill`(빈 서식): 결과 줄 김하늘(이수, 2026-03-22, 1500, 번호)·이준호(미이수)·오세훈(해당 없음) → 김하늘·이준호 두 줄, 이준호의 이수일 칸 값은 `''`, `filled 2`, `notInTemplate []`.
  - `planFill`(이름이 미리 적힌 서식: `이준호`, `김 하늘`, `외부강사`) → 이름 칸에는 쓰지 않고 맞는 줄의 이수일·시간만. 서식에 없는 `박서연`은 `notInTemplate`. `외부강사` 줄은 그대로.
  - 서식에 `김하늘`이 두 줄 → `duplicates ['김하늘']`, `cells []`.
  - `request.template.read`(가짜 엑셀 `연번\t성명\t이수일`) → `headerRow 0`, `columns.name 1`, `header ['연번','성명','이수일']`, `named 0`.
  - `request.template.fill` → `fileName '…_서식.xlsx'`, 돌려받은 표에 `김하늘\t2026-03-22`가 있고 `filled`가 맞다.
  - 오류: `fileName 'a.hwp'`, 5MB 초과, `읽기실패`, `columns.name: null`, 같은 이름, `failFill`, 이준호(남) → 표의 문구와 code.
- [ ] **Step 2:** `npm test` → 새 시험 실패.
- [ ] **Step 3:** `template.js`를 쓴다. `headerRow`와 `columns`는 서버가 다시 다듬는다(정수, 범위 0~59·0~39, 같은 칸 번호를 두 항목에 쓰면 `INVALID` `한 칸은 한 가지에만 연결해 주세요.`).
- [ ] **Step 4:** `npm test` → 통과.
- [ ] **Step 5: Commit** `Fill an uploaded Excel form with survey results`

### Task 6: 이수증 묶음과 받은 기록

**Files:** Create `backend/src/core/bundle.js`, `backend/test/bundle.test.js`. Modify `router.js`, `build.mjs`, `demo-backend.js`, `backend/test/helpers.js`(`makeMemFiles`에 `size`·`zip`).

**Interfaces:**
- Consumes: `surveyRows`(줄의 `certId`), `findRequest_`, `safeFileName_`, `TAB_CERTS`, `TAB_ACCESS`, `files.size`, `files.zip`.
- Produces:
  - `BUNDLE_BYTES = 31457280`, `UNKNOWN_FILE_BYTES = 10485760`
  - `bundlePlan(store, platform, files, requestRow) -> {items:[{id, certId, fileId, name, bytes}], parts:[[item...]...], none:[ids]}` — 근거 이수증이 있는 `이수` 줄만. 이름은 `직종_이름_연수명.확장자`(확장자는 이수증의 `파일이름`에서, 없으면 `파일종류`로 `pdf`/`jpg`/`png`), `safeFileName_`을 거치고, 같은 이름이 또 나오면 확장자 앞에 ` (2)`, ` (3)`. `파일`이 빈 이수증의 주인은 `none`. 묶음은 순서대로 담다가 합이 `BUNDLE_BYTES`를 넘으면 다음 묶음으로(한 파일이 혼자 넘어도 한 묶음).
  - `bundleList(store, platform, files, user, id)`, `bundleGet(store, platform, files, user, payload)` — `bundleGet`은 zip을 만든 뒤 `missing`에 없는 파일마다 열람기록 한 줄(`받은사람`, `주인`, `이수증`, `연수명`, `요청`, `요청제목`, `사유`, `때`)을 적는다. 파일 이름 `safeFileName_(제목) + '_이수증' + (묶음이 둘 이상이면 '_' + (part+1)) + '.zip'`.
  - `myAccessLog(store, user)`, `allAccessLog(store)`.
  - router action `request.bundle.list`, `request.bundle.get`, `access.mine`, `admin.access.list`(admin).
  - `makeMemFiles`: `size`는 base64를 푼 길이(없으면 -1), `zip`은 `{base64: base64(JSON.stringify(이름 배열)), missing}`.

- [ ] **Step 1: 실패하는 시험** — `bundle.test.js`.
  - 사본을 켠 조사(사유 `교육청 제출용 사본 첨부`)에서 김하늘(꾸러미)·박서연(개별) 이수 → `bundle.list`의 `items` 이름이 `교원_김하늘_아동학대.pdf`, `교원_박서연_아동학대.pdf`, `parts` 한 개(`count 2`).
  - `bundle.get {part:0}` → `fileName '…_이수증.zip'`, 열람기록 두 줄(`받은사람 박서연`, `주인`·`이수증`·`사유`·`요청제목`이 맞음). 한 번 더 받으면 네 줄.
  - 사본을 켜지 않은 요청 → `FORBIDDEN` 문구, 기록 0줄. 이준호가 부르면 `NOT_FOUND`, 기록 0줄. `part: 5` → 없는 묶음 문구, 기록 0줄.
  - 확인 전 이수증뿐인 사람, 대상에서 뺀 사람(`setTargets`)의 이수증은 `items`에 없다.
  - 파일이 드라이브에서 사라진 이수증(`files.items`에서 지움) → `bundle.get`의 `missing`에 그 이름, 그 이수증은 기록하지 않는다.
  - `파일` 칸이 빈 이수증 → `none`에 그 사람.
  - 큰 파일 넷(각 12MB로 보이게 `files.size`를 덮어씀) → `parts` 두 개(2+2), 파일 이름에 `_1`, `_2`.
  - 같은 이름 두 개가 나오게 만든 경우(이름이 같은 결과 줄을 직접 `bundlePlan`의 이름 붙이기 함수에 넣어) → 둘째가 `… (2).pdf`.
  - `access.mine`: 김하늘에게 `who '박서연'`, `course`, `title`, `reason`, `at`. 박서연 본인 것은 자기 기록만. `admin.access.list`는 관리자만(`FORBIDDEN`), `owner`가 들어 있다.
  - 요청을 지워도 `access.mine`은 그대로 보인다.
- [ ] **Step 2:** `npm test` → 새 시험 실패.
- [ ] **Step 3:** `bundle.js`를 쓴다.
- [ ] **Step 4:** `npm test` → 통과. `npm run build` → 성공.
- [ ] **Step 5: Commit** `Add certificate bundles with an access log`

### Task 7: 구글 드라이브 쪽 (크기, 압축, 엑셀 읽고 채우기)

**Files:** Modify `backend/src/gas/files.js`, `backend/src/gas/main.js`, `backend/test/helpers.js`(`makeFakeDrive`), `backend/test/files.test.js`.

**Interfaces:**
- Produces (모두 `makeDriveFiles(lock)`가 돌려주는 객체에):
  - `size(fileId)` — `liveFile`이 없으면 -1, 있으면 `getSize()`.
  - `zip(entries)` — 잠금 밖에서. 살아 있는 파일의 blob을 `copyBlob().setName(name)`으로 모아 `Utilities.zip(blobs, 'bundle.zip')` → base64. 없는 파일은 `missing`.
  - `sheetRows(fileName, base64)` — 잠금 밖에서. 드라이브 REST `POST upload/drive/v3/files?uploadType=multipart`로 `mimeType: application/vnd.google-apps.spreadsheet`, 이름 `임시-서식읽기`, 부모 `취합함/임시` 폴더로 올려 구글 시트로 바꾸고, `SpreadsheetApp.openById(id).getSheets()[0].getDataRange().getDisplayValues()`를 60줄×40칸으로 잘라 돌려준다. 끝나면 임시 파일을 휴지통으로. 어느 단계든 실패하면 `failed()`로 까닭을 남기고 `null`.
  - `sheetFill(fileName, base64, cells)` — 같은 방식으로 올린 뒤 칸마다 `getRange(row+1, col+1).setNumberFormat('@').setValue(String(value))`, `SpreadsheetApp.flush()`, `GET drive/v3/files/{id}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` → base64. 끝나면 휴지통으로. 실패하면 `null`.
  - `설치_4_엑셀권한()` — 작은 xlsx(`buildXlsx('확인', [['이름','이수일'],['확인','']])`)를 `sheetRows`로 읽어 `이름`이 나오는지, `sheetFill`로 `[{row:1, col:1, value:'2026-01-01'}]`을 채워 base64가 오는지, `zip`으로 묶이는지 본다. 하나라도 안 되면 `엑셀 서식을 읽거나 채우지 못했습니다. 이 문구를 개발자에게 그대로 전해 주세요. …`를 던진다.

- [ ] **Step 1: 실패하는 시험** — `files.test.js`에 더한다. `makeFakeDrive`에 `SpreadsheetApp.openById`(가짜 시트: `drive.sheetValues` 2차원 배열, `setValue` 기록은 `drive.written`), multipart 올리기·export 답, `Utilities.zip`(이름 목록을 담은 가짜 blob), `drive.failUpload`·`drive.failExport` 스위치를 더한다.
  - `size`: 저장한 파일 → 바이트 수, 휴지통에 간 파일 → -1.
  - `zip`: 두 파일 + 없는 id 하나 → `Utilities.zip`이 받은 blob 이름 둘, `missing` 하나.
  - `sheetRows`: `drive.sheetValues`가 70줄×45칸이면 60×40으로 잘린다. 임시 파일은 휴지통에 있고 `임시` 폴더 안에 만들어졌다. `failUpload`면 `null`이고 `lastError()`에 `HTTP`가 있다.
  - `sheetFill`: `drive.written`에 `{row:2, col:2, value:'2026-01-01', format:'@'}`. export 실패면 `null`이고 임시 파일은 휴지통.
  - 이 네 함수는 잠금을 풀었다가 다시 잡는다(기존 `outsideLock` 시험과 같은 방식으로 확인).
  - `설치_4_엑셀권한`: 정상일 때 조용히 끝나고, `sheetValues`에 `이름`이 없으면 위 문구로 던진다.
- [ ] **Step 2:** `npm test` → 새 시험 실패.
- [ ] **Step 3:** `files.js`·`main.js`를 고친다.
- [ ] **Step 4:** `npm test` → 통과. `npm run build` → 성공, `build.test.js`가 새 core 파일 순서를 확인한다.
- [ ] **Step 5: Commit** `Add Drive support for bundles and Excel forms`

### Task 8: 화면 — 새 취합 요청

**Files:** Create `web/js/views/request-new.js`. Modify `web/js/app.js`(route `new`), `web/js/views/shell.js`(메뉴 두 개를 연다: `내가 만든 요청` → `#requests`, `새 취합 요청` → `#new`), `web/index.html`, `web/css/app.css`, `web/js/demo-backend.js`(가짜 `files`에 `size`·`zip`·`sheetRows`·`sheetFill` — `makeMemFiles`와 같은 약속), `web/test/e2e.test.js`.

**Interfaces:**
- Consumes: `request.options`, `request.preview`, `request.create`.
- Produces: `App.showRequestNew()`. 만든 뒤 `location.hash = '#request/' + id`.

화면(시안의 "새 취합 요청"을 따른다):
- 종류: 라디오 셋. `연수 이수 조사`만 고를 수 있고 `파일 취합`·`표 입력 취합`은 `준비 중` 표시와 함께 꺼져 있다.
- `제목`, `안내문`(textarea), `기한`(date, 기본값 7일 뒤).
- 대상: 구분 넷(`직종`, `부서`, `학년`, `교원 구분`)마다 `fieldset` + 체크상자. 아무것도 고르지 않으면 "전체". 아래에 `대상 N명`과 이름 목록(이름마다 `빼기` 버튼), `사람 더하기` 선택 상자(대상이 아닌 사람). 조건을 바꿀 때마다 `request.preview`를 다시 부른다(늦게 온 답이 새 답을 덮지 않게 번호를 센다).
- 확인할 연수: `필수연수에서 고르기`(select) / `낱말로 찾기`(input) 라디오. 이수 기간 `시작`·`끝`(date, 기본 `options.period`).
- `이수증 사본도 받기` 체크 → `사유` 칸이 나타나고 안내 `받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.`
- `요청 만들기` 버튼. 오류는 폼 위 `alert`.

- [ ] **Step 1: 실패하는 시험** (e2e)
  - `새 취합 요청을 만들면 결과 화면으로 간다`: 박서연으로 들어가 메뉴 `새 취합 요청` → 제목·기한 입력, `직종`에서 `교원` 체크 → `대상 4명`이 보인다 → `정다은`을 `빼기` → `대상 3명` → `사람 더하기`에서 `오세훈` → `대상 4명` → 연수 `아동학대` 고르기 → `요청 만들기` → 제목이 `h1`인 결과 화면(Task 9 전에는 주소가 `#request/`로 바뀌는 것까지만 확인하고, Task 9에서 이 시험을 넓힌다).
  - `요청의 잘못된 값은 안내가 보인다`: 제목 없이 → `제목을 100자 안으로 적어 주세요.`; 연수를 고르지 않고 → `확인할 연수를 고르거나 낱말을 적어 주세요.`; 사본을 켜고 사유 없이 → 사유 문구.
  - `준비 중인 종류는 고를 수 없다`: `파일 취합` 라디오가 `disabled`.
  - `좁은 화면(390px)에서 새 요청이 가로로 넘치지 않는다`.
- [ ] **Step 2:** `timeout 250 npm run test:e2e` → 새 시험 실패.
- [ ] **Step 3:** 화면을 만든다.
- [ ] **Step 4:** e2e 통과. 1280px·390px 화면을 찍어 눈으로 본다.
- [ ] **Step 5: Commit** `Add the new collection request screen`

### Task 9: 화면 — 내가 만든 요청, 요청 결과

**Files:** Create `web/js/views/requests.js`, `web/js/views/request-result.js`. Modify `web/js/app.js`(route `requests`, `request/<번호>`), `web/js/base.js`(`App.download(fileName, base64, mimeType)` — `certs.js`의 파일 받기 코드를 옮겨 함께 쓴다), `web/js/views/certs.js`, `web/index.html`, `web/css/app.css`, e2e.

**Interfaces:**
- Consumes: `request.mine`, `request.result`, `request.get`, `request.setTargets`, `request.close`, `request.delete`, `request.excel`, `request.options`.
- Produces: `App.showRequests()`, `App.showRequestResult(id)`, `App.download`.

- 내가 만든 요청: 카드 목록(제목, `연수 이수 조사 · 아동학대`, 기한, `대상 N명`, 상태 알약 `진행 중`/`마감`). 관리자에게는 `전체 요청 보기` 체크(만든 사람 이름이 함께 보임). 없으면 `아직 만든 요청이 없습니다.` + `새 취합 요청` 버튼.
- 요청 결과: 머리(제목, 안내문, 기한, 조사 연수와 이수 기간, 만든 사람), 요약 `이수 2명 / 대상 4명`, 표(`이름, 직종, 부서, 상태, 이수일, 시간, 이수번호, 근거`; `App.statePill`), 버튼 `현황 엑셀 받기`, `대상 고치기`(펼치면 사용 중인 사람 체크 목록 + `대상 저장`), `마감하기`, `삭제`. 마감·삭제는 누르면 그 자리에 `정말 마감할까요? 마감하면 대상을 고칠 수 없습니다.` / `정말 삭제할까요? 되돌릴 수 없습니다.`와 `예`·`아니요` 버튼이 나온다. 삭제 뒤에는 `#requests`로. 없는 요청이면 `요청을 찾을 수 없습니다.`와 목록으로 가는 링크.

- [ ] **Step 1: 실패하는 시험** (e2e) — 도우미 `makeSurvey(page, opts)`(Task 8의 흐름으로 요청 하나 만들기)를 둔다.
  - `조사 결과에 이수 여부가 보인다`: 김하늘이 이수증을 올려 확인 → 로그아웃 → 박서연이 조사를 만들면 표에서 김하늘 줄이 `이수`·`꾸러미`, 이준호 줄이 `미이수`, 요약 `이수 1명 / 대상 4명`.
  - `현황 엑셀을 받는다`: 내려받은 파일 이름이 `…_현황.xlsx`이고 내용이 `PK`로 시작한다.
  - `대상을 고치면 표가 바뀐다`, `마감하면 대상을 고칠 수 없다`(버튼이 사라지고 알약이 `마감`), `삭제하면 목록에서 사라진다`(새로고침해도).
  - `남이 만든 요청 주소로 가면 찾을 수 없다고 나온다`(이준호).
  - `관리자는 전체 요청을 본다`(김하늘이 `전체 요청 보기`를 켜면 박서연의 요청이 보임).
  - `좁은 화면(390px)에서 요청 결과가 가로로 넘치지 않는다`.
- [ ] **Step 2:** e2e → 새 시험 실패.
- [ ] **Step 3:** 화면을 만든다. 늦게 온 답이 다른 화면을 덮지 않게 `App.isCurrentPage`를 `request/<번호>`에도 쓸 수 있게 한다.
- [ ] **Step 4:** e2e 통과, 화면을 찍어 본다.
- [ ] **Step 5: Commit** `Add my requests and the survey result screen`

### Task 10: 화면 — 서식에 채워 받기, 이수증 묶음

**Files:** Modify `web/js/views/request-result.js`, `web/css/app.css`, e2e.

**Interfaces:** Consumes `request.template.read`, `request.template.fill`, `request.bundle.list`, `request.bundle.get`, `App.download`.

- `서식에 채워 받기` 카드: 엑셀 파일 고르기(끌어다 놓기도 됨 — `certs.js`의 방식) → `서식 읽기` → 찾은 머리글 줄(`머리글은 3번째 줄입니다.` + 줄 번호 입력)과 항목 여덟 개마다 select(`연결 안 함` + 머리글 칸 글자들, 추측한 값이 미리 골라짐). 이름이 이미 적힌 서식이면 `서식에 이름이 N명 적혀 있습니다. 이름이 같은 줄에만 채웁니다.` → `채워서 받기` → 내려받기 + `N명을 채웠습니다.`와, 있으면 `서식에 없는 사람: …`.
- `이수증 묶음 받기` 카드: 사본을 켠 요청에서만 보인다. 사유를 보여 주고 `받을 파일 보기` → 파일 이름 목록과 `파일이 없는 사람: …`, 묶음마다 `묶음 1 받기 (2개)` 버튼. 안내 `받을 때마다 기록이 남고, 이수증 주인이 그 기록을 봅니다.` 받은 뒤 `missing`이 있으면 `드라이브에서 찾지 못한 파일: …`.

- [ ] **Step 1: 실패하는 시험** (e2e) — 가짜 엑셀은 `서식.xlsx`라는 이름의 탭 글자 파일.
  - `서식을 올리면 칸을 추측하고 채워서 돌려준다`: `연번\t성명\t이수일자` → `이름` select가 `성명`, `이수일` select가 `이수일자`로 골라져 있고, `채워서 받기` → 내려받은 내용에 `김하늘\t2026-03-22`가 있다. `3명을 채웠습니다.` 같은 안내.
  - `이름 칸을 고르지 않으면 안내가 보인다`.
  - `엑셀이 아닌 서식은 올릴 수 없다`.
  - `사본을 켠 요청에서 묶음을 받으면 주인의 첫 화면에 기록이 보인다`: 받기까지 여기서, 기록 확인은 Task 11에서 넓힌다(여기서는 `…_이수증.zip`이 내려오는 것까지).
  - `사본을 켜지 않은 요청에는 묶음 카드가 없다`.
- [ ] **Step 2:** e2e → 실패.
- [ ] **Step 3:** 화면을 만든다.
- [ ] **Step 4:** e2e 통과, 화면을 찍어 본다.
- [ ] **Step 5: Commit** `Add form filling and certificate bundle downloads to the result screen`

### Task 11: 화면 — 내 할 일과 관리 화면 채우기

**Files:** Modify `web/js/views/home.js`, `web/js/views/admin.js`, `web/css/app.css`, e2e.

**Interfaces:** Consumes `request.inbox`, `access.mine`, `admin.access.list`.

- 내 할 일 › `내가 내야 할 것`: 받은 요청 카드(제목, `만든 사람 · 기한 12월 24일`, 기한이 지났으면 `기한 지남` 꼬리표, 안내문). 연수 조사에서 `미이수`면 `이수증 올리기` 버튼(`#certs`), `이수`면 `이수 확인됨 (2026-03-22)`, `해당 없음`이면 `내 직종은 해당 없음`. 없으면 지금의 빈 안내.
- 내 할 일 › `내 이수증을 받아 간 기록`: 표(`받은 사람, 연수, 요청, 사유, 때`). 없으면 `아직 없습니다.` 최근 10건만 보이고 더 있으면 `모두 보기`로 펼친다.
- 관리 › `이수증 받은 기록`: 표(`받은 사람, 주인, 연수, 요청, 사유, 때`), 없으면 빈 안내.

- [ ] **Step 1: 실패하는 시험** (e2e)
  - `받은 요청이 내 할 일에 보인다`: 박서연이 조사를 만들면 이준호 첫 화면에 그 제목과 `이수증 올리기`가, 이미 이수한 김하늘에게는 `이수 확인됨`이 보인다. 대상이 아닌 한지우에게는 빈 안내.
  - `이수증을 올려 확인하면 받은 요청이 이수 확인됨으로 바뀐다`(이준호가 개별 이수증을 올려 `아동학대`에 연결).
  - `묶음을 받으면 주인의 첫 화면과 관리 화면에 기록이 보인다`: 박서연이 묶음을 받은 뒤 김하늘 첫 화면의 기록 표에 `박서연`과 사유가, 관리 화면의 표에 `박서연`·`김하늘`이 보인다. 이준호의 첫 화면에는 없다.
  - 기존 `홈에는 빈 상태 안내가 보인다`는 그대로 통과한다.
- [ ] **Step 2:** e2e → 실패.
- [ ] **Step 3:** 화면을 고친다.
- [ ] **Step 4:** e2e 통과, `npm test` 통과, 화면을 찍어 본다.
- [ ] **Step 5: Commit** `Show received requests and the certificate access log`

### Task 12: 설치 안내와 마무리

**Files:** Modify `docs/install.md`, `README.md`, `backend/test/docs.test.js`.

- [ ] **Step 1: 실패하는 시험** — `docs.test.js`: `install.md`에 `설치_4_엑셀권한`이 있고, 새 절의 순서가 `붙여 넣기 → 설치_1_시트준비 → 설치_4_엑셀권한 → 새 버전 배포`이며, 확인표에 `새 취합 요청`·`현황 엑셀`·`서식에 채워`·`이수증 묶음`·`받아 간 기록`이 있다.
- [ ] **Step 2:** `npm test` → 실패.
- [ ] **Step 3:** `install.md`에 "9. 2단계-나로 올릴 때 (취합 요청과 연수 이수 조사)" 절을 넣고(뒤 절 번호를 민다), 권한 창이 한 번 더 뜨는 까닭(다른 스프레드시트를 만들고 읽는 권한)을 한 줄로 적는다. README의 단계 표시를 고친다.
- [ ] **Step 4:** `npm test`, `timeout 250 npm run test:e2e`, `npm run build` → 모두 통과.
- [ ] **Step 5: Commit** `Document the stage 2b install steps`

---

## 마무리 확인

- `npm test` 전부 통과, `timeout 250 npm run test:e2e` 전부 통과, `npm run build` 성공.
- `grep -rn "confirm(\|alert(\|innerHTML" web/js` → 결과 없음.
- 저장소에 실제 이름·번호·파일이 없다(`git diff main --stat`로 더한 파일을 훑는다).
- 실제 구글에서만 확인할 수 있는 것(관리자가 배포한 뒤): `설치_4_엑셀권한`, 실제 엑셀 서식에 채운 결과의 모양, 실제 이수증 묶음 zip. 사용자에게 확인을 부탁한다.
