// 요청 분배와 권한 검사. 새 기능은 ACTIONS 표에 줄을 더한다.
//   auth: 로그인 필요, beforeChange: 첫 비밀번호 변경 전에도 허용, admin: 관리자만
//   run(ctx) -> 응답.  ctx = {store, platform, user, token, payload}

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
    run: function (c) { return ok({ staff: listStaff(c.store) }); },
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
};

function handle(request, store, platform) {
  try {
    var req = request !== null && typeof request === 'object' ? request : {};
    var name = typeof req.action === 'string' ? req.action : '';
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) return fail('UNKNOWN_ACTION');
    var action = ACTIONS[name];
    var ctx = {
      store: store,
      platform: platform,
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
