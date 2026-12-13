async function handleAuthRoutes(req, res, pathname, authController) {
  if (req.method === 'POST' && pathname === '/api/auth/login') {
    await authController.login(req, res);
    return true;
  }
  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    authController.logout(req, res);
    return true;
  }
  if (req.method === 'POST' && pathname === '/api/auth/password') {
    await authController.changePassword(req, res);
    return true;
  }
  if (req.method === 'POST' && pathname === '/api/auth/forgot-password/request') {
    await authController.requestPasswordResetOtp(req, res);
    return true;
  }
  if (
    req.method === 'POST' &&
    (pathname === '/api/auth/forgot-password/verify' ||
      pathname === '/api/auth/reset-password' ||
      pathname === '/api/auth/forgot-password')
  ) {
    await authController.verifyPasswordResetOtp(req, res);
    return true;
  }
  if (req.method === 'GET' && pathname === '/api/auth/session') {
    authController.session(req, res);
    return true;
  }
  return false;
}

module.exports = { handleAuthRoutes };
