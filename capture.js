/**
 * capture.js — Content script (v2)
 *
 * Dans la nouvelle architecture, ce fichier est injecté par le background
 * mais ne fait plus lui-même les captures ni le messaging avec captureVisibleTab.
 * Le background orchestre tout via chrome.scripting.executeScript.
 *
 * Ce fichier sert uniquement de guard d'initialisation.
 */
(function () {
  if (window.__fullpageScreenshotReady) return;
  window.__fullpageScreenshotReady = true;
  console.log('[FullPage Screenshot] Content script prêt.');
})();
