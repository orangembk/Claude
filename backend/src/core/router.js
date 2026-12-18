// 요청 분배와 권한 검사. 새 기능은 ACTIONS 표에 줄을 더한다.
//   auth: 로그인 필요, beforeChange: 첫 비밀번호 변경 전에도 허용, admin: 관리자만
//   run(ctx) -> 응답.  ctx = {store, platform, files, user, token, payload}

var ACTIONS = {
  'login': {
    auth: false,
    run: function (c) { return login(c.store, c.platform, c.payload.name, c.payload.password); },
  },
  'logout': {
    auth: true, beforeChange: true,
    run: function (c) { return logout(c.store, c.platform, c.token); },
  },
  'me': {
    auth: true, beforeChange: true,
    run: function (c) {
      return ok({ user: publicUser_(c.user), settings: { schoolName: getSettings(c.store).schoolName } });
    },
  },
  'changePassword': {
    auth: true, beforeChange: true,
    run: function (c) {
      return changePassword(c.store, c.platform, c.user, c.payload.currentPassword, c.payload.newPassword);
    },
  },
  'settings.get': {
    auth: true,
    run: function (c) { return ok(getSettings(c.store)); },
  },
  'admin.staff.list': {
    auth: true, admin: true,
    run: function (c) { return ok({ staff: listStaff(c.store, c.platform.now()) }); },
  },
  'admin.staff.issue': {
    auth: true, admin: true,
    run: function (c) { return ok(issueAccounts(c.store, c.platform)); },
  },
  'admin.staff.unlock': {
    auth: true, admin: true,
    run: function (c) { return unlockAccount(c.store, c.payload.id) ? ok({}) : fail('NOT_FOUND'); },
  },
  'admin.staff.resetPassword': {
    auth: true, admin: true,
    run: function (c) {
      if (!findStaff(c.store, c.payload.id)) return fail('NOT_FOUND');
      var r = resetPassword(c.store, c.platform, c.payload.id, c.payload.last4);
      return r.ok ? ok({}) : fail(r.reason === ERR.NOT_FOUND ? 'NOT_FOUND' : 'INVALID', r.reason);
    },
  },
  'admin.staff.deactivate': {
    auth: true, admin: true,
    run: function (c) {
      if (normalizeId(c.payload.id) === c.user.id) return fail('INVALID', '자기 계정은 사용 중지할 수 없습니다.');
      return deactivateAccount(c.store, c.payload.id) ? ok({}) : fail('NOT_FOUND');
    },
  },
  'admin.settings.set': {
    auth: true, admin: true,
    run: function (c) {
      var r = setSettings(c.store, c.payload);
      return r.ok ? ok(getSettings(c.store)) : fail('INVALID', r.reason);
    },
  },
  'cert.upload': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, uploadCertificate(c.store, c.platform, c.files, c.user, c.payload)); },
  },
  'cert.list': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, listCertificates(c.store, c.user)); },
  },
  'cert.confirm': {
    auth: true,
    run: function (c) { return withTopicCourses_(c.store, confirmCertificate(c.store, c.user, c.payload)); },
  },
  'cert.delete': {
    auth: true,
    run: function (c) { return deleteCertificate(c.store, c.files, c.user, c.payload.id); },
  },
  'cert.file': {
    auth: true,
    run: function (c) { return certificateFile(c.store, c.files, c.user, c.payload.id); },
  },
  'courses.list': {
    auth: true,
    run: function (c) {
      return ok({ courses: listCourses(c.store).map(function (course) {
        return { name: course.name, inPackage: course.inPackage, applies: courseAppliesTo(course, c.user.jobType) };
      }) });
    },
  },
  'status.mine': {
    auth: true,
    run: function (c) {
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var courses = listCourses(c.store);
      var certRows = c.store.readAll(TAB_CERTS);
      return ok({
        period: view.period,
        years: view.years,
        // 이수번호와 이수증 번호는 싣지 않는다(이수증 목록에서 본다).
        rows: myStatus(courses, certRows, c.user, view.period).map(function (r) {
          return { course: r.course, state: r.state, date: r.date, minutes: r.minutes, via: r.via, total: r.total, need: r.need };
        }),
        package: packageStatus(courses, certRows, c.user, view.period),
        // 확인하지 않아 판정에 쓰이지 않는 내 이수증 수(연도와 상관없이).
        unconfirmed: certRows.filter(function (r) { return normalizeId(r['아이디']) === c.user.id && !toBool(r['확인']); }).length,
      });
    },
  },
  'status.package': {
    auth: true,
    run: function (c) {
      var isPublic = getSettings(c.store).packagePublic;
      if (!isPublic && !c.user.isAdmin) return fail('FORBIDDEN', '법정꾸러미 현황은 관리자만 볼 수 있게 설정되어 있습니다.');
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var courses = listCourses(c.store);
      var certRows = c.store.readAll(TAB_CERTS);
      var rows = [];
      listStaff(c.store).forEach(function (person) {
        if (person.status === '사용 중지' || person.status === '미발급') return;
        var s = packageStatus(courses, certRows, person, view.period);
        // 남에게 보이는 것은 이름·직종·이수 여부·이수일뿐이다.
        rows.push({ id: person.id, jobType: person.jobType, state: s.state, date: s.date });
      });
      return ok({ period: view.period, years: view.years, public: isPublic, rows: rows });
    },
  },
  'status.courses': {
    auth: true,
    run: function (c) {
      // 법정꾸러미 현황과 같은 공개 설정을 따른다.
      var isPublic = getSettings(c.store).packagePublic;
      if (!isPublic && !c.user.isAdmin) return fail('FORBIDDEN', '연수 현황은 관리자만 볼 수 있게 설정되어 있습니다.');
      var view = statusView_(c);
      if (!view) return fail('INVALID', '볼 수 있는 연도가 아닙니다.');
      var s = coursesStatus(listCourses(c.store), c.store.readAll(TAB_CERTS), listStaff(c.store), view.period);
      return ok({ period: view.period, years: view.years, public: isPublic, courses: s.courses, rows: s.rows });
    },
  },
  'admin.courses.list': {
    auth: true, admin: true,
    run: function (c) { return courseAdminList(c.store); },
  },
  'admin.courses.save': {
    auth: true, admin: true,
    run: function (c) { return saveCourse(c.store, c.payload); },
  },
  'admin.courses.delete': {
    auth: true, admin: true,
    run: function (c) { return deleteCourse(c.store, c.payload.name); },
  },
  'request.options': {
    auth: true,
    run: function (c) {
      var r = requestOptions(c.store, c.platform);
      if (r.ok) r.data.noticeRead = !!(c.ai && c.ai.hasKey());
      return r;
    },
  },
  'notice.read': {
    auth: true,
    run: function (c) { return noticeRead(c.store, c.platform, c.files, c.ai, c.payload); },
  },
  'admin.ai.status': {
    auth: true, admin: true,
    run: function (c) { return aiStatus(c.store, c.ai); },
  },
  'admin.ai.save': {
    auth: true, admin: true,
    run: function (c) { return aiSave(c.store, c.ai, c.payload); },
  },
  'admin.ai.clear': {
    auth: true, admin: true,
    run: function (c) { return aiClear(c.store, c.ai); },
  },
  'request.preview': {
    auth: true,
    run: function (c) { return previewTargets(c.store, c.platform, c.payload); },
  },
  'request.create': {
    auth: true,
    run: function (c) { return createRequest(c.store, c.platform, c.user, c.payload, c.files); },
  },
  'request.mine': {
    auth: true,
    run: function (c) { return listRequests(c.store, c.user, c.payload.all); },
  },
  'request.get': {
    auth: true,
    run: function (c) { return getRequest(c.store, c.user, c.payload.id); },
  },
  'request.setTargets': {
    auth: true,
    run: function (c) { return setRequestTargets(c.store, c.platform, c.user, c.payload, c.files); },
  },
  'request.close': {
    auth: true,
    run: function (c) { return closeRequest(c.store, c.user, c.payload.id); },
  },
  'request.delete': {
    auth: true,
    run: function (c) { return deleteRequest(c.store, c.user, c.payload.id, c.files); },
  },
  'request.result': {
    auth: true,
    run: function (c) { return requestResult(c.store, c.platform, c.user, c.payload.id, c.files); },
  },
  'request.inbox': {
    auth: true,
    run: function (c) { return requestInbox(c.store, c.platform, c.user, c.files); },
  },
  'request.excel': {
    auth: true,
    run: function (c) { return requestExcel(c.store, c.platform, c.user, c.payload.id); },
  },
  'request.template.read': {
    auth: true,
    run: function (c) { return readTemplate(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.template.fill': {
    auth: true,
    run: function (c) { return fillTemplate(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.bundle.list': {
    auth: true,
    run: function (c) { return bundleList(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.bundle.get': {
    auth: true,
    run: function (c) { return bundleGet(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.table.get': {
    auth: true,
    run: function (c) { return tableGet(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.table.save': {
    auth: true,
    run: function (c) { return tableSave(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.table.submit': {
    auth: true,
    run: function (c) { return tableSubmit(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.table.excel': {
    auth: true,
    run: function (c) { return tableExcel(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.file.submit': {
    auth: true,
    run: function (c) { return submitFile(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'request.file.remove': {
    auth: true,
    run: function (c) { return removeSubmittedFile(c.store, c.files, c.user, c.payload); },
  },
  'request.file.get': {
    auth: true,
    run: function (c) { return getSubmittedFile(c.store, c.files, c.user, c.payload); },
  },
  'request.file.form': {
    auth: true,
    run: function (c) { return getFormFile(c.store, c.files, c.user, c.payload.id); },
  },
  'request.file.bundle.list': {
    auth: true,
    run: function (c) { return fileBundleList(c.store, c.platform, c.files, c.user, c.payload.id); },
  },
  'request.file.bundle.get': {
    auth: true,
    run: function (c) { return fileBundleGet(c.store, c.platform, c.files, c.user, c.payload); },
  },
  'access.mine': {
    auth: true,
    run: function (c) { return myAccessLog(c.store, c.user); },
  },
  'admin.access.list': {
    auth: true, admin: true,
    run: function (c) { return allAccessLog(c.store); },
  },
};

// 화면이 꾸러미 주제를 연수 체크 목록으로 보여 줄 수 있게, 주제마다 이어지는 연수 이름(없으면 '')을 붙인다.
function withTopicCourses_(store, response) {
  if (!response.ok) return response;
  var courses = listCourses(store);
  var certs = response.data.certs || (response.data.cert ? [response.data.cert] : []);
  certs.forEach(function (cert) {
    cert.topicCourses = cert.topics.map(function (topic) { return matchTopic(courses, topic); });
  });
  return response;
}

// 요청의 year(없으면 올해)에 맞는 기준 기간. 고를 수 있는 연도는 올해와 지난 두 해. 범위 밖이면 null.
function statusView_(c) {
  var yearStart = getSettings(c.store).yearStart;
  var thisYear = currentYear(yearStart, c.platform.now());
  var years = [thisYear, thisYear - 1, thisYear - 2];
  var asked = c.payload.year;
  var year = thisYear;
  if (typeof asked === 'number' && Math.floor(asked) === asked) year = asked;
  else if (typeof asked === 'string' && /^\d{4}$/.test(asked.trim())) year = parseInt(asked.trim(), 10);
  if (years.indexOf(year) === -1) return null;
  return { period: periodOf(yearStart, year), years: years };
}

function handle(request, store, platform, files, ai) {
  try {
    var req = request !== null && typeof request === 'object' ? request : {};
    var name = typeof req.action === 'string' ? req.action : '';
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) return fail('UNKNOWN_ACTION');
    var action = ACTIONS[name];
    var ctx = {
      store: store,
      platform: platform,
      files: files,
      ai: ai,
      token: req.token,
      payload: req.payload !== null && typeof req.payload === 'object' ? req.payload : {},
      user: null,
    };
    if (action.auth) {
      ctx.user = resolveSession(store, platform, req.token);
      if (!ctx.user) return fail('AUTH');
      if (ctx.user.mustChangePassword && !action.beforeChange) return fail('MUST_CHANGE_PASSWORD');
      if (action.admin && !ctx.user.isAdmin) return fail('FORBIDDEN');
    }
    return action.run(ctx);
  } catch (e) {
    // 시트 설정 문제처럼 관리자가 고칠 수 있는 오류는 userMessage로 전달된다. 그 밖의 내부 오류 내용은 밖으로 내보내지 않는다.
    if (e && e.userMessage) return fail('SERVER', e.userMessage);
    return fail('SERVER');
  }
}
