require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const session = require('express-session');

const apiRouter = require('./routes/apiRouter');

const app = express();

app.set('trust proxy', 1);

app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: false,
    sameSite: 'lax', 
    maxAge: 7 * 24 * 60 * 60 * 1000,
  },
}));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use((req, _res, next) => {
  if (req.session && req.session.user) {
    req.user = req.session.user;
  }
  next();
});
app.get('/', (_req, res) => res.redirect('/admin'));

async function start() {
  const { admin, buildAdminRouter } = await import('./admin/index.mjs');
  const adminRouter = await buildAdminRouter();
  app.use(admin.options.rootPath, adminRouter);
app.use((err, req, res, next) => {
  console.error('Express error:', err && (err.stack || err));
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

  app.use(cookieParser());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', apiRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ error: err.message || 'Server error' });
  });

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
  console.log(`OK. Server running on http://localhost:${PORT}`);
  });
}

start().catch((e) => {
  console.error('Failed to start:', e);
  process.exit(1);
});

