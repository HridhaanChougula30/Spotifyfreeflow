// Spotify Ad Shield - Background Service Worker (Manifest V3)

const RULESET_ID = 'ruleset_1';

// Set extension badge based on enabled state
function updateBadge(enabled) {
  if (enabled) {
    chrome.action.setBadgeText({ text: 'ON' });
    chrome.action.setBadgeBackgroundColor({ color: '#1DB954' }); // Spotify Green
  } else {
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#535353' }); // Muted Gray
  }
}

// Enable or disable declarativeNetRequest ruleset
async function setRulesetEnabled(enabled) {
  try {
    if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.updateEnabledRulesets) {
      if (enabled) {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: [RULESET_ID]
        });
      } else {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          disableRulesetIds: [RULESET_ID]
        });
      }
    }
  } catch (err) {
    console.warn('[Spotify Shield] Error updating rulesets:', err);
  }
}

// Initialize storage & badge on install
chrome.runtime.onInstalled.addListener(async (details) => {
  const current = await chrome.storage.local.get(['enabled', 'adsBlocked', 'timeSavedSeconds']);
  const enabled = current.enabled !== false;
  const adsBlocked = current.adsBlocked || 0;
  const timeSavedSeconds = current.timeSavedSeconds || 0;

  await chrome.storage.local.set({
    enabled,
    adsBlocked,
    timeSavedSeconds
  });

  updateBadge(enabled);
  await setRulesetEnabled(enabled);
});

// Restore badge on service worker startup
chrome.runtime.onStartup.addListener(async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  updateBadge(enabled);
  await setRulesetEnabled(enabled);
});

// Message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'AD_BLOCKED') {
    chrome.storage.local.get({ adsBlocked: 0, timeSavedSeconds: 0 }, (data) => {
      const newBlocked = data.adsBlocked + 1;
      const newTimeSaved = data.timeSavedSeconds + 30; // avg 30s per audio/video ad
      chrome.storage.local.set({
        adsBlocked: newBlocked,
        timeSavedSeconds: newTimeSaved
      });
    });
    sendResponse({ status: 'ok' });
    return true;
  }

  if (message.type === 'SET_STATE') {
    const newState = !!message.enabled;
    chrome.storage.local.set({ enabled: newState }, async () => {
      updateBadge(newState);
      await setRulesetEnabled(newState);

      // Broadcast to all active Spotify tabs
      chrome.tabs.query({ url: '*://*.spotify.com/*' }, (tabs) => {
        tabs.forEach((tab) => {
          chrome.tabs.sendMessage(tab.id, { type: 'SET_ENABLED', enabled: newState }).catch(() => {});
        });
      });

      sendResponse({ success: true, enabled: newState });
    });
    return true;
  }

  return true;
});
