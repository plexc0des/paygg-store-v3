const config = require("../config");

function requireAdmin(req, res, next) {
  // Super-admin via the dashboard's own login (config.ADMIN_EMAIL/PASSWORD),
  // OR a regular account that was granted admin rights from the dashboard
  // (Dashboard → Admins) and is signed in through the normal /login flow.
  if (req.session && req.session.isAdmin) return next();
  if (req.session && req.session.user && req.session.user.isAdmin) return next();
  res.redirect("/dashboard/login");
}

module.exports = { requireAdmin };
