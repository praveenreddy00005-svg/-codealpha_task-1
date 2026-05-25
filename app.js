document.addEventListener('DOMContentLoaded', () => {
  const shortenForm = document.getElementById('shorten-form');
  const longUrlInput = document.getElementById('long-url');
  const customCodeInput = document.getElementById('custom-code');
  const submitBtn = document.getElementById('submit-btn');
  const resultBox = document.getElementById('result-box');
  const shortenedUrlInput = document.getElementById('shortened-url');
  const copyBtn = document.getElementById('copy-btn');
  const qrCodeImg = document.getElementById('qr-code-img');
  const qrCodeWrapper = document.querySelector('.qr-code-wrapper');
  const qrDownloadBtn = document.getElementById('qr-download-btn');
  const historyList = document.getElementById('history-list');
  const refreshBtn = document.getElementById('refresh-btn');
  const toastContainer = document.getElementById('toast-container');

  const API_BASE = 'http://127.0.0.1:3000';

  checkUrlParams();
  loadHistory();

  shortenForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const longUrl = longUrlInput.value.trim();
    const customCode = customCodeInput.value.trim();
    
    if (!longUrl) {
      showToast('Please enter a destination URL.', 'error');
      return;
    }

    submitBtn.disabled = true;
    const originalBtnContent = submitBtn.innerHTML;
    submitBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> <span>Creating Link...</span>`;

    try {
      const response = await fetch(`${API_BASE}/api/shorten`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ url: longUrl, customCode: customCode || undefined })
      });

      const result = await response.json();

      if (response.ok && result.success) {
        showToast('Link shortened successfully!', 'success');
        
        resultBox.classList.remove('hidden');
        shortenedUrlInput.value = result.data.shortUrl;
        
        generateQrCode(result.data.shortUrl);
        
        customCodeInput.value = '';
        longUrlInput.value = '';
        
        loadHistory();
      } else {
        showToast(result.error || 'Failed to shorten URL.', 'error');
      }
    } catch (err) {
      console.error('Error during fetch:', err);
      showToast('Connection to server failed. Please try again.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnContent;
    }
  });

  copyBtn.addEventListener('click', () => {
    copyToClipboard(shortenedUrlInput.value, copyBtn);
  });

  refreshBtn.addEventListener('click', () => {
    const icon = refreshBtn.querySelector('i');
    icon.classList.add('fa-spin');
    loadHistory().finally(() => {
      setTimeout(() => icon.classList.remove('fa-spin'), 600);
    });
  });

  function checkUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const errorType = params.get('error');
    const missingCode = params.get('code');

    if (errorType === 'notfound') {
      showToast(`Short code "${missingCode || ''}" not found or expired.`, 'error');
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (errorType === 'servererror') {
      showToast('A server error occurred during redirection.', 'error');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }

  async function loadHistory() {
    try {
      const response = await fetch(`${API_BASE}/api/urls`);
      const data = await response.json();

      if (response.ok && data.success) {
        renderHistory(data.urls);
      } else {
        console.error('Failed to load links:', data.error);
      }
    } catch (err) {
      console.error('Error loading history:', err);
    }
  }

  function renderHistory(urls) {
    if (!urls || urls.length === 0) {
      historyList.innerHTML = `
        <tr class="empty-state-row">
          <td colspan="5">
            <div class="empty-state">
              <i class="fa-solid fa-folder-open empty-icon"></i>
              <p>No shortened links yet. Shorten a URL above to get started!</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    historyList.innerHTML = '';
    
    urls.forEach(item => {
      const tr = document.createElement('tr');
      
      const createdDate = new Date(item.created_at);
      const formattedDate = createdDate.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
      
      const displayUrl = item.original_url.length > 50 
        ? item.original_url.substring(0, 47) + '...'
        : item.original_url;

      tr.innerHTML = `
        <td class="original-url-cell">
          <a href="${item.original_url}" target="_blank" title="${item.original_url}">
            ${escapeHtml(displayUrl)}
          </a>
        </td>
        <td>
          <a href="${item.shortUrl}" target="_blank" class="short-code-link">
            ${item.short_code} <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:0.7rem;"></i>
          </a>
        </td>
        <td>
          <span class="clicks-badge">${item.clicks} clicks</span>
        </td>
        <td>
          <span class="date-text" title="${createdDate.toLocaleString()}">${formattedDate}</span>
        </td>
        <td class="action-cell">
          <button class="btn btn-secondary btn-table-copy" data-url="${item.shortUrl}">
            <i class="fa-regular fa-copy"></i> Copy
          </button>
        </td>
      `;

      const inlineCopyBtn = tr.querySelector('.btn-table-copy');
      inlineCopyBtn.addEventListener('click', () => {
        copyToClipboard(item.shortUrl, inlineCopyBtn);
      });

      historyList.appendChild(tr);
    });
  }

  function generateQrCode(url) {
    qrCodeWrapper.classList.add('loading');
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(url)}`;
    
    qrCodeImg.onload = () => {
      qrCodeWrapper.classList.remove('loading');
    };
    
    qrCodeImg.src = qrUrl;
    qrDownloadBtn.href = qrUrl;
  }

  // Copy implementation with fallback
  function copyToClipboard(text, buttonElement) {
    if (!navigator.clipboard) {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        triggerCopyFeedback(buttonElement);
      } catch (err) {
        showToast('Unable to copy. Please manually copy the link.', 'error');
      }
      document.body.removeChild(textarea);
      return;
    }

    navigator.clipboard.writeText(text)
      .then(() => {
        triggerCopyFeedback(buttonElement);
      })
      .catch(() => {
        showToast('Failed to copy to clipboard.', 'error');
      });
  }

  // Animate button feedback on copy success
  function triggerCopyFeedback(btn) {
    const originalHtml = btn.innerHTML;
    const isTableBtn = btn.classList.contains('btn-table-copy');
    
    btn.innerHTML = `<i class="fa-solid fa-check" style="color: #10b981;"></i> <span>Copied!</span>`;
    showToast('Copied to clipboard!', 'info');
    
    setTimeout(() => {
      btn.innerHTML = originalHtml;
    }, 2000);
  }

  // Toast alert system
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconClass = 'fa-circle-info';
    if (type === 'success') iconClass = 'fa-circle-check';
    if (type === 'error') iconClass = 'fa-triangle-exclamation';

    toast.innerHTML = `
      <i class="fa-solid ${iconClass}"></i>
      <div class="toast-message">${escapeHtml(message)}</div>
    `;

    toastContainer.appendChild(toast);

    // Auto-remove toast after 4s
    setTimeout(() => {
      toast.classList.add('removing');
      toast.addEventListener('transitionend', () => {
        toast.remove();
      });
    }, 4000);
  }

  // Simple HTML escaping helper for safety
  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
});
