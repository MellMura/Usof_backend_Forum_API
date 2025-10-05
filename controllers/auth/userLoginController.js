const bcrypt = require('bcryptjs');
const User = require('../../models/User');

module.exports = async (req, res) => {
  try {
    const { login, email, password } = req.body || {};

    if (!login || !email || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const userFound = await User.findAuthByLogin(login);

    if (!userFound) {
      return res.status(400).json({ error: 'Credentials do not match' });
    }

    if (String(userFound.email).toLowerCase() !== String(email).toLowerCase()) {
      return res.status(400).json({ error: 'Credentials do not match' });
    }

    const ok = bcrypt.compareSync(password, userFound.password);

    if (!ok) return res.status(400).json({ error: 'Credentials do not match' });

    if (Number(userFound.email_verified) !== 1) {
      return res.status(400).json({ error: 'E-mail not verified' });
    }

    if (req.session) {
      req.session.user = { id: userFound.id, login: userFound.login, status: userFound.status };
    }

    return res.status(200).json({ id: userFound.id, login: userFound.login, status: userFound.status });
  } catch (e) {
    console.error('Login error:', e);
    return res.status(500).json({ error: 'Failed to login' });
  }
};
