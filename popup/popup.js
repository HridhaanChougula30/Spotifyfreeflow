// Spotify Ad Shield - Popup Controller
document.addEventListener('DOMContentLoaded', () => {
  const masterToggle = document.getElementById('masterToggle');
  const controlCard = document.getElementById('controlCard');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const statusDesc = document.getElementById('statusDesc');
  const adsBlockedEl = document.getElementById('adsBlockedCount');
  const timeSavedEl = document.getElementById('timeSavedCount');
  const openSpotifyBtn = document.getElementById('openSpotifyBtn');
  const resetStatsBtn = document.getElementById('resetStatsBtn');

  // Format seconds into readable string (e.g. 45s, 3.5m, 1.2h)
  function formatTime(seconds) {
    if (!seconds || seconds <= 0) return '0s';
    if (seconds < 60) return `${seconds}s`;
    const minutes = (seconds / 60).toFixed(1);
    if (minutes < 60) return `${minutes}m`;
    const hours = (seconds / 3600).toFixed(1);
    return `${hours}h`;
  }

  // Update UI components based on enabled state
  function updateUIState(enabled) {
    masterToggle.checked = enabled;
    controlCard.classList.toggle('active', enabled);
    statusDot.classList.toggle('inactive', !enabled);
    statusText.classList.toggle('inactive', !enabled);

    document.querySelectorAll('.metric-graph').forEach((graph) => {
      graph.classList.toggle('paused', !enabled);
    });

    if (enabled) {
      statusText.textContent = 'ACTIVE PROTECTION';
      statusDesc.textContent = 'Blocking audio ads, banners & popups';
    } else {
      statusText.textContent = 'PROTECTION PAUSED';
      statusDesc.textContent = 'Click switch to re-enable shield';
    }
  }

  // Sync data from storage
  function refreshData() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(
        { enabled: true, adsBlocked: 0, timeSavedSeconds: 0 },
        (res) => {
          updateUIState(res.enabled !== false);
          adsBlockedEl.textContent = (res.adsBlocked || 0).toLocaleString();
          timeSavedEl.textContent = formatTime(res.timeSavedSeconds || 0);
        }
      );
    } else {
      updateUIState(true);
      adsBlockedEl.textContent = '0';
      timeSavedEl.textContent = '0s';
    }
  }

  // Handle master toggle change
  masterToggle.addEventListener('change', () => {
    const isEnabled = masterToggle.checked;
    updateUIState(isEnabled);

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage(
        { type: 'SET_STATE', enabled: isEnabled },
        () => {
          if (chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ enabled: isEnabled });
          }
        }
      );
    }
  });

  // Open / Switch to Spotify Web Player
  openSpotifyBtn.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ url: '*://*.spotify.com/*' }, (tabs) => {
        if (tabs && tabs.length > 0) {
          chrome.tabs.update(tabs[0].id, { active: true });
          if (tabs[0].windowId && chrome.windows) {
            chrome.windows.update(tabs[0].windowId, { focused: true });
          }
        } else {
          chrome.tabs.create({ url: 'https://open.spotify.com' });
        }
      });
    } else {
      window.open('https://open.spotify.com', '_blank');
    }
  });

  // Open Social Links reliably in new tab
  function bindExternalLink(id, url) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url });
      } else {
        window.open(url, '_blank');
      }
    });
  }

  bindExternalLink('youtubeLink', 'https://www.youtube.com/@hridhaan_chougula');
  bindExternalLink('instagramLink', 'https://www.instagram.com/hridhaan_chougula/');

  // Reset statistics
  resetStatsBtn.addEventListener('click', () => {
    if (confirm('Reset your ad blocking statistics?')) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ adsBlocked: 0, timeSavedSeconds: 0 }, () => {
          refreshData();
        });
      } else {
        adsBlockedEl.textContent = '0';
        timeSavedEl.textContent = '0s';
      }
    }
  });

  // Listen for storage changes in real-time
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.adsBlocked || changes.timeSavedSeconds || changes.enabled !== undefined) {
          refreshData();
        }
      }
    });
  }

  // Initial load
  refreshData();
});
