// Spotify Ad Shield - Page Context (MAIN World) Hook
(function () {
  'use strict';

  if (window.__spotifyShieldInjected) return;
  window.__spotifyShieldInjected = true;

  const mediaElements = new Set();
  let isAdActive = false;
  let savedVolume = 1;
  let savedMuted = false;

  // Track all media elements created or attached
  function registerMediaElement(media) {
    if (!media || mediaElements.has(media)) return;
    mediaElements.add(media);

    media.addEventListener('play', () => {
      if (isAdActive) {
        applyAdSuppression(media);
      }
    });

    media.addEventListener('timeupdate', () => {
      if (isAdActive) {
        applyAdSuppression(media);
      }
    });

    // Clean up when element is destroyed
    media.addEventListener('emptied', () => {
      // media reset
    });
  }

  // Hook document.createElement
  const origCreateElement = Document.prototype.createElement;
  Document.prototype.createElement = function (tagName, ...args) {
    const el = origCreateElement.call(this, tagName, ...args);
    if (el && (tagName.toLowerCase() === 'audio' || tagName.toLowerCase() === 'video')) {
      registerMediaElement(el);
    }
    return el;
  };

  // Hook Audio constructor
  const origAudio = window.Audio;
  if (origAudio) {
    window.Audio = function (...args) {
      const audio = new origAudio(...args);
      registerMediaElement(audio);
      return audio;
    };
    window.Audio.prototype = origAudio.prototype;
  }

  // Find any existing media elements on page
  document.querySelectorAll('audio, video').forEach(registerMediaElement);

  function applyAdSuppression(media) {
    try {
      if (!media) return;
      if (!savedMuted && !media.muted) {
        savedVolume = media.volume;
      }
      media.muted = true;
      media.playbackRate = 16.0;
      if (Number.isFinite(media.duration) && media.duration > 0) {
        media.currentTime = media.duration;
      }
    } catch (e) {
      // Media error catch
    }
  }

  function restoreMedia(media) {
    try {
      if (!media) return;
      media.playbackRate = 1.0;
      media.muted = savedMuted;
      if (!savedMuted && savedVolume > 0) {
        media.volume = savedVolume;
      }
    } catch (e) {
      // Restore error catch
    }
  }

  // Listen for actions from isolated world content script
  window.addEventListener('spotify-shield-action', (event) => {
    const detail = event.detail || {};
    // Ensure all media elements in DOM are captured
    document.querySelectorAll('audio, video').forEach(registerMediaElement);

    if (detail.action === 'FAST_FORWARD_MUTE') {
      isAdActive = true;
      mediaElements.forEach((media) => {
        applyAdSuppression(media);
      });
    } else if (detail.action === 'UNMUTE_RESTORE') {
      isAdActive = false;
      mediaElements.forEach((media) => {
        restoreMedia(media);
      });
    }
  });

  // Intercept spclient ads fetch / XHR if possible
  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function (...args) {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      if (
        url.includes('/ad-logic/') ||
        url.includes('/v1/ads/') ||
        url.includes('/audio-ak-spotify-com.akamaized.net/ad/')
      ) {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return origFetch.apply(this, args);
    };
  }
})();
