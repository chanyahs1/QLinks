import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import { nanoid } from 'nanoid';
import QRCode from 'qrcode';
import fetch from 'node-fetch'; // npm install node-fetch
import multer from 'multer';
import { parse } from 'csv-parse';
import { stringify } from 'csv-stringify';
import session from 'express-session';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 5000;
const urlDatabase = {};

app.use(cors({ origin: 'http://localhost:3000', credentials: true }));
app.use(bodyParser.json());

// Session & Passport setup
app.use(session({
  secret: process.env.SESSION_SECRET || 'qlink_dev_secret',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false },
}));
app.use(passport.initialize());
app.use(passport.session());

// Only allow emails from itbhu.ac.in
const ALLOWED_DOMAIN = 'itbhu.ac.in';

passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID || '1012996525179-k7goviotv44vt0jvi3lnhdht50msan13.apps.googleusercontent.com',
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || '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',
  callbackURL: 'http://localhost:5000/auth/google/callback',
  passReqToCallback: true,
}, (req, accessToken, refreshToken, profile, done) => {
  const emails = profile.emails || [];
  const primaryEmail = emails.length ? emails[0].value : null;
  const domain = primaryEmail ? primaryEmail.split('@')[1]?.toLowerCase() : null;
  const hd = (profile._json && profile._json.hd) ? String(profile._json.hd).toLowerCase() : null;
  if (domain === ALLOWED_DOMAIN || hd === ALLOWED_DOMAIN) {
    return done(null, profile);
  }
  return done(null, false, { message: 'unauthorized_domain' });
}));

passport.serializeUser((user, done) => {
  done(null, user);
});
passport.deserializeUser((user, done) => {
  done(null, user);
});

// Middleware to enforce authentication
function ensureAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}

// Auth routes
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'], prompt: 'select_account' }));

app.get('/auth/google/callback',
  passport.authenticate('google', { failureRedirect: 'http://localhost:3000?error=domain' }),
  (req, res) => {
    res.redirect('http://localhost:3000');
  }
);

app.get('/api/current_user', (req, res) => {
  res.json(req.user || null);
});

app.post('/api/logout', (req, res) => {
  req.logout(() => {
    res.json({ ok: true });
  });
});

// Shorten URL endpoint (auth required)
app.post('/shorten', ensureAuth, (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });
  const code = nanoid(7);
  urlDatabase[code] = url;
  res.json({ shortUrl: `${req.protocol}://${req.get('host')}/s/${code}` });
});

// Redirect endpoint (public)
app.get('/s/:code', (req, res) => {
  const { code } = req.params;
  const url = urlDatabase[code];
  if (url) {
    res.redirect(url);
  } else {
    res.status(404).send('URL not found');
  }
});

// Generate QR code endpoint (auth required)
app.post('/qrcode', ensureAuth, async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });
  try {
    const qr = await QRCode.toDataURL(url);
    res.json({ qr });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Proxy to is.gd for external URL shortening (auth required)
app.post('/external-shorten', ensureAuth, async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });
  try {
    const response = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`);
    const short = await response.text();
    if (short.startsWith('Error:')) {
      res.status(400).json({ error: short });
    } else {
      res.json({ shortUrl: short });
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to shorten URL' });
  }
});

const upload = multer({ storage: multer.memoryStorage() });

// Simple HTML form for manual testing via browser (public)
app.get('/bulk-shorten', (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>Bulk Shorten Test</title></head>
<body style="font-family: Arial, sans-serif; padding: 24px;">
  <h2>Bulk Shorten Test</h2>
  <form action="/bulk-shorten" method="post" enctype="multipart/form-data">
    <p><input type="file" name="file" accept=".csv" required></p>
    <button type="submit">Upload CSV</button>
  </form>
  <p>CSV format: one URL per line or column. Response downloads a CSV with results.</p>
</body>
</html>`);
});

// Bulk shorten (auth required)
app.post('/bulk-shorten', ensureAuth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  parse(req.file.buffer.toString(), { trim: true }, async (err, records) => {
    if (err) return res.status(400).json({ error: 'Invalid CSV' });
    const urlList = records.flat().filter(Boolean);
    const results = [];
    for (const url of urlList) {
      try {
        const response = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`);
        const short = await response.text();
        results.push([url, short.startsWith('Error:') ? '' : short]);
      } catch {
        results.push([url, '']);
      }
    }
    stringify(results, { header: true, columns: ['Original URL', 'Short URL'] }, (err, output) => {
      if (err) return res.status(500).json({ error: 'Failed to generate CSV' });
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=shortened_urls.csv');
      res.send(output);
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
