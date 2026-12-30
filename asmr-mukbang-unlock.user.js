// ==UserScript==
// @name         ASMR Girl Livestream Mukbang - Unlock Ads & Unlimited Money (iOS/PC)
// @namespace    https://asmr-girl-livestream.web.zaka.live/
// @version      2.0.0
// @description  Sua loi mo khoa quang cao thuong (1.1s khong quang cao), full tien 999M giu nguyen Day, va tuy chon doi Day. Tuong thich iPhone Safari Userscripts & PC Tampermonkey.
// @match        https://asmr-girl-livestream.web.zaka.live/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const TARGET_MONEY = 999999999; // 999 trieu (an toan trong gioi han int32 Unity)
  const REWARD_DELAY_MS = 1100;   // PluginYG yeu cau > 0.5s - 1s de chap nhan phan thuong

  // =========================================================================
  // 1. TU DONG SUA QUANG CAO THUONG (MO KHOA TAT CA LUA CHON CO ICON VIDEO)
  // =========================================================================
  function patchAds() {
    if (!window.YaGames || typeof window.YaGames.init !== 'function') return;
    window.YaGames.init().then((sdk) => {
      if (!sdk || !sdk.adv || sdk.adv.__mukbangPatched) return;
      sdk.adv.__mukbangPatched = true;

      sdk.adv.showRewardedVideo = function (o) {
        const c = (o && o.callbacks) || {};
        setTimeout(() => {
          try { c.onOpen && c.onOpen(); } catch (e) {}
          setTimeout(() => {
            try { c.onRewarded && c.onRewarded(); } catch (e) {}
            setTimeout(() => {
              try { c.onClose && c.onClose(); } catch (e) {}
            }, 100);
          }, REWARD_DELAY_MS);
        }, 0);
        return Promise.resolve();
      };

      sdk.adv.showFullscreenAdv = function (o) {
        const c = (o && o.callbacks) || {};
        setTimeout(() => {
          try { c.onClose && c.onClose(true); } catch (e) {}
        }, 0);
        return Promise.resolve();
      };

      console.log('[Mukbang Mod] Da patch quang cao thuong (' + REWARD_DELAY_MS + 'ms)!');
    }).catch(() => {});
  }

  // Chay ngay va kiem tra dinh ky phong truong hop SDK khoi tao tre
  patchAds();
  const patchTimer = setInterval(() => {
    patchAds();
  }, 800);
  setTimeout(() => clearInterval(patchTimer), 20000);

  // =========================================================================
  // 2. DOC / GHI FILE NHI PHAN UnityPrf TRONG IndexedDB (/idbfs)
  // =========================================================================
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function parseUnityPrf(u8) {
    const header = u8.slice(0, 16);
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const entries = new Map();
    let pos = 16;

    while (pos < u8.length) {
      const keyLen = u8[pos++];
      const key = dec.decode(u8.subarray(pos, pos + keyLen));
      pos += keyLen;
      const type = u8[pos++];

      if (type < 0x80) {
        const val = dec.decode(u8.subarray(pos, pos + type));
        pos += type;
        entries.set(key, { type: 'string', value: val });
      } else if (type === 0x80) {
        const len = view.getUint32(pos, true);
        pos += 4;
        const val = dec.decode(u8.subarray(pos, pos + len));
        pos += len;
        entries.set(key, { type: 'string', value: val });
      } else if (type === 0xFD) {
        const val = view.getFloat32(pos, true);
        pos += 4;
        entries.set(key, { type: 'float', value: val });
      } else if (type === 0xFE) {
        const val = view.getInt32(pos, true);
        pos += 4;
        entries.set(key, { type: 'int', value: val });
      } else {
        throw new Error('Dinh dang UnityPrf khong ho tro: 0x' + type.toString(16));
      }
    }
    return { header, entries };
  }

  function serializeUnityPrf(header, entries) {
    const chunks = [header];
    for (const [key, item] of entries.entries()) {
      const keyBytes = enc.encode(key);
      chunks.push(new Uint8Array([keyBytes.length]), keyBytes);

      if (item.type === 'int') {
        const b = new Uint8Array(5);
        b[0] = 0xFE;
        new DataView(b.buffer).setInt32(1, item.value | 0, true);
        chunks.push(b);
      } else if (item.type === 'float') {
        const b = new Uint8Array(5);
        b[0] = 0xFD;
        new DataView(b.buffer).setFloat32(1, item.value, true);
        chunks.push(b);
      } else {
        const valBytes = enc.encode(String(item.value));
        if (valBytes.length < 0x80) {
          chunks.push(new Uint8Array([valBytes.length]), valBytes);
        } else {
          const b = new Uint8Array(5);
          b[0] = 0x80;
          new DataView(b.buffer).setUint32(1, valBytes.length, true);
          chunks.push(b, valBytes);
        }
      }
    }

    const totalLen = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  function openIdbfs() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('/idbfs');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // Chan Unity ghi de PlayerPrefs cu trong luc dang reload trang
  function lockIdbfsWrites() {
    try {
      const origPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (val, key) {
        if (typeof key === 'string' && key.endsWith('/PlayerPrefs')) {
          return { onsuccess: null, onerror: null };
        }
        return origPut.apply(this, arguments);
      };
    } catch (e) {}
  }

  async function modifyPlayerPrefs(mutator) {
    const db = await openIdbfs();
    const tx = db.transaction('FILE_DATA', 'readwrite');
    const store = tx.objectStore('FILE_DATA');

    const keys = await new Promise((res, rej) => {
      const r = store.getAllKeys();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });

    const prefKey = keys.find((k) => typeof k === 'string' && k.endsWith('/PlayerPrefs'));
    if (!prefKey) {
      db.close();
      throw new Error('Chua co file save PlayerPrefs. Hay vao game choi 5 giay roi bam lai!');
    }

    const record = await new Promise((res, rej) => {
      const r = store.get(prefKey);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });

    const parsed = parseUnityPrf(new Uint8Array(record.contents));
    mutator(parsed.entries);
    record.contents = serializeUnityPrf(parsed.header, parsed.entries);
    record.timestamp = new Date();

    await new Promise((res, rej) => {
      const r = store.put(record, prefKey);
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });

    await new Promise((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
    lockIdbfsWrites();
    return parsed.entries;
  }

  // =========================================================================
  // 3. CAC CHUC NANG CHINH (FULL TIEN GIU NGUYEN DAY / CHON DAY)
  // =========================================================================
  async function applyUnlimitedMoney() {
    try {
      await modifyPlayerPrefs((map) => {
        map.set('PLAYER_MONEYMUKBANG2', { type: 'int', value: TARGET_MONEY });
        map.set('FREE_LUCKYWHEELMUKBANG2', { type: 'int', value: 1 });
        map.set('CAN_SHOW_INTERMUKBANG2', { type: 'int', value: 0 });
        map.set('CAN_SHOW_RESUMEMUKBANG2', { type: 'int', value: 0 });
        for (const [k] of map.entries()) {
          if (k.startsWith('ADS_')) map.set(k, { type: 'int', value: 1 });
        }
      });
      alert('Da nap 999,999,999 tien (giu nguyen Day hien tai)! Trang se tai lai.');
      location.reload();
    } catch (err) {
      alert('Loi: ' + err.message);
    }
  }

  async function applySetDay(day) {
    const d = parseInt(day, 10);
    if (isNaN(d) || d < 1 || d > 999) {
      alert('So Day khong hop le (nhap tu 1 den 999).');
      return;
    }
    try {
      await modifyPlayerPrefs((map) => {
        map.set('KEY_LEVEL_OF_PLAYERMUKBANG2', { type: 'int', value: d });
        map.set('KEY_NUMBER_GAMEPLAYMUKBANG2', { type: 'int', value: Math.max(0, d - 1) });
        map.set('KEY_NUMBER_CURRENT_PLAY_ALL_MODE_TIMESMUKBANG2', { type: 'int', value: Math.max(0, d - 1) });
        map.set('KEY_NUMBER_CURRENT_PLAY_MAIN_GAMEPLAY_TIMESMUKBANG2', { type: 'int', value: Math.max(0, d - 1) });
        map.set('PLAYER_MONEYMUKBANG2', { type: 'int', value: TARGET_MONEY });
        map.set('CAN_SHOW_INTERMUKBANG2', { type: 'int', value: 0 });
        map.set('CAN_SHOW_RESUMEMUKBANG2', { type: 'int', value: 0 });
      });
      alert('Da dat ve Day ' + d + ' (van giu 999,999,999 tien)! Trang se tai lai.');
      location.reload();
    } catch (err) {
      alert('Loi: ' + err.message);
    }
  }

  // Expose ra window de goi nhanh qua Console neu can
  window.mukbangFullMoney = applyUnlimitedMoney;
  window.mukbangSetDay = applySetDay;

  // =========================================================================
  // 4. MENU NOI GON NHE CHO IPHONE & PC (KHONG CHE GIAO DIEN GAME)
  // =========================================================================
  function createMobileUI() {
    if (document.getElementById('mukbang-mod-root')) return;

    const root = document.createElement('div');
    root.id = 'mukbang-mod-root';
    Object.assign(root.style, {
      position: 'fixed',
      bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
      left: '12px',
      zIndex: '2147483647',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      touchAction: 'manipulation',
      WebkitTapHighlightColor: 'transparent'
    });

    const toggleBtn = document.createElement('button');
    toggleBtn.textContent = '🔓 Mod';
    Object.assign(toggleBtn.style, {
      padding: '8px 12px',
      background: 'rgba(255, 64, 129, 0.92)',
      color: '#fff',
      border: '2px solid rgba(255,255,255,0.85)',
      borderRadius: '20px',
      fontWeight: '700',
      fontSize: '13px',
      cursor: 'pointer',
      boxShadow: '0 3px 10px rgba(0,0,0,0.35)'
    });

    const panel = document.createElement('div');
    Object.assign(panel.style, {
      display: 'none',
      flexDirection: 'column',
      gap: '8px',
      marginBottom: '8px',
      padding: '10px',
      background: 'rgba(25, 25, 35, 0.94)',
      borderRadius: '14px',
      boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
      minWidth: '175px'
    });

    function makeBtn(label, bg, onClick) {
      const b = document.createElement('button');
      b.textContent = label;
      Object.assign(b.style, {
        padding: '10px 12px',
        background: bg,
        color: '#fff',
        border: 'none',
        borderRadius: '10px',
        fontWeight: '700',
        fontSize: '13px',
        cursor: 'pointer',
        textAlign: 'left'
      });
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      return b;
    }

    const statusBadge = document.createElement('div');
    statusBadge.textContent = '✅ Ads 1.1s: Đang bật';
    Object.assign(statusBadge.style, {
      color: '#7dffb3',
      fontSize: '12px',
      fontWeight: '600',
      padding: '2px 4px'
    });

    const btnMoney = makeBtn('💰 Full Tiền (999M)', '#e91e63', applyUnlimitedMoney);
    const btnDay = makeBtn('📅 Chọn Day (về Day 1)', '#3f51b5', () => {
      const input = prompt('Nhập số Day bạn muốn chơi (mặc định 1):', '1');
      if (input !== null) applySetDay(input);
    });
    const btnClose = makeBtn('✖ Thu gọn', '#555', () => {
      panel.style.display = 'none';
    });

    panel.append(statusBadge, btnMoney, btnDay, btnClose);

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
    });

    root.append(panel, toggleBtn);
    document.body.appendChild(root);
  }

  if (document.body) {
    createMobileUI();
  } else {
    window.addEventListener('DOMContentLoaded', createMobileUI);
  }
})();
