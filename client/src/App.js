import React, { useState, useRef, useEffect } from 'react';
import './App.css';

function Navbar() {
  return (
    <nav className="navbar">
      <span className="navbar-icon">🔗</span>
      <span className="navbar-title">QLink</span>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <span>Made with <span style={{color: '#ff4d4f', fontWeight: 'bold', fontSize: '1.1em'}}>❤</span> by Yash</span>
    </footer>
  );
}

function LoginBox() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  return (
    <div className="container login-container">
      <h1>Welcome to QLink</h1>
      <p style={{ color: '#f4f4f4', marginTop: 0, marginBottom: 12 }}>Sign in to continue</p>
      {error && (
        <div className="error" style={{ marginBottom: 16 }}>
          Please sign in with your institute email (itbhu.ac.in).
        </div>
      )}
      <a href="http://localhost:5000/auth/google" className="nav-btn google-btn">
        <span>Sign in with Google</span>
      </a>
    </div>
  );
}

function App() {
  const [url, setUrl] = useState('');
  const [shortUrl, setShortUrl] = useState('');
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef();

  useEffect(() => {
    fetch('http://localhost:5000/api/current_user', { credentials: 'include' })
      .then(res => res.json())
      .then(data => setUser(data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const handleShorten = async () => {
    setError('');
    setQr('');
    setShortUrl('');
    setCopied(false);
    if (!url) {
      setError('Please enter a URL');
      return;
    }
    try {
      const res = await fetch('http://localhost:5000/external-shorten', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      if (data.shortUrl) setShortUrl(data.shortUrl);
      else setError(data.error || 'Error shortening URL');
    } catch (err) {
      setError('Failed to shorten URL');
    }
  };

  const handleQr = async () => {
    setError('');
    setQr('');
    setShortUrl('');
    setCopied(false);
    try {
      const res = await fetch('http://localhost:5000/qrcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      if (data.qr) setQr(data.qr);
      else setError(data.error || 'Error generating QR');
    } catch (err) {
      setError('Server error');
    }
  };

  const handleCopy = async () => {
    if (!shortUrl) return;
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      setError('Failed to copy');
    }
  };

  const handleBulkUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('http://localhost:5000/bulk-shorten', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'shortened_urls.csv';
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        alert('Failed to process file');
      }
    } catch {
      alert('Failed to process file');
    }
    fileInputRef.current.value = '';
  };

  if (loading) return null;
  if (!user) {
    return (
      <>
        <Navbar />
        <LoginBox />
        <Footer />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div className="container">
        <h1>URL Shortener & QR Code Generator</h1>
        <input
          type="text"
          placeholder="Enter URL..."
          value={url}
          onChange={e => setUrl(e.target.value)}
        />
        <div className="button-group">
          <button onClick={handleShorten}>Shorten</button>
          <button onClick={handleQr}>Generate QR</button>
        </div>
        {shortUrl && (
          <div className="result">
            <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <span>Short URL: <a href={shortUrl} target="_blank" rel="noopener noreferrer">{shortUrl}</a></span>
              <button className="icon-btn copy-btn" onClick={handleCopy} aria-label="Copy short URL" title="Copy">
                📋
              </button>
              {copied && <span className="copied-hint">Copied!</span>}
            </p>
          </div>
        )}
        {qr && (
          <div className="result">
            <img src={qr} alt="QR Code" />
            <br />
            <button style={{marginTop: '0'}} onClick={async () => {
              if (navigator.share && navigator.canShare && navigator.canShare({ files: [new File([qr], 'qr.png', { type: 'image/png' })] })) {
                const res = await fetch(qr);
                const blob = await res.blob();
                const file = new File([blob], 'qr.png', { type: 'image/png' });
                try {
                  await navigator.share({
                    files: [file],
                    title: 'QR Code',
                    text: 'Here is your QR code!'
                  });
                } catch (err) {
                }
              } else {
                const a = document.createElement('a');
                a.href = qr;
                a.download = 'qr.png';
                a.click();
              }
            }}>Share QR</button>
          </div>
        )}
        <div className="bulk-upload">
          <label htmlFor="bulk-upload-input" className="bulk-upload-label">
            Bulk Shorten (CSV):
          </label>
          <input
            id="bulk-upload-input"
            type="file"
            accept=".csv"
            ref={fileInputRef}
            onChange={handleBulkUpload}
            className="bulk-upload-input"
          />
        </div>
        {error && <div className="error">{error}</div>}
      </div>
      <Footer />
    </>
  );
}

export default App;
