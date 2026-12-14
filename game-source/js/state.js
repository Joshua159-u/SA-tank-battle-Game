import { VEH, NATIONS, CATS, PRESET_CATS, STARTERS, SLOT_PRICES, MAX_SLOTS, isAir } from './data.js';
import { queueCloudProfileSave } from './cloud.js';

let KEY = 'tankBattleProfile_v3';

export function setProfileStorageKey(userId) {
  KEY = 'tankBattleProfile_v3_cloud_' + encodeURIComponent(String(userId || ''));
}
const defaultNation = (id) => {
  const st = STARTERS[id];
  const owned = [...st.army, ...st.air];
  const blank = (n) => Array(n).fill(null);
  const presets = CATS.filter((c) => PRESET_CATS.includes(c.id)).map((c) => {
    const s = blank(3); (st[c.id] || []).forEach((v, i) => (s[i] = v));
    return { name: c.name, cat: c.id, slots: s, base: 1 };
  });
  return {
    owned, rp: {}, target: null,
    targets: Object.fromEntries(CATS.map((c) => [c.id, null])),
    free: 0, freeByCat: Object.fromEntries(CATS.map((c) => [c.id, 0])),
    slots: 3, presets, cur: 0, camo: {}, camoOwned: []
  };
};

export const S = {
  name: 'Commander', sl: 60000, ge: 0, xp: 0, nat: 'ZA', nations: {},
  load(cloudProfile = null) {
    try {
      const d = cloudProfile && typeof cloudProfile === 'object'
        ? cloudProfile
        : JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && typeof d === 'object') Object.assign(this, d);
    } catch (_) {}
    for (const n of NATIONS) if (!this.nations[n.id]) this.nations[n.id] = defaultNation(n.id);
    // One-time migration: research invested in vehicles removed from the current
    // vehicle database is returned as unspent RP, rather than being lost.
    this.removedVehicleRPRefunded = 0;
    this.removedVehicleRPRefundedByNation = {};
    // keep data consistent with the current vehicle list
    for (const n of NATIONS) {
      // Vehicles that moved to another nation's tree (or were removed) leave this nation; starters are always owned.
      const N = this.nations[n.id], mine = (v) => VEH[v] && VEH[v].nat === n.id;
      N.rp = N.rp && typeof N.rp === 'object' && !Array.isArray(N.rp) ? N.rp : {};

      if (n.id === 'ZA') {
        const oldName = 'MTTD', newName = 'Rooikat MTTD';
        if (N.rp[oldName] != null) {
          N.rp[newName] = Math.max(Number(N.rp[newName]) || 0, Number(N.rp[oldName]) || 0);
          delete N.rp[oldName];
        }
        if (Array.isArray(N.owned) && N.owned.includes(oldName)) {
          if (!N.owned.includes(newName)) N.owned.push(newName);
          N.owned = N.owned.filter((vehicleName) => vehicleName !== oldName);
        }
        if (N.target === oldName) N.target = newName;
        if (N.targets && typeof N.targets === 'object' && !Array.isArray(N.targets)) {
          for (const category of Object.keys(N.targets)) {
            if (N.targets[category] === oldName) N.targets[category] = newName;
          }
        }
        if (Array.isArray(N.presets)) {
          for (const preset of N.presets) {
            if (Array.isArray(preset.slots)) {
              preset.slots = preset.slots.map((vehicleName) =>
                vehicleName === oldName ? newName : vehicleName
              );
            }
          }
        }
        if (N.camo && typeof N.camo === 'object' && !Array.isArray(N.camo) && N.camo[oldName] != null) {
          N.camo[newName] = N.camo[oldName];
          delete N.camo[oldName];
        }
        if (Array.isArray(N.camoOwned)) {
          N.camoOwned = N.camoOwned.map((key) =>
            typeof key === 'string' && key.startsWith(oldName + ':')
              ? newName + key.slice(oldName.length)
              : key
          );
        }
      }

      // Migrate the former Skokiaan display-only research progress into the
      // normal playable vehicle tree before retiring the separate archive track.
      const legacySkokiaanRP = Math.max(0, Number(N.archiveRP && N.archiveRP.skokiaan) || 0);
      const legacySkokiaanUnlocked = Array.isArray(N.archiveUnlocked) && N.archiveUnlocked.includes('skokiaan');
      if (VEH['Skokiaan']) {
        if (legacySkokiaanRP > 0) {
          N.rp['Skokiaan'] = Math.max(
            Number(N.rp['Skokiaan']) || 0,
            Math.min(VEH['Skokiaan'].rp, legacySkokiaanRP)
          );
        }
        if (legacySkokiaanUnlocked) {
          N.owned = Array.isArray(N.owned) ? N.owned : [];
          if (!N.owned.includes('Skokiaan')) N.owned.push('Skokiaan');
        }
      }
      // Retire legacy museum-only profile fields after migrating Skokiaan.
      delete N.archiveRP;
      delete N.archiveUnlocked;
      delete N.archiveTarget;
      N.free = Math.max(0, Number(N.free) || 0);
      for (const vehicleName of Object.keys(N.rp)) {
        if (mine(vehicleName)) continue;
        const savedRP = Number(N.rp[vehicleName]);
        const refund = Number.isFinite(savedRP)
          ? Math.min(1000000000, Math.max(0, Math.floor(savedRP)))
          : 0;
        if (refund > 0) {
          N.free += refund;
          this.removedVehicleRPRefunded += refund;
          this.removedVehicleRPRefundedByNation[n.id] =
            (this.removedVehicleRPRefundedByNation[n.id] || 0) + refund;
        }
        // Removing the stale key guarantees this saved RP is only refunded once.
        delete N.rp[vehicleName];
      }
      N.owned = (Array.isArray(N.owned) ? N.owned : []).filter(mine);
      for (const v of [...(STARTERS[n.id].army || []), ...(STARTERS[n.id].air || [])]) if (!N.owned.includes(v)) N.owned.push(v);
      if (N.target && !mine(N.target)) N.target = null;
      // Helicopters have no preset of their own: drop old Helicopter presets (any helicopters in them stay owned).
      const curP = N.presets[N.cur];
      N.presets = N.presets.filter((p) => PRESET_CATS.includes(p.cat));
      N.cur = Math.max(0, N.presets.indexOf(curP));
      if (!N.presets.length) N.presets = defaultNation(n.id).presets;
      for (const p of N.presets) { p.slots = p.slots.filter((_, i) => i < MAX_SLOTS).map((v) => (v && mine(v) ? v : null)); while (p.slots.length < N.slots) p.slots.push(null); }
      if (N.cur >= N.presets.length) N.cur = 0;
      N.targets = N.targets && typeof N.targets === 'object' ? N.targets : {};
      N.freeByCat = N.freeByCat && typeof N.freeByCat === 'object' ? N.freeByCat : {};
      for (const category of CATS) {
        const id = category.id;
        if (N.targets[id] && !mine(N.targets[id])) N.targets[id] = null;
        if (!Number.isFinite(Number(N.freeByCat[id]))) N.freeByCat[id] = 0;
      }
      if (N.target && mine(N.target) && !N.targets[VEH[N.target].cat]) {
        N.targets[VEH[N.target].cat] = N.target;
      }
    }
  },
  save() {
    const profile = { name: this.name, named: this.named, sl: this.sl, ge: this.ge, xp: this.xp, nat: this.nat, nations: this.nations, lastBattleRecoveryId: this.lastBattleRecoveryId || null };
    try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (_) {}
    queueCloudProfileSave(this.name, profile);
  },
  reset() { try { localStorage.removeItem(KEY); } catch (_) {} this.name = this.name || 'Commander'; this.sl = 60000; this.xp = 0; this.nat = 'ZA'; this.nations = {}; this.load(); this.save(); },
  get N() { return this.nations[this.nat]; },
  get preset() { return this.N.presets[this.N.cur] || this.N.presets[0]; },
  level() { return 1 + Math.floor(Math.sqrt(this.xp / 400)); },

  owns(n) { return this.nations[VEH[n].nat].owned.includes(n); },
  // Preserve completed research when the tree is reorganized. Prerequisites
  // gate new research and purchases, but must never invalidate vehicles that
  // were already researched or owned before a branch was changed.
  researched(n) {
    const V = VEH[n];
    if (!V) return false;
    const N = this.nations[V.nat];
    if (!N) return false;
    return N.owned.includes(n) || (Number(N.rp[n]) || 0) >= V.rp;
  },
  requirement(n) {
    const V = VEH[n];
    if (!V) return { ok: false, text: 'Unknown vehicle' };
    if (V.parent) return { ok: this.researched(V.parent), text: V.parent };
    return { ok: true, text: '' };
  },
  status(n) {
    if (this.owns(n)) return 'owned';
    // Previously completed RP remains valid even if a later tree edit changes its parent.
    if (this.researched(n)) return 'buy';
    if (!this.requirement(n).ok) return 'locked';
    const V = VEH[n], N = this.nations[V.nat];
    return (N.targets && N.targets[V.cat] === n) || (N.target === n && VEH[N.target]?.cat === V.cat)
      ? 'researching' : 'available';
  },
  setTarget(n) {
    const V = VEH[n];
    if (!V || !this.requirement(n).ok) return false;
    const N = this.nations[V.nat], category = V.cat;
    N.targets = N.targets || {};
    N.freeByCat = N.freeByCat || {};
    N.targets[category] = n;
    N.target = n;
    const free = Math.max(0, Number(N.freeByCat[category]) || 0) + Math.max(0, Number(N.free) || 0);
    N.freeByCat[category] = 0;
    N.free = 0;
    if (free) this.addRP(V.nat, free, category);
    this.save();
    return true;
  },
  buy(n) {
    const V = VEH[n], N = this.nations[V.nat];
    if (this.sl < V.sl || !this.researched(n)) return false;
    this.sl -= V.sl;
    N.owned.push(n);
    if (N.targets && N.targets[V.cat] === n) N.targets[V.cat] = null;
    if (N.target === n) N.target = null;
    this.save();
    return true;
  },
  addRP(nat, rp, category = 'army') {
    const N = this.nations[nat];
    if (!N) return 0;
    const cat = CATS.some((item) => item.id === category) ? category : 'army';
    N.targets = N.targets || {};
    N.freeByCat = N.freeByCat || {};
    const requested = Math.max(0, Number(rp) || 0);
    let left = requested;
    const target = N.targets[cat] || (N.target && VEH[N.target]?.cat === cat ? N.target : null);
    if (target && VEH[target] && this.requirement(target).ok && !this.researched(target)) {
      const need = Math.max(0, VEH[target].rp - (N.rp[target] || 0));
      const applied = Math.min(need, left);
      N.rp[target] = (N.rp[target] || 0) + applied;
      left -= applied;
    }
    if (left > 0) N.freeByCat[cat] = (Number(N.freeByCat[cat]) || 0) + left;
    return requested;
  },
  slotPrice() { return SLOT_PRICES[this.N.slots] ?? null; },
  buySlot() {
    const p = this.slotPrice(); if (p == null || this.sl < p) return false;
    this.sl -= p; this.N.slots++; this.N.presets.forEach((pr) => pr.slots.push(null)); this.save(); return true;
  },
  fits(preset, n) {
    const V = VEH[n];
    if (preset.cat === 'army') return V.cat === 'army' || V.cat === 'air' || V.cat === 'heli';
    if (preset.cat === 'air') return V.cat === 'air' || V.cat === 'heli';
    return V.cat === preset.cat;
  },
  presetBR(p) { const l = p.slots.filter(Boolean); return l.length ? Math.max(...l.map((v) => VEH[v].br)) : 0; },
  newPreset(name, cat) { this.N.presets.push({ name, cat, slots: Array(this.N.slots).fill(null) }); this.N.cur = this.N.presets.length - 1; this.save(); },
  setSlot(i, n) {
    const p = this.preset; const j = p.slots.indexOf(n);
    if (j >= 0) p.slots[j] = p.slots[i];
    p.slots[i] = n; this.save();
  },
};
export const brStr = (b) => b.toFixed(1);
export const modeName = (p) => {
  const hasGround = p.slots.some((v) => v && !isAir(v));
  if (p.cat === 'blue' || p.cat === 'coast') return 'Naval Battles';
  return p.cat === 'air' || !hasGround ? 'Air Realistic Battles' : 'Ground Realistic Battles';
};
