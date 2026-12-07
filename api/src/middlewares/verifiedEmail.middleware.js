import ApiError from '../utils/ApiError.js';

// Viec lien quan tien / ban hang (nop ho so ban, dang ban, rut tien, mua goi, mua truyen) can
// email da xac thuc. Dat sau `auth` (auth.middleware select emailVerifiedAt).
const requireVerifiedEmail = (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized('Authentication required'));
  if (!req.user.emailVerifiedAt) {
    return next(ApiError.forbidden('Bạn cần xác thực email trước khi thực hiện thao tác này.'));
  }
  next();
};

export default requireVerifiedEmail;
