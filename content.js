// Spotify Ad Shield - Content Script
(function () {
  'use strict';

  let isEnabled = true;
  let isCurrentlyAd = false;
  let adSkipDebounce = 0;
  let toastTimeout = null;

  // Load initial settings
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get({ enabled: true }, (res) => {
      isEnabled = res.enabled !== false;
      if (isEnabled) {
        startAdProtection();
      }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.enabled !== undefined) {
        isEnabled = changes.enabled.newValue;
        if (isEnabled) {
          startAdProtection();
        } else {
          stopAdProtection();
        }
      }
    });
  } else {
    startAdProtection();
  }

  // Create or get status toast element
  function getOrCreateToast() {
    let el = document.getElementById('spotify-shield-indicator');
    if (!el) {
      el = document.createElement('div');
      el.id = 'spotify-shield-indicator';
      el.innerHTML = `
        <span class="shield-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L4 5V11.09C4 16.14 7.41 20.85 12 22C16.59 20.85 20 16.14 20 11.09V5L12 2ZM10 15.5L6.5 12L7.91 10.59L10 12.67L16.09 6.59L17.5 8L10 15.5Z"/>
          </svg>
        </span>
        <span class="shield-text">Spotify Shield:</span>
        <span class="shield-status">Ad Skipped</span>
      `;
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(message = 'Ad Skipped & Silenced') {
    const toast = getOrCreateToast();
    const statusEl = toast.querySelector('.shield-status');
    if (statusEl) statusEl.textContent = message;
    toast.classList.add('visible');

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.classList.remove('visible');
    }, 2400);
  }

  // Check if Spotify is playing an advertisement
  function checkForAd() {
    if (!isEnabled) return false;

    // 1. Explicit advertiser info or ad badge
    const advertiserEl = document.querySelector(
      '[data-testid="track-info-advertiser"], [data-testid="context-item-info-advertiser"], section[aria-label="Advertiser"]'
    );
    if (advertiserEl) return true;

    // 2. Track Title check
    const trackTitleEl = document.querySelector(
      '[data-testid="context-item-info-title"], [data-testid="track-info-name"], .now-playing [data-testid="nowplaying-track-link"]'
    );
    if (trackTitleEl) {
      const titleText = (trackTitleEl.textContent || '').trim().toLowerCase();
      if (titleText === 'advertisement' || titleText === 'spotify' || titleText.startsWith('advertisement:')) {
        return true;
      }
    }

    // 3. Link check: Ads often do not link to /track/ or /album/ or link to ad redirect
    const nowPlayingWidget = document.querySelector('[data-testid="now-playing-widget"]');
    if (nowPlayingWidget) {
      const ariaLabel = (nowPlayingWidget.getAttribute('aria-label') || '').toLowerCase();
      if (ariaLabel.includes('advertisement') || ariaLabel.includes('advert')) {
        return true;
      }

      // Check if progress bar has disabled state or special ad attributes
      const progressBar = nowPlayingWidget.querySelector('[data-testid="playback-progressbar"]');
      if (progressBar) {
        const isProgressDisabled =
          progressBar.getAttribute('aria-disabled') === 'true' ||
          progressBar.hasAttribute('disabled') ||
          progressBar.classList.contains('disabled');
        
        // If track link is missing and progress bar is disabled, it's an ad
        const trackLink = nowPlayingWidget.querySelector('a[href*="/track/"], a[href*="/album/"]');
        if (!trackLink && isProgressDisabled) {
          return true;
        }
      }
    }

    // 4. Video ad overlay check
    const videoAd = document.querySelector('.video-ad-overlay, [data-testid="video-player-ad-overlay"]');
    if (videoAd) return true;

    return false;
  }

  // Fast forward and skip the active ad
  function suppressAd() {
    const now = Date.now();
    if (now - adSkipDebounce < 300) return;
    adSkipDebounce = now;

    // Dispatch event to page hook in MAIN world
    window.dispatchEvent(
      new CustomEvent('spotify-shield-action', {
        detail: { action: 'FAST_FORWARD_MUTE' }
      })
    );

    // Apply directly on media elements in content script
    const mediaElements = document.querySelectorAll('audio, video');
    mediaElements.forEach((media) => {
      try {
        media.muted = true;
        media.playbackRate = 16.0;
        if (Number.isFinite(media.duration) && media.duration > 0) {
          media.currentTime = media.duration;
        }
      } catch (err) {
        // media operation catch
      }
    });

    // Try to trigger skip forward button
    const skipBtn = document.querySelector(
      '[data-testid="control-button-skip-forward"], button[aria-label="Next"], button[aria-label="Skip forward"]'
    );
    if (skipBtn && !skipBtn.disabled && skipBtn.getAttribute('aria-disabled') !== 'true') {
      try {
        skipBtn.click();
      } catch (e) {}
    }

    showToast('Ad Skipped & Silenced');

    // Notify background script to increment stats
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({ type: 'AD_BLOCKED' }).catch(() => {});
    }
  }

  // Restore player when track returns to normal
  function restorePlayer() {
    window.dispatchEvent(
      new CustomEvent('spotify-shield-action', {
        detail: { action: 'UNMUTE_RESTORE' }
      })
    );

    const mediaElements = document.querySelectorAll('audio, video');
    mediaElements.forEach((media) => {
      try {
        media.playbackRate = 1.0;
        media.muted = false;
      } catch (err) {}
    });
  }

  // Automatically dismiss upgrade / promotional dialogs
  function dismissPromotions() {
    if (!isEnabled) return;

    // Check dialogs/modals
    const modals = document.querySelectorAll(
      '[role="dialog"], div[data-testid="modal-container"], div[aria-label*="Premium"]'
    );
    modals.forEach((modal) => {
      const text = (modal.textContent || '').toLowerCase();
      if (
        text.includes('enjoy ad-free music') ||
        text.includes('upgrade to premium') ||
        text.includes('pick up where you left off') ||
        text.includes('try premium free')
      ) {
        const closeBtn = modal.querySelector(
          '[data-testid="close-button"], button[aria-label="Close"], button[aria-label="Dismiss"], button[data-testid="dismiss-button"]'
        );
        if (closeBtn) {
          closeBtn.click();
        }
      }
    });
  }

  let observer = null;
  let pollInterval = null;

  function runCycle() {
    if (!isEnabled) return;

    const adDetected = checkForAd();

    if (adDetected) {
      isCurrentlyAd = true;
      suppressAd();
    } else if (isCurrentlyAd) {
      isCurrentlyAd = false;
      restorePlayer();
    }

    dismissPromotions();
  }

  function startAdProtection() {
    if (pollInterval) clearInterval(pollInterval);
    if (observer) observer.disconnect();

    // Fast polling cycle to catch ads with zero delay
    pollInterval = setInterval(runCycle, 200);

    // Mutation observer for DOM changes
    observer = new MutationObserver(() => {
      runCycle();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-label', 'disabled', 'aria-disabled', 'src']
    });

    runCycle();
  }

  function stopAdProtection() {
    if (pollInterval) clearInterval(pollInterval);
    if (observer) observer.disconnect();
    if (isCurrentlyAd) {
      isCurrentlyAd = false;
      restorePlayer();
    }
  }

  // Handle messages from popup or background
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg.type === 'SET_ENABLED') {
        isEnabled = msg.enabled;
        if (isEnabled) {
          startAdProtection();
        } else {
          stopAdProtection();
        }
        sendResponse({ success: true });
      }
      return true;
    });
  }
})();
