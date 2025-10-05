module.exports = (req, res) => {
  try {
    req.session.destroy(() => {
      res.status(200).end();
    });
  } catch {
    res.status(500).json({ error: 'Failed to logout' });
  }
};