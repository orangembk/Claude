# 취합함 1단계(기반) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 교직원이 이름과 비밀번호로 로그인하고, 관리자가 명단 시트에서 계정을 일괄 발급·관리할 수 있는 뼈대를 만든다.

**Architecture:** 화면은 `web/`의 정적 HTML·CSS·JS(빌드 없음)이고 깃허브 페이지로 배포한다. 뒷단은 구글 앱스 스크립트 웹앱 하나(`doPost`)이며, 순수 로직(`backend/src/core/`)과 구글 서비스 연결부(`backend/src/gas/`)를 나눈다. 순수 로직은 `Store`·`Platform` 두 인터페이스만 쓰므로 Node에서 메모리 저장소로 시험하고, 같은 코드를 브라우저 데모 모드의 가짜 뒷단으로도 쓴다.

**Tech Stack:** 순수 JavaScript(ES2019, 모듈 문법 없이 전역 함수 — 앱스 스크립트와 같은 모양), Node 22 내장 시험 도구(`node:test`, `node:assert`, `node:vm`), 미리 설치된 Playwright(`require('playwright')`), GitHub Actions(페이지 배포). npm 의존성은 추가하지 않는다.

**Spec:** `docs/superpowers/specs/2026-12-18-school-collection-app-design.md` (이 계획은 11장의 1단계만 다룬다. 2~5단계는 각각 별도 계획을 쓴다.)
화면 시안 원본: `docs/superpowers/specs/mockups/*.dc.html` (색·글꼴·간격·문구의 기준. `Main.dc.html`과 `Admin.dc.html`이 이 단계에 해당)

## Global Constraints

- 실제 교직원 이름·전화번호·이수증을 저장소에 넣지 않는다. 시험 자료는 가짜 이름(김하늘, 박서연, 이준호, 정다은, 오세훈, 한지우)만 쓴다.
- 비밀번호·토큰·API 키를 평문으로 시트·저장소·브라우저 코드에 남기지 않는다.
- 모든 권한 검사는 서버(core)에서 한다. 화면에서 숨기는 것으로 대신하지 않는다.
- 아이디는 본인 이름이다. 비교 전에 항상 `String(x).normalize('NFC').trim()` 하고 안쪽 공백을 모두 없앤다.
- 초기 비밀번호는 휴대전화 뒷자리 4자리. 바꾸는 비밀번호는 8자 이상.
- 5번 틀리면 잠긴다. 로그인 토큰은 12시간 뒤 만료된다.
- 부서 값은 `교무부`, `행정실` 두 가지. 교원 구분 값은 `담임`, `전담`, `비교과`, 빈칸.
- 시트 탭 이름과 머리글은 한국어이고 아래 "자료 모양"에 적힌 그대로 쓴다. 시트는 머리글 이름으로 읽는다(칸 순서에 의존하지 않는다).
- 사용자에게 보이는 문구는 모두 한국어. 오류 문구는 무엇이 잘못됐고 어떻게 하면 되는지 말한다.
- 화면 색·글꼴: 바탕 `#F4F6F3`, 카드 `#FFFFFF`, 선 `#DDE3DD`, 글자 `#18211C`, 보조 글자 `#55615A`, 강조 `#0E6655`, 강조 옅음 `#E3F1EC`, 경고 `#A8480A`, 경고 옅음 `#FBEBDD`, 옆 메뉴 바탕 `#17302A`, 새 요청 버튼 `#F2B84B`. 글꼴 `IBM Plex Sans KR`(Google Fonts), 대체 `Apple SD Gothic Neo, Malgun Gothic, sans-serif`. 버튼·입력 높이 44px 이상.
- 커밋 메시지 끝에 저장소 규칙의 Co-Authored-By / Claude-Session 줄을 붙인다. 작업 브랜치는 `claude/elegant-gauss-sn0dox`.

## 자료 모양 (모든 Task가 따른다)

**탭 `교직원`** 머리글: `아이디`, `직종`, `부서`, `학년`, `반`, `교원구분`, `관리자`, `전화뒷자리`, `비밀번호`, `상태`, `첫로그인`, `실패횟수`

- `관리자`, `첫로그인`: `TRUE`/`FALSE` (빈칸은 FALSE)
- `상태`: 빈칸 또는 `미발급`(계정 없음), `사용`, `중지`
- `비밀번호`: `v1$<반복횟수>$<소금 hex>$<해시 hex>`
- `전화뒷자리`: 발급 전에만 값이 있고 발급하면 지운다

**탭 `세션`** 머리글: `토큰해시`, `아이디`, `만료` (ISO 8601 문자열)

**탭 `설정`** 머리글: `항목`, `값`. 기본 줄: `학교이름`=`마천초등학교`, `기준연도시작`=`01-01`, `꾸러미공개`=`TRUE`, `AI사용`=`FALSE`, `AI모델`=`claude-haiku-5-5`

**탭 `직종`** 머리글: `이름`. 기본 줄: `교원`, `일반직`, `공무직`

**Store 인터페이스** (core가 쓰는 유일한 저장 통로)

```js
store.readAll(tab)                          // -> Array<Object>  머리글을 키로 한 객체들. 값은 모두 문자열('' 포함)
store.append(tab, obj)                      // -> void
store.update(tab, keyField, keyValue, patch) // -> boolean  첫 번째로 맞는 줄에 patch 적용. 없으면 false
store.remove(tab, keyField, keyValue)       // -> number   지운 줄 수
```

**Platform 인터페이스**

```js
platform.sha256Hex(str)   // -> 64자 hex
platform.randomHex(bytes) // -> bytes*2자 hex
platform.now()            // -> Date
```

**응답 모양**: 성공 `{ok:true, data}`, 실패 `{ok:false, error:{code, message}}`.

**오류 코드와 문구**

| code | message |
|---|---|
| `AUTH` | `로그인이 필요합니다. 다시 로그인해 주세요.` |
| `BAD_LOGIN` | `이름 또는 비밀번호가 맞지 않습니다.` |
| `LOCKED` | `비밀번호를 5번 틀려 잠겼습니다. 관리자에게 풀어 달라고 요청하세요.` |
| `MUST_CHANGE_PASSWORD` | `처음 로그인했습니다. 비밀번호를 먼저 바꿔 주세요.` |
| `FORBIDDEN` | `관리자만 할 수 있는 일입니다.` |
| `INVALID` | (상황별 문구. 각 Task에 적음) |
| `NOT_FOUND` | `명단에서 찾을 수 없습니다.` |
| `UNKNOWN_ACTION` | `알 수 없는 요청입니다.` |

**User 객체** (로그인·`me` 응답): `{id, jobType, dept, grade, klass, role, isAdmin, mustChangePassword}` — 각각 `아이디, 직종, 부서, 학년, 반, 교원구분, 관리자, 첫로그인`.

## 파일 구조

```
package.json                       scripts만 (test, test:e2e, build)
backend/src/core/util.js           이름 정규화, 불리언 해석, ok()/fail()
backend/src/core/password.js       해시·검증
backend/src/core/accounts.js       일괄 발급, 잠금 해제, 초기화, 사용 중지, 명단 보기
backend/src/core/auth.js           로그인, 세션, 비밀번호 변경
backend/src/core/settings.js       설정 읽기·쓰기
backend/src/core/router.js         handle(): action 분배와 권한 검사
backend/src/gas/platform.js        Platform 구현 (Utilities)
backend/src/gas/sheets.js          Store 구현 (SpreadsheetApp), 탭 만들기
backend/src/gas/main.js            doPost, 설치용 함수
backend/build.mjs                  위 파일들을 backend/dist/Code.gs 하나로 합침
backend/test/helpers.js            loadCore(), makeMemStore(), makePlatform()
backend/test/*.test.js
web/index.html  web/css/app.css
web/js/api.js                      뒷단 호출 (실제/데모)
web/js/demo-backend.js             브라우저 안 가짜 뒷단 (core 재사용, 개발·시험 전용)
web/js/app.js                      화면 전환, 세션
web/js/views/login.js  change-password.js  home.js  admin.js
web/schools.json
web/test/server.js                 저장소 루트를 띄우는 작은 정적 서버
web/test/e2e.test.js               Playwright 흐름 시험
docs/install.md                    관리자용 설치 안내
.github/workflows/pages.yml
```

core 파일은 `import`/`export`/`require` 없이 최상위 `function` 선언만 둔다. 시험은 `loadCore()`가 core 파일을 순서대로 이어 붙여 `vm` 컨텍스트에서 실행해 전역 함수를 꺼내 쓴다(앱스 스크립트의 전역 범위와 같은 방식).

## Review Focus

설계서가 직접 말하지 않지만 실제 사용에서 걸리기 쉬운 것. 각 항목의 시험은 표시한 Task에 들어 있다.

1. **맥에서 입력한 한글 이름(NFD)과 앞뒤·중간 공백**: `"김 하늘 "`이나 자모가 풀린 이름으로도 `김하늘`로 로그인된다. → Task 1, Task 3
2. **시트가 앞자리 0을 지운 전화 뒷자리**: `전화뒷자리`가 `123`이면 `0123`으로 발급된다. 숫자가 아니거나 5자리 이상이면 건너뛰고 이유를 알린다. → Task 2
3. **명단의 같은 이름·빈 줄**: 같은 아이디가 둘 이상이면 그 이름은 모두 발급하지 않고 알린다. 아이디가 빈 줄은 조용히 무시한다. → Task 2
4. **관리자가 시트 칸 순서를 바꾸거나 칸을 더한 경우**: 머리글 이름으로 읽으므로 그대로 작동한다. 필요한 머리글이 없으면 어떤 탭의 어떤 머리글이 없는지 알려 준다. → Task 5
5. **만료되거나 엉뚱한 토큰, 잠긴 계정에 맞는 비밀번호**: 만료 토큰은 `AUTH`이고 화면은 로그인으로 돌아간다. 잠긴 계정은 맞는 비밀번호여도 `LOCKED`다. → Task 3, Task 6

---

### Task 1: 시험 틀과 비밀번호 해시

**Files:**
- Create: `package.json`, `backend/src/core/util.js`, `backend/src/core/password.js`, `backend/test/helpers.js`
- Test: `backend/test/password.test.js`

**Interfaces:**
- Produces:
  - `normalizeId(value) -> string` — NFC, trim, 모든 공백 제거
  - `toBool(value) -> boolean` — `true`, `'TRUE'`, `'true'`, `'예'`, `'Y'`, `'1'`만 true
  - `ok(data) -> {ok:true,data}`, `fail(code, message) -> {ok:false,error:{code,message}}`
  - `ERR` — 위 표의 code→message 객체 (`ERR.AUTH` 등)
  - `hashPassword(platform, plain, iterations) -> string` (`v1$…` 형식, `iterations` 기본 `PASSWORD_ITERATIONS = 1000`)
  - `verifyPassword(platform, plain, stored) -> boolean`
  - 시험 도우미 `loadCore() -> object`(core 전역 함수 모음), `makeMemStore(initial) -> store`(+ `store.tabs`로 내부 배열 접근), `makePlatform({now}) -> platform`(+ `platform.setNow(date)`)

- [ ] **Step 1: `package.json`과 `backend/test/helpers.js` 작성**

`package.json`의 scripts: `"test": "node --test backend/test/"`, `"test:e2e": "node --test web/test/"`, `"build": "node backend/build.mjs"`. `"private": true`, 의존성 없음.

`loadCore()`는 `backend/src/core/`의 파일을 `util.js, password.js, accounts.js, auth.js, settings.js, router.js` 순서로(없는 파일은 건너뜀) 읽어 이어 붙이고 `vm.runInNewContext`로 실행한 컨텍스트를 돌려준다. `makeMemStore(initial)`는 `{탭이름: [객체...]}`를 깊은 복사해 Store 인터페이스를 구현한다. 값은 문자열로 저장한다. `makePlatform`은 `node:crypto`로 `sha256Hex`·`randomHex`를 구현하고 `now`는 고정 가능하다.

- [ ] **Step 2: 실패하는 시험 작성 (`backend/test/password.test.js`)**

```js
const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makePlatform } = require('./helpers.js');
const core = loadCore();
const platform = makePlatform({});

test('normalizeId: NFD·공백을 정리한다', () => {
  assert.strictEqual(core.normalizeId(' 김 하늘 '), '김하늘');
  assert.strictEqual(core.normalizeId('김하늘'.normalize('NFD')), '김하늘');
  assert.strictEqual(core.normalizeId(null), '');
});
test('toBool', () => {
  for (const v of [true, 'TRUE', 'true', '예', 'Y', '1']) assert.strictEqual(core.toBool(v), true);
  for (const v of [false, '', 'FALSE', '아니오', undefined]) assert.strictEqual(core.toBool(v), false);
});
test('hashPassword: 형식과 검증', () => {
  const h = core.hashPassword(platform, '0123');
  const parts = h.split('$');
  assert.strictEqual(parts[0], 'v1');
  assert.strictEqual(parts[1], '1000');
  assert.strictEqual(parts[2].length, 32);
  assert.strictEqual(parts[3].length, 64);
  assert.strictEqual(core.verifyPassword(platform, '0123', h), true);
  assert.strictEqual(core.verifyPassword(platform, '0124', h), false);
});
test('hashPassword: 같은 비밀번호도 소금이 달라 결과가 다르다', () => {
  assert.notStrictEqual(core.hashPassword(platform, 'abcd1234'), core.hashPassword(platform, 'abcd1234'));
});
test('verifyPassword: 망가진 저장값은 false', () => {
  assert.strictEqual(core.verifyPassword(platform, 'x', ''), false);
  assert.strictEqual(core.verifyPassword(platform, 'x', 'v1$abc'), false);
});
```

- [ ] **Step 3: 실패 확인** — Run: `npm test` / Expected: FAIL (`core.normalizeId is not a function`)

- [ ] **Step 4: `util.js`, `password.js` 구현**

해시 알고리즘(고정): `h = sha256Hex(salt + ':' + plain)`; 이후 `iterations - 1`번 `h = sha256Hex(h + ':' + salt + ':' + plain)`. 소금은 `randomHex(16)`. 검증은 저장값의 반복 횟수와 소금으로 다시 계산해 비교한다.

- [ ] **Step 5: 통과 확인** — Run: `npm test` / Expected: PASS (5 tests)

- [ ] **Step 6: Commit** — `git add package.json backend && git commit -m "Add test harness and password hashing"`

---

### Task 2: 명단과 계정 일괄 발급

**Files:**
- Create: `backend/src/core/accounts.js`
- Test: `backend/test/accounts.test.js`

**Interfaces:**
- Consumes: `normalizeId`, `toBool`, `hashPassword`, Store, Platform
- Produces:
  - `findStaff(store, id) -> Object|null` — 정규화한 아이디로 `교직원` 줄 찾기
  - `toUser(row) -> User`
  - `listStaff(store) -> Array<{id, jobType, dept, grade, klass, role, isAdmin, status}>` — `status`는 `미발급`/`첫 로그인 전`/`사용 중`/`잠김`/`사용 중지` (잠김 = `사용`이면서 `실패횟수 >= 5`; 잠김이 `첫 로그인 전`보다 우선)
  - `issueAccounts(store, platform) -> {issued: string[], skipped: Array<{id, reason}>}`
  - `unlockAccount(store, id) -> boolean` — `실패횟수`를 `0`으로
  - `resetPassword(store, platform, id, last4) -> {ok:boolean, reason?:string}` — 비밀번호를 last4로, `첫로그인`=`TRUE`, `실패횟수`=`0`, 그 사람의 세션 모두 삭제
  - `deactivateAccount(store, id) -> boolean` — `상태`=`중지`, 세션 삭제
  - `normalizeLast4(value) -> string|null` — 숫자 1~4자리면 왼쪽을 0으로 채운 4자리, 아니면 null
  - `MAX_FAILS = 5`

- [ ] **Step 1: 실패하는 시험 작성**

```js
const test = require('node:test');
const assert = require('node:assert');
const { loadCore, makeMemStore, makePlatform } = require('./helpers.js');
const core = loadCore();
const platform = makePlatform({});
const row = (o) => Object.assign({아이디:'',직종:'교원',부서:'교무부',학년:'',반:'',교원구분:'',관리자:'',전화뒷자리:'',비밀번호:'',상태:'',첫로그인:'',실패횟수:''}, o);

test('normalizeLast4', () => {
  assert.strictEqual(core.normalizeLast4('123'), '0123');
  assert.strictEqual(core.normalizeLast4(7), '0007');
  assert.strictEqual(core.normalizeLast4('4821'), '4821');
  assert.strictEqual(core.normalizeLast4('12345'), null);
  assert.strictEqual(core.normalizeLast4('12a4'), null);
  assert.strictEqual(core.normalizeLast4(''), null);
});
test('issueAccounts: 새 사람만 발급하고 뒷자리를 지운다', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'김하늘', 전화뒷자리:'123'}),
    row({아이디:'박서연', 상태:'사용', 비밀번호:'v1$1000$aa$bb'}),
    row({아이디:'정다은', 전화뒷자리:''}),
    row({아이디:''}),
  ]});
  const r = core.issueAccounts(store, platform);
  assert.deepStrictEqual(r.issued, ['김하늘']);
  assert.deepStrictEqual(r.skipped, [{id:'정다은', reason:'전화 뒷자리가 비어 있거나 숫자 4자리가 아닙니다.'}]);
  const kim = store.tabs.교직원[0];
  assert.strictEqual(kim.상태, '사용');
  assert.strictEqual(kim.첫로그인, 'TRUE');
  assert.strictEqual(kim.전화뒷자리, '');
  assert.strictEqual(kim.실패횟수, '0');
  assert.strictEqual(core.verifyPassword(platform, '0123', kim.비밀번호), true);
  assert.strictEqual(store.tabs.교직원[1].비밀번호, 'v1$1000$aa$bb');
});
test('issueAccounts: 같은 이름은 모두 건너뛴다', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'이준호', 전화뒷자리:'1111'}), row({아이디:'이 준호', 전화뒷자리:'2222'}),
  ]});
  const r = core.issueAccounts(store, platform);
  assert.deepStrictEqual(r.issued, []);
  assert.strictEqual(r.skipped.length, 2);
  assert.strictEqual(r.skipped[0].reason, '같은 이름이 둘 이상 있습니다. 이름 뒤에 숫자를 붙여 구분해 주세요.');
});
test('listStaff: 상태 표시', () => {
  const store = makeMemStore({교직원: [
    row({아이디:'가', 상태:''}), row({아이디:'나', 상태:'사용', 첫로그인:'TRUE'}),
    row({아이디:'다', 상태:'사용', 첫로그인:'FALSE'}), row({아이디:'라', 상태:'사용', 첫로그인:'TRUE', 실패횟수:'5'}),
    row({아이디:'마', 상태:'중지'}),
  ]});
  assert.deepStrictEqual(core.listStaff(store).map(s => s.status), ['미발급','첫 로그인 전','사용 중','잠김','사용 중지']);
  assert.strictEqual('비밀번호' in core.listStaff(store)[0], false);
});
test('resetPassword·unlock·deactivate', () => {
  const store = makeMemStore({교직원: [row({아이디:'김하늘', 상태:'사용', 첫로그인:'FALSE', 실패횟수:'5', 비밀번호:'v1$1000$aa$bb'})],
    세션: [{토큰해시:'x', 아이디:'김하늘', 만료:'2999-01-01T00:00:00.000Z'}]});
  assert.strictEqual(core.unlockAccount(store, '김하늘'), true);
  assert.strictEqual(store.tabs.교직원[0].실패횟수, '0');
  assert.deepStrictEqual(core.resetPassword(store, platform, '김하늘', 'abcd'), {ok:false, reason:'전화 뒷자리는 숫자 4자리여야 합니다.'});
  assert.deepStrictEqual(core.resetPassword(store, platform, '김하늘', '77'), {ok:true});
  assert.strictEqual(core.verifyPassword(platform, '0077', store.tabs.교직원[0].비밀번호), true);
  assert.strictEqual(store.tabs.교직원[0].첫로그인, 'TRUE');
  assert.strictEqual(store.tabs.세션.length, 0);
  assert.strictEqual(core.deactivateAccount(store, '김하늘'), true);
  assert.strictEqual(store.tabs.교직원[0].상태, '중지');
  assert.strictEqual(core.unlockAccount(store, '없는사람'), false);
});
```

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (`core.normalizeLast4 is not a function`)
- [ ] **Step 3: `accounts.js` 구현** — 발급 대상은 `상태`가 빈칸 또는 `미발급`인 줄. `store.update`의 키는 시트에 적힌 원래 `아이디` 값으로 넘긴다(정규화 전 값).
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add roster listing and bulk account issuing"`

---

### Task 3: 로그인, 세션, 비밀번호 변경

**Files:**
- Create: `backend/src/core/auth.js`
- Test: `backend/test/auth.test.js`

**Interfaces:**
- Consumes: Task 1·2의 함수, `ERR`, `ok`, `fail`
- Produces:
  - `login(store, platform, name, password) -> ok({token, user}) | fail(BAD_LOGIN|LOCKED)`
  - `resolveSession(store, platform, token) -> User|null` — 만료·없는 토큰·`중지` 계정은 null. 만료된 줄은 지운다.
  - `logout(store, platform, token) -> ok({})`
  - `changePassword(store, platform, user, currentPassword, newPassword) -> ok({user}) | fail(INVALID|BAD_LOGIN)`
  - `SESSION_HOURS = 12`, `MIN_PASSWORD_LENGTH = 8`

규칙:
- 없는 이름, `사용`이 아닌 상태, 틀린 비밀번호는 모두 같은 `BAD_LOGIN`.
- `실패횟수 >= 5`면 비밀번호를 확인하지 않고 `LOCKED`.
- 틀리면 `실패횟수 + 1`. 그 결과 5가 되면 그 응답부터 `LOCKED`.
- 맞으면 `실패횟수 = 0`, 토큰 `randomHex(32)` 발급, `세션`에 `sha256Hex(token)`·아이디·만료(지금 + 12시간) 저장.
- `changePassword`의 `INVALID` 문구: 8자 미만 `새 비밀번호는 8자 이상이어야 합니다.`, 현재와 같음 `새 비밀번호가 지금 비밀번호와 같습니다. 다른 비밀번호를 넣어 주세요.` 현재 비밀번호가 틀리면 `BAD_LOGIN`(실패횟수는 올리지 않음). 성공하면 `첫로그인 = FALSE`, 이 사용자의 다른 세션은 지우고 지금 세션은 남긴다 — 이를 위해 `changePassword`는 `user.tokenHash`를 쓴다(`resolveSession`이 돌려주는 User에 `tokenHash`를 붙이고, 라우터가 응답에서는 뺀다).

- [ ] **Step 1: 실패하는 시험 작성** — 다음 시험을 각각 `test()`로 쓴다. 준비물: `issueAccounts`로 `김하늘`(뒷자리 `0123`) 발급한 메모리 저장소, `now` 고정 플랫폼.
  - `login: 성공` — `login(store, p, ' 김 하늘', '0123')` → `ok`, `data.token` 64자, `data.user.id === '김하늘'`, `data.user.mustChangePassword === true`, `세션` 1줄이고 `토큰해시 !== token`.
  - `login: NFD 이름` — `'김하늘'.normalize('NFD')`로도 성공.
  - `login: 틀림` — 없는 이름과 틀린 비밀번호 둘 다 `error.code === 'BAD_LOGIN'`이고 문구가 같다.
  - `login: 5번 틀리면 잠김` — 4번은 `BAD_LOGIN`, 5번째는 `LOCKED`, 이후 맞는 비밀번호도 `LOCKED`. `unlockAccount` 뒤에는 성공.
  - `login: 성공하면 실패횟수 0` — 2번 틀린 뒤 성공하면 `실패횟수 === '0'`.
  - `login: 중지·미발급 계정은 BAD_LOGIN`.
  - `resolveSession: 12시간` — 발급 11시간 59분 뒤 User, 12시간 1분 뒤 null이고 `세션` 줄이 지워짐. `resolveSession(store, p, 'garbage')`와 `''`·`undefined`는 null.
  - `changePassword` — 7자는 `INVALID`(문구 위와 같음), 현재 비밀번호 틀리면 `BAD_LOGIN`, `'0123'`→`'0123'`은 `INVALID`, 성공 뒤 `user.mustChangePassword === false`이고 새 비밀번호로 로그인 성공·옛 비밀번호는 실패. 다른 기기 세션은 사라지고 지금 토큰은 계속 유효.
  - `logout` — 뒤에 `resolveSession`이 null.

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (`core.login is not a function`)
- [ ] **Step 3: `auth.js` 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add login, sessions and password change"`

---

### Task 4: 설정과 요청 분배(권한 검사)

**Files:**
- Create: `backend/src/core/settings.js`, `backend/src/core/router.js`
- Test: `backend/test/router.test.js`

**Interfaces:**
- Consumes: Task 1~3
- Produces:
  - `getSettings(store) -> {schoolName, yearStart, packagePublic, aiEnabled, aiModel}` — `설정` 탭에서 읽고 없는 항목은 자료 모양의 기본값
  - `setSettings(store, patch) -> {ok:boolean, reason?:string}` — 허용 키는 위 5개. `yearStart`는 `MM-DD` 형식만(`기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.`), `schoolName`은 빈 값 불가(`학교 이름을 적어 주세요.`). 줄이 없으면 추가, 있으면 수정.
  - `handle(request, store, platform) -> 응답` — `request = {action, token, payload}`

action 표 (이 단계 전부):

| action | 로그인 | 비밀번호 변경 전 허용 | 관리자만 | payload → data |
|---|---|---|---|---|
| `login` | 불필요 | – | – | `{name, password}` → `{token, user}` |
| `logout` | 필요 | 예 | – | → `{}` |
| `me` | 필요 | 예 | – | → `{user, settings:{schoolName}}` |
| `changePassword` | 필요 | 예 | – | `{currentPassword, newPassword}` → `{user}` |
| `settings.get` | 필요 | 아니오 | – | → settings 전체 |
| `admin.staff.list` | 필요 | 아니오 | 예 | → `{staff: [...]}` |
| `admin.staff.issue` | 필요 | 아니오 | 예 | → `{issued, skipped}` |
| `admin.staff.unlock` | 필요 | 아니오 | 예 | `{id}` → `{}` 또는 `NOT_FOUND` |
| `admin.staff.resetPassword` | 필요 | 아니오 | 예 | `{id, last4}` → `{}` 또는 `INVALID`(reason)/`NOT_FOUND` |
| `admin.staff.deactivate` | 필요 | 아니오 | 예 | `{id}` → `{}` 또는 `NOT_FOUND`. 자기 자신이면 `INVALID` `자기 계정은 사용 중지할 수 없습니다.` |
| `admin.settings.set` | 필요 | 아니오 | 예 | patch → settings 전체 |

검사 순서: 알 수 없는 action → `UNKNOWN_ACTION`; 토큰 → `AUTH`; `mustChangePassword` → `MUST_CHANGE_PASSWORD`; 관리자 → `FORBIDDEN`. `request`가 객체가 아니거나 `payload`가 없으면 빈 객체로 본다. 처리 중 예외는 잡아서 `fail('SERVER', '처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.')`. 응답의 user에는 `tokenHash`가 없어야 한다.

- [ ] **Step 1: 실패하는 시험 작성** — 준비물: 관리자 `김하늘`(비밀번호 변경 완료), 일반 `박서연`(변경 완료), 첫 로그인 전 `정다은`. 시험:
  - `handle({action:'nope'})` → `UNKNOWN_ACTION`.
  - 토큰 없이 `me` → `AUTH`; `handle(null, …)` → `UNKNOWN_ACTION`.
  - `정다은` 토큰으로 `settings.get` → `MUST_CHANGE_PASSWORD`; `me`와 `changePassword`는 통과.
  - `박서연` 토큰으로 표의 `admin.*` 6개 모두 → `FORBIDDEN`.
  - `김하늘` 토큰으로 `admin.staff.list` → `data.staff.length === 3`, 어떤 항목에도 `비밀번호`·`tokenHash` 키 없음.
  - `me` 응답의 `data.user`에 `tokenHash` 없음, `data.settings.schoolName === '마천초등학교'`.
  - `admin.staff.deactivate {id:'김하늘'}`(자기 자신) → `INVALID`. `{id:'없는사람'}` → `NOT_FOUND`.
  - `admin.settings.set {yearStart:'3월'}` → `INVALID`(문구 위와 같음); `{yearStart:'03-01', aiEnabled:true}` → `data.yearStart === '03-01'`, `data.aiEnabled === true`, 이후 `settings.get`도 같음.
  - `admin.settings.set {apiKey:'x'}` → 허용되지 않은 키는 무시되고 `설정` 탭에 `apiKey` 줄이 생기지 않음.
  - store가 예외를 던지게 만든 뒤 `me` → `error.code === 'SERVER'`.

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (`core.handle is not a function`)
- [ ] **Step 3: `settings.js`, `router.js` 구현** — action 표를 `{name: {auth, allowBeforeChange, admin, run}}` 객체 하나로 두고 `handle`이 그 표로 검사한다(2단계 이후 action을 줄만 더해 넣을 수 있게).
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "Add settings and action router with permission checks"`

---

### Task 5: 앱스 스크립트 연결부와 한 파일 빌드

**Files:**
- Create: `backend/src/gas/platform.js`, `backend/src/gas/sheets.js`, `backend/src/gas/main.js`, `backend/build.mjs`
- Modify: `.gitignore` (추가: `backend/dist/`, `node_modules/`)
- Test: `backend/test/sheets.test.js`, `backend/test/build.test.js`

**Interfaces:**
- Consumes: `handle`, `hashPassword`, `normalizeLast4`
- Produces (앱스 스크립트 전역):
  - `makeSheetStore(spreadsheet) -> store` — Store 구현. 머리글 줄(1행)의 이름으로 읽고 쓴다. 값은 `String()`으로 바꿔 돌려준다(불리언 `true` → `'TRUE'`, 빈 칸 → `''`). 탭이 없거나 `SCHEMA`의 필수 머리글이 없으면 `Error('"교직원" 탭에 "상태" 칸이 없습니다. 머리글을 확인해 주세요.')` 모양으로 던진다.
  - `SCHEMA` — 자료 모양의 탭별 머리글 배열
  - `ensureTabs(spreadsheet)` — 없는 탭을 만들고 머리글과 기본 줄(설정·직종)을 넣는다. 있는 탭은 건드리지 않되 빠진 머리글은 오른쪽 끝에 더한다.
  - `makeGasPlatform() -> platform`
  - `doPost(e)` — `e.postData.contents`를 JSON으로 읽어 `LockService.getScriptLock()`(최대 20초 대기)로 감싸 `handle` 호출, `ContentService`로 JSON 응답. JSON이 아니면 `UNKNOWN_ACTION`.
  - `doGet()` — `{ok:true,data:{service:'취합함'}}` (배포 확인용)
  - `설치_1_시트준비()` — 스크립트가 붙은 스프레드시트에 `ensureTabs`
  - `설치_2_관리자만들기()` — `교직원` 탭 첫 번째 사람 줄을 `관리자=TRUE`로 하고 그 줄의 `전화뒷자리`로 계정 발급. 뒷자리가 없으면 `Error('교직원 탭 2행에 관리자 이름과 전화뒷자리를 먼저 적어 주세요.')`
- 스프레드시트는 `SpreadsheetApp.getActiveSpreadsheet()`(시트에 붙은 스크립트 방식)로 얻는다.
- `backend/build.mjs`: `core/util.js, password.js, accounts.js, auth.js, settings.js, router.js, gas/platform.js, gas/sheets.js, gas/main.js` 순서로 이어 붙여 `backend/dist/Code.gs`에 쓴다. 맨 위에 `// 취합함 뒷단 — 이 파일은 자동으로 만들어집니다. 직접 고치지 마세요.` 한 줄.

- [ ] **Step 1: 실패하는 시험 작성 (`sheets.test.js`)** — 2차원 배열로 된 가짜 스프레드시트(`getSheetByName`, `insertSheet`, `getDataRange().getValues()`, `getRange(r,c,nr,nc).setValues()`, `appendRow`, `deleteRow`, `getLastRow`, `getLastColumn`만 구현)를 `backend/test/helpers.js`에 `makeFakeSpreadsheet(tabs)`로 더하고, core + `gas/sheets.js`를 함께 로드해 시험한다.
  - `readAll: 머리글 이름으로 읽는다` — 칸 순서가 `상태, 아이디, 메모(모르는 칸), …`로 섞인 `교직원` 탭에서 `readAll('교직원')[0].아이디 === '김하늘'`.
  - `readAll: 값은 문자열` — 셀 값 `true`, `123`, `''` → `'TRUE'`, `'123'`, `''`.
  - `update: 맞는 줄의 해당 칸만 바꾸고 모르는 칸은 그대로`.
  - `append: 머리글 순서에 맞춰 넣고 없는 키는 빈칸`.
  - `remove: 맞는 줄을 모두 지우고 개수를 돌려준다`.
  - `필수 머리글이 없으면 탭과 칸 이름을 알려 준다` — `상태` 칸이 없는 탭에서 `readAll` → `/"교직원" 탭에 "상태" 칸이 없습니다/`.
  - `ensureTabs: 빈 스프레드시트에 4개 탭과 기본 줄` — `설정`에 5줄, `직종`에 3줄. 다시 불러도 줄이 늘지 않는다.
  - `sheet store로 core가 그대로 돈다` — 가짜 시트 위에서 `issueAccounts` → `login` 성공.

- [ ] **Step 2: 실패하는 시험 작성 (`build.test.js`)** — `node backend/build.mjs` 실행 뒤 `backend/dist/Code.gs`를 `vm`에서 가짜 전역(`SpreadsheetApp`, `LockService`, `ContentService`, `Utilities`)과 함께 실행했을 때 `doPost`, `doGet`, `설치_1_시트준비`, `설치_2_관리자만들기`, `handle`이 함수로 존재한다. 가짜 전역으로 `doPost({postData:{contents: JSON.stringify({action:'nope'})}})`를 부르면 응답 본문의 `error.code === 'UNKNOWN_ACTION'`, `doPost({postData:{contents:'not json'}})`도 같다. 파일에 `require(`나 `import ` 문자열이 없다.

- [ ] **Step 3: 실패 확인** — Run: `npm test` / Expected: FAIL
- [ ] **Step 4: 구현** — `makeGasPlatform`: `sha256Hex`는 `Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8)`의 바이트를 hex로, `randomHex`는 `Utilities.getUuid()`를 이어 붙여 해시한 값에서 필요한 길이만큼.
- [ ] **Step 5: 통과 확인** — Run: `npm test` / Expected: PASS
- [ ] **Step 6: Commit** — `git commit -m "Add Apps Script adapters and single-file build"`

---

### Task 6: 화면 틀, 로그인, 첫 비밀번호 변경

**Files:**
- Create: `web/index.html`, `web/css/app.css`, `web/js/api.js`, `web/js/demo-backend.js`, `web/js/app.js`, `web/js/views/login.js`, `web/js/views/change-password.js`, `web/schools.json`, `web/test/server.js`
- Test: `web/test/e2e.test.js`

**Interfaces:**
- Consumes: `handle` (데모 모드에서 core 파일을 `<script>`로 불러 사용)
- Produces (브라우저 전역 `App` 네임스페이스 하나):
  - `App.api.call(action, payload) -> Promise<data>` — 실패면 `{code, message}`를 담은 `Error`로 reject. 토큰은 `sessionStorage['chwihap.token']`. `AUTH` 오류면 토큰을 지우고 `App.showLogin()`을 부른다.
  - `App.state = {user, settings}`
  - `App.showLogin()`, `App.showChangePassword()`, `App.showHome()`(Task 7에서 구현, 이 Task에서는 `#view`에 `내 할 일` 제목만), `App.render(el)` — `#view` 내용을 바꿈
  - `App.el(tag, attrs, children) -> HTMLElement` — 화면 조립 도우미(`innerHTML`에 사용자 값을 넣지 않기 위해 모든 화면이 이것만 쓴다)
- 주소 규칙: `?s=<학교코드>`. `web/schools.json`은 `{"macheon": {"name": "마천초등학교", "endpoint": ""}}`. 코드가 없으면 `schools.json`의 첫 학교. `endpoint`가 빈 문자열이면 안내 화면: `아직 뒷단 주소가 등록되지 않았습니다. 설치 안내(docs/install.md)의 5번을 따라 주소를 넣어 주세요.`
- 데모 모드: `?s=demo`이고 호스트가 `localhost` 또는 `127.0.0.1`일 때만. `demo-backend.js`가 `/backend/src/core/*.js`를 차례로 불러 메모리 Store(브라우저 구현)와 Web Crypto 없이 쓸 수 있는 동기 SHA-256(순수 JS 구현을 이 파일에 포함)을 만들고, 가짜 명단 6명(김하늘=관리자·뒷자리 0123·교원·교무부·3학년·담임, 박서연 4821, 이준호 5550, 정다은 0007, 오세훈=일반직·행정실 3141, 한지우=공무직·행정실 2718)을 `issueAccounts`로 발급한다. `App.api.call`은 `handle`을 부른다. 데모 자료는 `sessionStorage['chwihap.demo']`에 저장해 새로고침해도 유지된다.
- 실제 모드 호출: `fetch(endpoint, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify({action, token, payload})})`. 네트워크 실패 문구: `서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.`

화면 문구(고정):
- 로그인: 제목 `취합함`, 위에 학교 이름, 입력 라벨 `이름`, `비밀번호`, 버튼 `로그인`, 도움말 `처음이라면 비밀번호는 휴대전화 뒷자리 4자리입니다.` 오류는 서버 message를 입력 아래 `role="alert"`로 표시.
- 비밀번호 변경: 제목 `비밀번호 바꾸기`, 설명 `처음 로그인했습니다. 앞으로 쓸 비밀번호를 정해 주세요. 8자 이상이어야 합니다.`, 라벨 `지금 비밀번호`, `새 비밀번호`, `새 비밀번호 확인`, 버튼 `바꾸고 시작하기`. 두 새 비밀번호가 다르면 서버에 보내지 않고 `새 비밀번호 두 칸이 서로 다릅니다.`
- 모든 입력에 `id`와 연결된 `<label>`. 비밀번호 칸은 `autocomplete="current-password"`/`"new-password"`.

시작 흐름(`app.js`): 토큰이 있으면 `me` 호출 → `mustChangePassword`면 변경 화면, 아니면 홈. 토큰이 없거나 `AUTH`면 로그인.

- [ ] **Step 1: `web/test/server.js` 작성** — `startServer() -> Promise<{url, close}>`: 저장소 루트를 정적으로 띄운다(빈 포트, `.html .css .js .json` MIME, 경로에 `..` 금지).

- [ ] **Step 2: 실패하는 시험 작성 (`web/test/e2e.test.js`)** — `node:test` + `require('playwright')`의 `chromium.launch()`. 각 시험은 새 컨텍스트에서 `${url}/web/index.html?s=demo`를 연다.
  - `첫 로그인은 비밀번호를 바꿔야 넘어간다` — 이름 `정다은`, 비밀번호 `0007` → 제목 `비밀번호 바꾸기`. 새 비밀번호 `short` → `새 비밀번호는 8자 이상이어야 합니다.` 두 칸 다르게 → `새 비밀번호 두 칸이 서로 다릅니다.` 올바르게(`sae-bimil-99`) → 제목 `내 할 일`.
  - `틀린 비밀번호` → `이름 또는 비밀번호가 맞지 않습니다.`가 `role=alert`에 보인다.
  - `공백이 섞인 이름으로도 로그인된다` — `' 정 다은 '`.
  - `5번 틀리면 잠긴다` — `한지우`로 5번 틀림 → `비밀번호를 5번 틀려 잠겼습니다. 관리자에게 풀어 달라고 요청하세요.`
  - `새로고침해도 로그인이 유지된다` — 로그인·변경 뒤 `page.reload()` → `내 할 일`.
  - `토큰이 망가지면 로그인 화면으로 돌아간다` — 로그인 뒤 `sessionStorage['chwihap.token']='garbage'`로 바꾸고 reload → 로그인 화면.
  - `학교 주소가 없으면 안내가 보인다` — `?s=macheon` → `아직 뒷단 주소가 등록되지 않았습니다.` 포함.
  - `실제 서버 주소에서는 데모가 열리지 않는다` — 단위 수준: `App.isDemoAllowed('example.github.io') === false`, `'localhost' → true`.

- [ ] **Step 3: 실패 확인** — Run: `npm run test:e2e` / Expected: FAIL (페이지 없음)
- [ ] **Step 4: 구현** — CSS는 Global Constraints의 색·글꼴 값을 `:root` 변수로 두고 시안의 카드·버튼·입력 모양을 따른다. 로그인·변경 화면은 가운데 카드(최대 폭 400px).
- [ ] **Step 5: 통과 확인** — Run: `npm run test:e2e` / Expected: PASS (8 tests)
- [ ] **Step 6: 화면 한 번 보기** — 데모 모드 로그인 화면을 1280px과 390px 폭으로 캡처해 글자 잘림·겹침이 없는지 눈으로 확인하고, 문제가 있으면 고친다.
- [ ] **Step 7: Commit** — `git commit -m "Add web shell with login and first-password change"`

---

### Task 7: 홈 틀과 관리 화면

**Files:**
- Create: `web/js/views/home.js`, `web/js/views/admin.js`, `web/js/views/shell.js`
- Modify: `web/js/app.js`, `web/index.html`, `web/css/app.css`
- Test: `web/test/e2e.test.js` (추가)

**Interfaces:**
- Consumes: `App.api.call`, `App.el`, `App.state`
- Produces: `App.shell(activeKey, contentEl) -> HTMLElement`(옆 메뉴 + 본문), `App.showHome()`, `App.showAdmin()`, 주소 해시 `#home`, `#admin`

옆 메뉴(시안 `Main.dc.html`과 같은 모양): 학교 이름, `취합함`, 메뉴 `내 할 일`, `내 이수증`, `법정꾸러미 현황`, `내가 만든 요청`, (관리자에게만) `관리 · 명단과 설정`, 버튼 `새 취합 요청`, 아래에 이름과 `직종 · 학년/부서 · 교원구분` 한 줄, `비밀번호 바꾸기`, `로그아웃`. 이 단계에 없는 메뉴(`내 이수증`, `법정꾸러미 현황`, `내가 만든 요청`, `새 취합 요청`)는 눌러도 이동하지 않고 `aria-disabled="true"`에 `준비 중` 꼬리표를 단다. 휴대전화 폭에서는 메뉴가 본문 위로 쌓인다.

홈(`내 할 일`): 제목, `내가 내야 할 것` 카드에 `아직 받은 요청이 없습니다.`, `내 연수 현황` 카드에 `이수증 올리기는 다음 단계에서 열립니다.`

관리 화면(시안 `Admin.dc.html` 기준, 이 단계 범위만):
- `교직원 명단` 표: `아이디 (이름)`, `직종`, `부서`, `학년`, `교원 구분`, `계정 상태`, `관리`. 상태는 알약 모양(사용 중 = 강조색, 나머지 = 경고색). 표는 `<table>`에 `<th scope>`를 쓰고 좁은 화면에서는 가로로 스크롤된다.
- 위 버튼 `계정 일괄 발급` → `admin.staff.issue` → 결과 안내 `N명에게 계정을 발급했습니다.` + 건너뛴 사람과 이유 목록. 0명이고 건너뛴 사람도 없으면 `새로 발급할 사람이 없습니다. 명단 시트에 이름과 전화뒷자리를 먼저 적어 주세요.`
- 줄마다 `관리` 칸: 잠김이면 `잠금 풀기`; `비밀번호 초기화`(누르면 그 줄 아래에 `전화 뒷자리 4자리` 입력과 `초기화` 버튼이 펼쳐짐); `사용 중지`(누르면 같은 자리에 `정말 사용 중지할까요?` `사용 중지` `취소`가 펼쳐짐 — `confirm()`을 쓰지 않는다). 미발급·사용 중지 줄에는 버튼 없음. 자기 줄에는 `사용 중지` 없음.
- 아래 `설정` 카드: `학교 이름`(글자), `기준 연도 시작일`(글자, 예 `01-01`), `법정꾸러미 현황 공개`(체크) + `저장` → `admin.settings.set`. 성공 `저장했습니다.` AI 설정은 5단계에서 넣는다.
- 설명 한 줄: `아이디는 본인 이름, 초기 비밀번호는 휴대전화 뒷자리 4자리입니다. 명단은 구글 스프레드시트의 "교직원" 탭에서 고칩니다.`
- 서버 오류는 해당 카드 위 `role="alert"`에 message 그대로 표시.

- [ ] **Step 1: 실패하는 시험 추가**
  - `일반 교직원에게는 관리 메뉴가 없다` — `박서연` 로그인(변경 포함) → 메뉴에 `관리` 없음, 주소를 `#admin`으로 바꿔도 `관리자만 할 수 있는 일입니다.`가 보이고 명단 표는 없다.
  - `관리자는 명단을 본다` — `김하늘` → `#admin` → 표에 6줄, `정다은` 줄 상태 `첫 로그인 전`.
  - `잠긴 계정을 푼다` — 다른 컨텍스트 없이 같은 페이지에서: 로그아웃 → `한지우` 5번 틀림 → `김하늘` 로그인 → `한지우` 줄 `잠김` → `잠금 풀기` → 상태가 `첫 로그인 전`으로.
  - `비밀번호 초기화` — `박서연` 줄 초기화에 `12` 입력 → 성공 뒤 로그아웃 → `박서연`/`0012` 로그인 → `비밀번호 바꾸기` 화면. `abcd` 입력 시 `전화 뒷자리는 숫자 4자리여야 합니다.`
  - `사용 중지` — `이준호` 사용 중지 → 상태 `사용 중지` → 로그아웃 → `이준호` 로그인 → `이름 또는 비밀번호가 맞지 않습니다.`
  - `설정 저장` — 학교 이름을 `시험초등학교`로 저장 → reload → 옆 메뉴 학교 이름이 `시험초등학교`. 시작일 `3월` → `기준 연도 시작일은 03-01처럼 월-일로 적어 주세요.`
  - `로그아웃` → 로그인 화면, reload 해도 로그인 화면.
  - `좁은 화면에서 가로로 넘치지 않는다` — 뷰포트 390×844에서 `#admin`: `document.documentElement.scrollWidth <= 390`.

- [ ] **Step 2: 실패 확인** — Run: `npm run test:e2e` / Expected: 새 시험 FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `npm test && npm run test:e2e` / Expected: 모두 PASS
- [ ] **Step 5: 화면 한 번 보기** — 홈과 관리 화면을 1280px·390px으로 캡처해 시안과 견주고 눈에 띄는 차이·잘림을 고친다.
- [ ] **Step 6: Commit** — `git commit -m "Add home shell and admin roster screen"`

---

### Task 8: 설치 안내와 페이지 배포

**Files:**
- Create: `docs/install.md`, `.github/workflows/pages.yml`, `README.md`
- Test: `backend/test/docs.test.js`

**Interfaces:**
- Consumes: `backend/dist/Code.gs`(빌드 결과), `web/schools.json`, 설치 함수 이름

`docs/install.md`(관리자용, 한국어, 전문 용어는 풀어서)의 순서:
1. 학교용 구글 계정으로 새 스프레드시트를 만들고 이름을 `취합함 자료`로 한다. (개인 계정보다 학교·교육청 계정 권장)
2. `확장 프로그램 → Apps Script`를 열고 기본 코드를 지운 뒤 `Code.gs` 내용을 붙여 넣는다. (`Code.gs`를 얻는 방법: 저장소에서 `npm run build` 후 `backend/dist/Code.gs`, 또는 개발자가 건네준 파일)
3. 함수 `설치_1_시트준비`를 실행한다(처음에는 권한 허용 창이 뜬다). 시트에 `교직원`, `세션`, `설정`, `직종` 탭이 생긴다.
4. `교직원` 탭 2행에 본인 이름·직종·부서·전화뒷자리를 적고 `설치_2_관리자만들기`를 실행한다. 그 아래 줄에 교직원 명단을 적는다(칸 설명 표 포함: 부서는 `교무부`/`행정실`, 교원구분은 `담임`/`전담`/`비교과`/빈칸).
5. `배포 → 새 배포 → 웹 앱`, 실행 계정 `나`, 액세스 `모든 사용자`로 배포하고 웹 앱 주소(`https://script.google.com/macros/s/…/exec`)를 복사한다. 이 주소를 `web/schools.json`의 `macheon.endpoint`에 넣는다(개발자에게 전달).
6. 앱 주소(`https://<깃허브 페이지 주소>/?s=macheon`)에서 본인 이름과 전화뒷자리로 로그인해 비밀번호를 바꾸고, `관리` 화면에서 `계정 일괄 발급`을 누른다.
7. 코드를 새 버전으로 바꿀 때: 코드를 붙여 넣고 `배포 → 배포 관리 → 수정 → 새 버전`. 주소는 그대로다.
8. 확인표: 로그인됨 / 일괄 발급 뒤 `전화뒷자리` 칸이 비워짐 / `비밀번호` 칸이 `v1$`로 시작함 / 다른 교직원 로그인 시 비밀번호 변경 화면이 뜸 / 5번 틀리면 잠김.
9. 주의: `세션` 탭과 `비밀번호` 칸은 손으로 고치지 않는다. 시트를 다른 사람과 공유하지 않는다.

`.github/workflows/pages.yml`: `main` 브랜치 push와 수동 실행에서 `web/` 폴더를 `actions/upload-pages-artifact` → `actions/deploy-pages`로 배포. 권한 `pages: write`, `id-token: write`, `contents: read`. `web/test/`는 올리지 않는다(업로드 전에 지운다).

`README.md`: 무엇인지 3줄, 폴더 설명, `npm test`·`npm run test:e2e`·`npm run build`, 데모 모드 여는 법(`node web/test/server.js` 후 `…/web/index.html?s=demo`, 가짜 계정 `김하늘`/`0123`), 설계서·설치 안내 링크.

- [ ] **Step 1: 실패하는 시험 작성 (`docs.test.js`)** — `docs/install.md`에 `설치_1_시트준비`, `설치_2_관리자만들기`, `모든 사용자`, `schools.json`, `?s=macheon` 문자열이 있고, 그 두 함수 이름이 빌드된 `Code.gs`에 실제로 선언되어 있다. `pages.yml`에 `path: web`(또는 준비한 업로드 폴더)와 `deploy-pages`가 있다. `web/test/server.js`를 직접 실행하면(`require.main === module`) 주소를 한 줄 출력한다.
- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (파일 없음)
- [ ] **Step 3: 세 파일 작성, `server.js`에 직접 실행 분기 추가**
- [ ] **Step 4: 통과 확인** — Run: `npm test && npm run test:e2e` / Expected: 모두 PASS
- [ ] **Step 5: Commit과 push** — `git commit -m "Add install guide, README and Pages workflow"` 후 `git push -u origin claude/elegant-gauss-sn0dox`

## 이 단계에서 자동으로 확인할 수 없는 것

실제 구글 시트·앱스 스크립트에서의 동작(권한 허용, `doPost` 응답, 잠금, 실제 속도)은 관리자가 `docs/install.md`의 확인표로 본다. 깃허브 페이지는 `main`에 합쳐진 뒤에 켜진다. 저장소가 비공개·무료 요금제여서 페이지를 켤 수 없으면 사용자와 공개 전환 여부를 정한다(설계서 13장).
