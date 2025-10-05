
exports.requireAuth = (req, res, next) => {
  const user = req.session?.user || req.user;
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  req.user = user;
  next();
};
  
exports.requireAdmin = (req, res, next) => {
  const user = req.session?.user || req.user;
  
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (user.status !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  req.user = user;
  next();
};
  