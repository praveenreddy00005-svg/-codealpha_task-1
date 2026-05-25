const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Helper to generate a random code
function generateShortCode(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// Helper to validate URLs
function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

// API: Shorten URL
app.post('/api/shorten', async (req, res) => {
  try {
    let { url, customCode } = req.body;

    if (!url) {
      return res.status(400).json({ success: false, error: 'URL is required.' });
    }

    url = url.trim();
    if (!isValidUrl(url)) {
      return res.status(400).json({ success: false, error: 'Invalid URL format. Please include http:// or https://' });
    }

    let shortCode = '';
    if (customCode) {
      shortCode = customCode.trim();
      
      // Validate custom code
      if (shortCode.length < 3 || shortCode.length > 20) {
        return res.status(400).json({ success: false, error: 'Custom alias must be between 3 and 20 characters long.' });
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(shortCode)) {
        return res.status(400).json({ success: false, error: 'Custom alias can only contain alphanumeric characters, underscores, and hyphens.' });
      }

      // Check if code is already taken
      const isTaken = await db.isCodeTaken(shortCode);
      if (isTaken) {
        return res.status(409).json({ success: false, error: 'This custom alias is already taken. Please choose another one.' });
      }
    } else {
      // Generate a unique random code
      let attempts = 0;
      const maxAttempts = 10;
      
      while (attempts < maxAttempts) {
        shortCode = generateShortCode();
        const isTaken = await db.isCodeTaken(shortCode);
        if (!isTaken) break;
        attempts++;
      }

      if (attempts >= maxAttempts) {
        return res.status(500).json({ success: false, error: 'Failed to generate a unique short code. Please try again.' });
      }
    }

    // Save to database
    const savedRecord = await db.saveUrl(shortCode, url);
    
    // Construct the short URL based on host header
    const host = req.get('host');
    const protocol = req.protocol;
    const shortUrl = `${protocol}://${host}/${shortCode}`;

    return res.status(201).json({
      success: true,
      data: {
        ...savedRecord,
        shortUrl
      }
    });
  } catch (err) {
    console.error('Error shortening URL:', err);
    return res.status(500).json({ success: false, error: 'An unexpected server error occurred.' });
  }
});

// API: Get URL list & statistics
app.get('/api/urls', async (req, res) => {
  try {
    const urls = await db.getAllUrls();
    const host = req.get('host');
    const protocol = req.protocol;

    const urlsWithFullShortLink = urls.map(item => ({
      ...item,
      shortUrl: `${protocol}://${host}/${item.short_code}`
    }));

    return res.json({ success: true, urls: urlsWithFullShortLink });
  } catch (err) {
    console.error('Error fetching URLs:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch links.' });
  }
});

// Redirect short code to original URL
app.get('/:code', async (req, res) => {
  try {
    const { code } = req.params;
    
    // Ignore static assets request by browser (like favicon.ico)
    if (code === 'favicon.ico') {
      return res.status(404).end();
    }

    const record = await db.getUrlAndIncrementClicks(code);
    
    if (record) {
      return res.redirect(302, record.original_url);
    } else {
      // Redirect to home with not found query param
      return res.redirect(302, `/?error=notfound&code=${code}`);
    }
  } catch (err) {
    console.error('Error handling redirect:', err);
    return res.redirect(302, '/?error=servererror');
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
