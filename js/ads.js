// Ad abstraction layer. Game code only ever calls PC.ads.* slots; the active
// adapter decides what an "ad" is. Out of the box:
//   - stub adapter: simulated 3s ad overlay (dev / offline / no SDK)
//   - CrazyGames adapter: real SDK, auto-activated when hosted on a portal
//     domain or when the page is opened with ?cgsdk=1
// Adding Poki / AdMob later = one more adapter, zero game-code changes.
window.PC = window.PC || {};

PC.ads = (function () {
  let adapter = null;
  let busy = false;

  // ---- simulated ad overlay ----
  function stubShow(label, secs, done) {
    const el = document.createElement('div');
    el.id = 'ad-overlay';
    el.innerHTML =
      '<div class="ad-box"><div class="ad-tag">AD</div>' +
      `<div class="ad-label">${label}</div><div class="ad-count"></div>` +
      '<small>Simulated ad — the portal SDK replaces this in production</small></div>';
    document.body.appendChild(el);
    const count = el.querySelector('.ad-count');
    let left = secs;
    count.textContent = left;
    const iv = setInterval(() => {
      left--;
      if (left <= 0) { clearInterval(iv); el.remove(); done(); }
      else count.textContent = left;
    }, 1000);
  }

  const stubAdapter = {
    name: 'stub',
    rewarded(slot, cb) { stubShow('Reward incoming…', 3, () => cb(true)); },
    interstitial(cb) { stubShow('Back in a moment', 2, cb); },
    gameplayStart() {}, gameplayStop() {}, happy() {},
  };

  function cgAdapter(sdk) {
    return {
      name: 'crazygames',
      rewarded(slot, cb) {
        sdk.ad.requestAd('rewarded', {
          adStarted: () => {},
          adFinished: () => cb(true),
          adError: () => cb(false),
        });
      },
      interstitial(cb) {
        sdk.ad.requestAd('midgame', { adStarted: () => {}, adFinished: () => cb(), adError: () => cb() });
      },
      gameplayStart() { try { sdk.game.gameplayStart(); } catch (e) {} },
      gameplayStop() { try { sdk.game.gameplayStop(); } catch (e) {} },
      happy() { try { sdk.game.happytime(); } catch (e) {} },
    };
  }

  async function init() {
    adapter = stubAdapter;
    const onPortal = /crazygames|1001juegos/.test(location.hostname) || /[?&]cgsdk=1/.test(location.search);
    if (!onPortal) return;
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
        setTimeout(reject, 5000);
      });
      await window.CrazyGames.SDK.init();
      adapter = cgAdapter(window.CrazyGames.SDK);
    } catch (e) {
      adapter = stubAdapter;
    }
  }

  return {
    init,
    provider: () => (adapter ? adapter.name : 'none'),
    // slots: 'double' | 'reroll' | 'rescue' | 'stake'
    showRewarded(slot, cb) {
      if (busy || !adapter) return;
      busy = true;
      adapter.rewarded(slot, (ok) => { busy = false; cb(ok); });
    },
    showInterstitial(cb) {
      if (busy || !adapter) { cb(); return; }
      busy = true;
      adapter.interstitial(() => { busy = false; cb(); });
    },
    gameplayStart() { if (adapter) adapter.gameplayStart(); },
    gameplayStop() { if (adapter) adapter.gameplayStop(); },
    happy() { if (adapter) adapter.happy(); },
  };
})();
