import { supabase } from './supabaseClient.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
const initials = (value) => String(value || 'P').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'P';

export function initMultiplayer({ userId, playerName, createStartPayload, getSelectedBattleMode, getBattleSelection, onLobbyChange, onStartMatch, onMatchMessage, onLeaveMatch, onLeaveTeamForBattle, onConfirmLeaveTeam, onCancelJoining } = {}) {
  if (!userId) return;
  const root = document.createElement('div');
  root.id = 'mpRoot';
  root.innerHTML = `
    <div id="mpDock">
      <section id="mpProfileDock" class="mp-profile-dock" hidden aria-live="polite"></section>
      <button id="mpBell" class="mp-dock-btn mp-bell" type="button" title="Messages" aria-label="Messages">♧<span class="mp-badge" hidden></span></button>
      <button id="mpPlus" class="mp-dock-btn" type="button" title="Friends and player search" aria-label="Friends and player search">＋</button>
    </div>
    <section id="mpPanel" class="mp-panel" hidden aria-live="polite">
      <header class="mp-panel-head"><b id="mpPanelTitle">Find players</b><button type="button" data-mp-action="close-panel" aria-label="Close">×</button></header>
      <div id="mpPanelBody"></div>
    </section>
    <section id="mpToast" class="mp-toast" hidden aria-live="assertive"></section>
    <section id="mpMatchmakingStatus" class="mp-matchmaking-status" hidden aria-live="polite"></section>
    <div id="mpBattleControls" class="mp-battle-controls" hidden></div>`;
  document.body.append(root);

  // Keep the full-screen joining dialog outside #mpRoot. The multiplayer dock
  // is hidden in some scenes; nesting the dialog there can hide it as well.
  const joiningScreen = document.createElement('section');
  joiningScreen.id = 'mpJoiningBattle';
  joiningScreen.className = 'mp-joining-battle';
  joiningScreen.hidden = true;
  joiningScreen.setAttribute('role', 'dialog');
  joiningScreen.setAttribute('aria-modal', 'true');
  joiningScreen.setAttribute('aria-labelledby', 'mpJoiningTitle');
  joiningScreen.innerHTML = `
    <div class="mp-joining-card">
      <div class="mp-joining-kicker">ONLINE · 1 VS 1</div>
      <div class="mp-joining-spinner" aria-hidden="true"></div>
      <h2 id="mpJoiningTitle">JOINING BATTLE</h2>
      <p id="mpJoiningDetail" aria-live="polite">Connecting to your opponent and preparing the battlefield.</p>
      <div class="mp-joining-actions"></div>
    </div>`;
  // Create a fresh native Cancel button instead of reusing a generated button
  // that has previously shared event paths with the hangar and overlay.
  const joiningCancelButton = document.createElement('button');
  joiningCancelButton.type = 'button';
  joiningCancelButton.id = 'mpJoiningCancelButton';
  joiningCancelButton.className = 'mp-joining-cancel';
  joiningCancelButton.textContent = 'Cancel';
  joiningCancelButton.setAttribute('aria-label', 'Cancel joining the 1 vs 1 battle');
  joiningCancelButton.setAttribute('data-mp-action', 'cancel-joining');
  joiningScreen.querySelector('.mp-joining-actions').append(joiningCancelButton);
  document.body.append(joiningScreen);
  let joiningCancelInProgress = false;

  const $ = (id) => root.querySelector('#' + id);
  let friends = [];
  let requests = [];
  let lobby = null;
  let panelMode = 'search';
  let searchResults = [];
  let searchMessage = '';
  let toastTimer = null;
  let toastRequestId = null;
  let channel = null;
  let matchmakingActive = false;
  let matchmakingBattleMode = 'online-1v1-arcade';
  let matchmakingDomain = 'ground';
  let airMatchStartLobbyId = null;
  let airMatchStartInFlight = false;
  let matchmakingTimer = null;
  let matchmakingRequestPromise = null;
  let matchmakingGeneration = 0;
  let lobbyRefreshGeneration = 0;
  let joiningBattleActive = false;
  let joiningCancelRequested = false;
  let joiningPollTimer = null;
  let joiningRefreshInFlight = false;
  let autoRequeueAfterCancel = null;
  let autoRequeuePollTimer = null;
  let autoRequeuePollBusy = false;
  let autoRequeuePollAttempts = 0;
  let onlineUserIds = new Set([String(userId)]);
  let matchChannel = null;
  let matchChannelId = null;
  let matchChannelReady = false;
  let matchStarted = false;
  const knownRequestIds = new Set();
  
  async function call(action, extra = {}) {
    const { data, error } = await supabase.functions.invoke('multiplayer-social', {
      body: { action, ...extra }
    });
    if (error) {
      let message = error.message || 'The multiplayer request could not be completed.';
      try {
        const detail = await error.context?.json();
        if (detail?.error) message = detail.error;
      } catch (_) {}
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data || {};
  }

  // Bound slow matchmaking requests so the Cancel control can always recover
  // and offer a retry instead of remaining disabled indefinitely.
  function withTimeout(promise, ms, message) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  function notify(text, kind = 'info') {
    const toast = $('mpToast');
    if (toastTimer) clearTimeout(toastTimer);
    toastRequestId = null;
    toast.className = 'mp-toast mp-toast-' + kind;
    toast.innerHTML = '<span>' + esc(text) + '</span>';
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }

  function showRequestToast(request) {
    const toast = $('mpToast');
    if (toastTimer) clearTimeout(toastTimer);
    toastRequestId = request.id;
    toast.className = 'mp-toast mp-toast-request';
    const isInvite = request.request_type === 'invite';
    toast.innerHTML = `
      <div class="mp-toast-copy"><b>${esc(request.sender_name)}</b> ${isInvite ? 'invited you to a lobby.' : 'sent you a friend request.'}</div>
      <div class="mp-toast-actions">
        <button type="button" data-mp-action="respond-toast" data-id="${esc(request.id)}" data-accept="yes">Accept</button>
        <button type="button" data-mp-action="respond-toast" data-id="${esc(request.id)}" data-accept="no">Deny</button>
      </div>`;
    toast.hidden = false;
    // All transient request toasts fade after five seconds. The request itself
    // remains available in the Notifications panel until it is answered.
    toastTimer = setTimeout(() => {
      toast.hidden = true;
      toastRequestId = null;
    }, 5000);
  }

  function isOnline(id) {
    return Boolean(id && onlineUserIds.has(String(id)));
  }

  function presenceDot(id, fallbackOnline = false) {
    const online = id ? isOnline(id) : Boolean(fallbackOnline);
    const label = online ? 'Online' : 'Offline';
    return `<span class="mp-presence-dot ${online ? 'is-online' : 'is-offline'}" role="img" aria-label="${label}" title="${label}"></span>`;
  }

  function syncPresence() {
    const state = channel?.presenceState?.() || {};
    const next = new Set();
    for (const [key, metas] of Object.entries(state)) {
      if (!Array.isArray(metas) || !metas.length) continue;
      const id = metas.find((meta) => meta?.user_id)?.user_id || key;
      if (id) next.add(String(id));
    }
    next.add(String(userId));
    onlineUserIds = next;
    if (!$('mpPanel').hidden) renderPanel();
    renderLobby();
  }

  function updateBell() {
    const bell = $('mpBell');
    bell.classList.toggle('has-notifications', requests.length > 0);
    const badge = bell.querySelector('.mp-badge');
    badge.textContent = requests.length ? String(Math.min(requests.length, 9)) : '';
    badge.hidden = requests.length === 0;
  }

  function renderPanel() {
    const title = $('mpPanelTitle');
    const body = $('mpPanelBody');
    if (panelMode === 'notifications') {
      title.textContent = 'Notifications';
      body.innerHTML = requests.length ? requests.map((r) => {
        const invite = r.request_type === 'invite';
        return `
          <div class="mp-request-row">
            <div class="mp-avatar">${esc(initials(r.sender_name))}</div>
            <div class="mp-row-copy"><b>${esc(r.sender_name)}</b><span>${invite ? 'invited you to a lobby' : 'sent a friend request'}</span></div>
            <div class="mp-row-actions">
              <button type="button" data-mp-action="respond" data-id="${esc(r.id)}" data-accept="yes">Accept</button>
              <button type="button" data-mp-action="respond" data-id="${esc(r.id)}" data-accept="no">Deny</button>
            </div>
          </div>`;
      }).join('') : '<p class="mp-empty">No new requests.</p>';
      return;
    }

    title.textContent = panelMode === 'friends' ? 'Friends' : 'Find players';
    const tabs = `
      <nav class="mp-tabs">
        <button type="button" data-mp-tab="search" class="${panelMode === 'search' ? 'on' : ''}">Search</button>
        <button type="button" data-mp-tab="friends" class="${panelMode === 'friends' ? 'on' : ''}">Friends <span>${friends.length}</span></button>
      </nav>`;
    if (panelMode === 'friends') {
      body.innerHTML = tabs + (friends.length ? friends.map((f) => `
        <div class="mp-friend-row">
          <div class="mp-friend-avatar">
            <div class="mp-avatar">${esc(initials(f.player_name))}</div>
            ${presenceDot(f.user_id)}
          </div>
          <div class="mp-row-copy"><b>${esc(f.player_name)}</b><span>${isOnline(f.user_id) ? 'Online' : 'Offline'}</span></div>
          <button type="button" class="mp-invite-btn" data-mp-action="invite" data-id="${esc(f.user_id)}">Invite</button>
        </div>`).join('') : '<p class="mp-empty">Your Friends list is empty. Search for a player to add one.</p>');
      return;
    }

    body.innerHTML = tabs + `
      <form id="mpSearchForm" class="mp-search-form">
        <input id="mpSearchInput" type="search" maxlength="24" autocomplete="off" placeholder="Search by player name" aria-label="Search by player name">
        <button type="submit">Search</button>
      </form>
      <div class="mp-search-note">Search uses player names only. Contact email addresses are never shown.</div>
      <div id="mpSearchResults">${searchMessage ? '<p class="mp-empty">' + esc(searchMessage) + '</p>' : searchResults.map((p) => {
        const alreadyFriend = friends.some((f) => f.user_id === p.user_id);
        return `
          <div class="mp-friend-row">
            <div class="mp-friend-avatar">
              <div class="mp-avatar">${esc(initials(p.player_name))}</div>
              ${presenceDot(p.user_id)}
            </div>
            <div class="mp-row-copy"><b>${esc(p.player_name)}</b><span>${isOnline(p.user_id) ? 'Online' : (alreadyFriend ? 'Friend · Offline' : 'Offline')}</span></div>
            ${alreadyFriend ? '<span class="mp-added">✓ Friend</span>' : '<button type="button" class="mp-invite-btn mp-add-btn" data-mp-action="add-friend" data-id="' + esc(p.user_id) + '">＋ Add</button>'}
          </div>`;
      }).join('')}</div>`;
  }

  async function ensureMatchChannel() {
    if (!lobby?.id || lobby.status === 'closed') {
      if (matchChannel) await supabase.removeChannel(matchChannel);
      matchChannel = null;
      matchChannelId = null;
      matchChannelReady = false;
      matchStarted = false;
      return;
    }
    if (matchChannel && matchChannelId === lobby.id) return;
    if (matchChannel) await supabase.removeChannel(matchChannel);
    matchChannelId = lobby.id;
    matchChannelReady = false;
    matchStarted = false;
    const lobbyId = lobby.id;
    matchChannel = supabase.channel('battle-' + lobbyId, {
      config: {
        broadcast: { ack: true, self: false },
        presence: { key: String(userId) }
      }
    }).on('presence', { event: 'sync' }, () => {
      if (lobby?.id === lobbyId && lobby.match_type === 'random' &&
          matchmakingDomain === 'air' && lobby.host_user_id === userId) {
        void maybeStartAirRandomMatch(lobbyId);
      }
    }).on('broadcast', { event: 'game' }, async ({ payload }) => {
      if (!payload || payload.sender === userId) return;
      if (payload.type === 'cancel-start') {
        if (lobby?.id !== lobbyId) return;
        if (autoRequeuePollTimer) clearInterval(autoRequeuePollTimer);
        autoRequeuePollTimer = null;
        autoRequeuePollBusy = false;
        joiningCancelRequested = true;
        matchmakingGeneration++;
        lobbyRefreshGeneration++;
        matchmakingActive = false;
        if (matchmakingTimer) clearTimeout(matchmakingTimer);
        matchmakingTimer = null;
        stopJoiningPoll();
        matchStarted = false;
        await stopBattlePresenceHeartbeat(lobbyId);
        await updateBattlePresence(false, lobbyId).catch(() => {});
        if (payload.keepTeam !== true && payload.restartSearch === true) {
          autoRequeueAfterCancel = {
            lobbyId,
            battleMode: ['online-1v1-arcade', 'online-1v1-realistic'].includes(payload.battleMode)
              ? payload.battleMode : (lobby?.battle_mode || 'online-1v1-arcade')
          };
          autoRequeuePollAttempts = 0;
          startAutoRequeuePoll(lobbyId);
        } else {
          autoRequeueAfterCancel = null;
        }
        setJoiningBattle(false);
        onCancelJoining?.({ keepTeam: payload.keepTeam === true, remote: true });
        renderLobby();
        return;
      }
      if (lobby?.id !== lobbyId) return;
      if (payload.type === 'start') {
        if (matchStarted) return;
        const isHost = lobby.host_user_id === userId;
        try {
          setJoiningBattle(true, 'The Host has started the battle. Loading the battlefield...', { forceDialog: true });
          await waitForJoiningPanelPaint();
          if (joiningCancelRequested || lobby?.id !== lobbyId || matchStarted) {
            setJoiningBattle(false);
            return;
          }
          if (typeof onStartMatch !== 'function') throw new Error('The multiplayer battle screen is not available.');
          await withTimeout(updateBattlePresence(true, lobbyId), 6000,
            'Could not confirm that your teammate is in the battle.');
          if (joiningCancelRequested || lobby?.id !== lobbyId || matchStarted) {
            await updateBattlePresence(false, lobbyId).catch(() => {});
            setJoiningBattle(false);
            return;
          }
          onStartMatch({
            ...payload,
            role: isHost ? 'host' : 'guest',
            opponentName: isHost ? lobby.guest_name : lobby.host_name
          });
          matchStarted = true;
          startBattlePresenceHeartbeat(lobbyId);
          setJoiningBattle(false);
          stopJoiningPoll();
          renderLobby();
        } catch (error) {
          matchStarted = false;
          setJoiningBattle(false);
          console.error('Could not open the shared battle:', error);
          notify('Could not open the shared session: ' + (error?.message || 'Please try again.'), 'error');
        }
        return;
      }
      if (payload.type === 'battle-end' || payload.type === 'end') {
        matchStarted = false;
        void stopBattlePresenceHeartbeat(lobbyId);
        void resetGuestReady().catch((error) => console.warn('Could not reset multiplayer Ready state:', error));
        renderLobby();
      }
      onMatchMessage?.(payload);
    }).subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        matchChannelReady = true;
        void matchChannel.track({ user_id: String(userId), online_at: new Date().toISOString() })
          .catch((error) => console.warn('Could not publish 1 vs 1 connection presence:', error));
        if (lobby?.id === lobbyId && !joiningCancelRequested) {
          renderLobby();
          if (lobby.host_user_id === userId && typeof getBattleSelection === 'function') {
            const selection = getBattleSelection();
            if (selection?.domain && selection?.mode) {
              if (['online-1v1-arcade', 'online-1v1-realistic'].includes(selection.mode)) {
                void setLobbyBattleMode(selection.mode).catch(() => {});
              }
              void sendMatchMessage({
                type: 'battle-mode-selection',
                domain: selection.domain,
                mode: selection.mode
              }).catch(() => {});
            }
          }
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        matchChannelReady = false;
        notify('The multiplayer connection was interrupted. Reopen the lobby to reconnect.', 'error');
      }
    });
  }

  function startAutoRequeuePoll(lobbyId) {
    if (autoRequeuePollTimer) clearInterval(autoRequeuePollTimer);
    autoRequeuePollAttempts = 0;
    autoRequeuePollBusy = false;
    autoRequeuePollTimer = setInterval(() => {
      if (!autoRequeueAfterCancel || autoRequeueAfterCancel.lobbyId !== lobbyId) {
        clearInterval(autoRequeuePollTimer);
        autoRequeuePollTimer = null;
        return;
      }
      if (autoRequeuePollBusy) return;
      if (autoRequeuePollAttempts++ >= 30) {
        clearInterval(autoRequeuePollTimer);
        autoRequeuePollTimer = null;
        autoRequeueAfterCancel = null;
        notify('Your opponent left the lobby. Press To Battle to search again.', 'info');
        return;
      }
      autoRequeuePollBusy = true;
      void loadLobby()
        .catch((error) => console.warn('Could not refresh after the opponent cancelled:', error))
        .finally(() => { autoRequeuePollBusy = false; });
    }, 1000);
  }

  async function sendMatchMessage(packet) {
    if (!matchChannel || !matchChannelReady || !matchChannelId) {
      throw new Error('The multiplayer connection is not ready yet. Please try again.');
    }
    const result = await matchChannel.send({
      type: 'broadcast',
      event: 'game',
      payload: { ...packet, sender: userId, lobbyId: matchChannelId }
    });
    if (result?.status && result.status !== 'ok') {
      throw new Error('Could not send the multiplayer update.');
    }
  }

  async function maybeStartAirRandomMatch(lobbyId) {
    if (matchmakingDomain !== 'air' || !matchChannelReady ||
        !matchChannel || matchChannelId !== lobbyId ||
        !lobby || lobby.id !== lobbyId || lobby.match_type !== 'random' ||
        lobby.host_user_id !== userId || matchStarted ||
        joiningCancelRequested || airMatchStartLobbyId === lobbyId ||
        airMatchStartInFlight) return;

    const presence = matchChannel.presenceState?.() || {};
    const connected = new Set();
    for (const [key, metas] of Object.entries(presence)) {
      if (!Array.isArray(metas)) continue;
      for (const meta of metas) {
        const id = meta?.user_id || key;
        if (id) connected.add(String(id));
      }
    }
    if (!connected.has(String(userId)) || connected.size < 2) return;

    airMatchStartInFlight = true;
    airMatchStartLobbyId = lobbyId;
    try {
      const details = typeof createStartPayload === 'function' ? createStartPayload() : {};
      const packet = {
        type: 'start',
        mode: 'battle',
        ...details,
        domain: 'air',
        matchType: 'random'
      };
      if (typeof onStartMatch !== 'function') {
        throw new Error('The multiplayer battle screen is not available.');
      }
      setJoiningBattle(true, 'Opponent connected. Opening Air 1 vs 1...');
      await waitForJoiningPanelPaint();
      if (joiningCancelRequested || !lobby || lobby.id !== lobbyId || matchStarted) return;
      await withTimeout(updateBattlePresence(true, lobbyId), 6000,
        'Could not confirm the Air 1 vs 1 connection.');
      if (joiningCancelRequested || !lobby || lobby.id !== lobbyId || matchStarted) {
        await updateBattlePresence(false, lobbyId).catch(() => {});
        return;
      }
      const startDelivery = sendMatchMessage(packet);
      onStartMatch({
        ...packet,
        role: 'host',
        opponentName: lobby.guest_name || 'Opponent'
      });
      matchStarted = true;
      startBattlePresenceHeartbeat(lobbyId);
      setJoiningBattle(false);
      stopJoiningPoll();
      renderLobby();
      void startDelivery.catch((error) => {
        console.warn('Air 1 vs 1 opened locally, but the start notice was not acknowledged:', error);
        notify('Air battle opened here, but the other player may not have received the start notice.', 'error');
      });
    } catch (error) {
      airMatchStartLobbyId = null;
      await stopBattlePresenceHeartbeat(lobbyId);
      setJoiningBattle(true, 'Could not open Air 1 vs 1. Reconnecting to your opponent...');
      console.warn('Could not auto-start Air 1 vs 1:', error);
      notify('Could not start Air 1 vs 1: ' + (error?.message || 'Please try again.'), 'error');
    } finally {
      airMatchStartInFlight = false;
    }
  }

  function renderMatchmakingStatus() {
    const status = $('mpMatchmakingStatus');
    if (!status) return;
    if (!matchmakingActive) {
      status.hidden = true;
      status.innerHTML = '';
      return;
    }
    status.innerHTML = `
      <div class="mp-matchmaking-copy">
        <b>SEARCHING FOR A REAL PLAYER</b>
        <span>Online · 1 vs 1 ${matchmakingBattleMode === 'online-1v1-realistic' ? 'Realistic' : 'Arcade'} · Two players only · No AI</span>
      </div>
      <button type="button" data-mp-action="cancel-search">Cancel</button>`;
    status.hidden = false;
  }

  function setJoiningBattle(visible, detail, { forceDialog = false } = {}) {
    joiningBattleActive = Boolean(visible);
    // Ground random 1 vs 1 needs its Ready / To Battle controls while both
    // players wait. Keep polling active, but leave the full-screen dialog off
    // until the Host actually starts loading the battlefield.
    const waitingForGroundDuelAction = joiningBattleActive &&
      lobby?.match_type === 'random' && matchmakingDomain === 'ground' &&
      !matchStarted && !forceDialog;
    const showDialog = joiningBattleActive && !waitingForGroundDuelAction;
    document.body.classList.toggle('mp-joining-active', showDialog);
    joiningScreen.hidden = !showDialog;
    const copy = joiningScreen.querySelector('#mpJoiningDetail');
    if (copy && detail) copy.textContent = detail;
  }

  // Give the browser two frames to paint the joining card before switching scenes.
  function waitForJoiningPanelPaint() {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }

  function stopJoiningPoll() {
    if (joiningPollTimer) clearInterval(joiningPollTimer);
    joiningPollTimer = null;
    joiningRefreshInFlight = false;
  }

  function startJoiningPoll() {
    if (joiningPollTimer) return;
    joiningPollTimer = setInterval(() => {
      if (!joiningBattleActive || matchStarted) {
        stopJoiningPoll();
        return;
      }
      if (joiningRefreshInFlight) return;
      joiningRefreshInFlight = true;
      void loadLobby()
        .catch((error) => console.warn('Could not refresh the 1 vs 1 connection:', error))
        .finally(() => { joiningRefreshInFlight = false; });
    }, 1200);
  }

  async function beginRandomMatch(foundLobby, generation = matchmakingGeneration) {
    if (!foundLobby || foundLobby.match_type !== 'random' ||
        generation !== matchmakingGeneration || joiningCancelRequested) return;
    matchmakingActive = false;
    if (matchmakingTimer) clearTimeout(matchmakingTimer);
    matchmakingTimer = null;
    lobby = foundLobby;
    renderMatchmakingStatus();
    setJoiningBattle(true, 'Connecting to your opponent...');
    startJoiningPoll();
    await ensureMatchChannel();
    if (generation !== matchmakingGeneration || joiningCancelRequested || !joiningBattleActive) return;
    renderLobby();
  }

  async function cancelMatchmaking(silent = false) {
    const wasActive = matchmakingActive;
    const hadPendingRequest = Boolean(matchmakingRequestPromise);
    const currentLobby = lobby;
    const currentLobbyId = currentLobby?.id || null;
    const currentBattleMode = currentLobby?.battle_mode || matchmakingBattleMode;
    const knownRandomLobby = Boolean(currentLobby && currentLobby.match_type === 'random' && currentLobby.status !== 'closed');
    const pairedRandomLobby = knownRandomLobby && Boolean(currentLobby?.host_user_id && currentLobby?.guest_user_id);
    if (!wasActive && !hadPendingRequest && !knownRandomLobby && !joiningBattleActive) return false;

    // Invalidate every in-flight search and lobby refresh before contacting
    // the server, so late responses cannot reopen the Joining Battle dialog.
    joiningCancelRequested = true;
    matchmakingGeneration++;
    lobbyRefreshGeneration++;
    matchmakingActive = false;
    if (matchmakingTimer) clearTimeout(matchmakingTimer);
    matchmakingTimer = null;
    stopJoiningPoll();
    renderMatchmakingStatus();
    // Return this computer to the Hangar immediately. Keep the Realtime channel
    // available until the paired-player notice has been sent.
    if (knownRandomLobby) {
      lobby = null;
      setJoiningBattle(false);
      renderLobby();
    } else if (joiningBattleActive) {
      setJoiningBattle(false);
    }
    // Never wait for the full matchmaking promise here: when a player has
    // just been found, that promise also waits for the Realtime channel to
    // subscribe, which can leave the Joining Battle Cancel button stuck.
    // The server cancellation transaction safely serializes against matching.

    try {
      // Notify the paired player before the server closes the lobby. They
      // will return to the Hangar and queue for a fresh opponent afterwards.
      if (knownRandomLobby && pairedRandomLobby && matchChannelReady && matchChannelId === currentLobbyId) {
        await withTimeout(sendMatchMessage({
          type: 'cancel-start',
          keepTeam: false,
          restartSearch: true,
          battleMode: currentBattleMode
        }), 3500, 'Could not notify the other player that you cancelled.')
          .catch((error) => console.warn('Could not send the opponent requeue notice:', error));
      }
      // This backend action uses one transaction to remove both queue entries
      // and close their shared random 1 vs 1 lobby.
      const cancellation = await withTimeout(
        call('cancel_matchmaking'),
        10000,
        'The matchmaking service did not respond within 10 seconds.'
      );
      // Do not issue a second lobby request after the queue-cancel RPC. The
      // RPC has already closed any matched lobby and removed the queue entry.
      const closedRandomLobby = Boolean(cancellation.cancelled_lobby_id) || knownRandomLobby;
      if (closedRandomLobby) {
        lobby = null;
        // Close the Joining screen as soon as the server confirms cancellation.
        // Realtime channel cleanup must not delay the visible result.
        setJoiningBattle(false);
        renderLobby();
        // Channel cleanup is not part of the visible cancellation action.
        // Do not make the Cancel button wait for Realtime to unsubscribe.
        void ensureMatchChannel().catch((error) => console.warn('Could not close the matchmaking channel:', error));
      } else {
        setJoiningBattle(false);
      }

      if (!silent && (wasActive || closedRandomLobby || cancellation.cancelled)) {
        const message = pairedRandomLobby
          ? 'Matchmaking cancelled. Both players have been removed from the queue.'
          : 'Matchmaking cancelled. You have been removed from the queue.';
        notify(message, 'info');
      }
      return wasActive || closedRandomLobby || Boolean(cancellation.cancelled);
    } catch (error) {
      // Keep the joining card available so the player can retry if the service
      // did not confirm that the shared cancellation completed.
      if (!silent) notify('Could not cancel the 1 vs 1: ' + (error?.message || 'Please try again.'), 'error');
      return false;
    }
  }

  async function pollMatchmaking(generation = matchmakingGeneration) {
    if (!matchmakingActive || generation !== matchmakingGeneration) return;
    const request = (async () => {
      try {
        const data = await call('find_match', { battle_mode: matchmakingBattleMode });
        if (!matchmakingActive || generation !== matchmakingGeneration) return;
        if (data.matched && data.lobby) {
          await beginRandomMatch(data.lobby, generation);
          return;
        }
      } catch (error) {
        if (matchmakingActive && generation === matchmakingGeneration) {
          matchmakingActive = false;
          renderMatchmakingStatus();
          notify('Matchmaking stopped: ' + error.message, 'error');
        }
      }
    })();
    matchmakingRequestPromise = request;
    await request;
    if (matchmakingRequestPromise === request) matchmakingRequestPromise = null;
    if (matchmakingActive && generation === matchmakingGeneration) {
      matchmakingTimer = setTimeout(() => { void pollMatchmaking(generation); }, 2400);
    }
  }

  function startMatchmaking(battleMode = 'online-1v1-arcade', options = {}) {
    if (!['online-1v1-arcade', 'online-1v1-realistic'].includes(battleMode)) {
      throw new Error('Choose Online · 1 vs 1 Arcade or Online · 1 vs 1 Realistic first.');
    }
    if (lobby && lobby.status !== 'closed') {
      throw new Error('Leave your current team before searching for a random opponent.');
    }
    if (matchmakingActive) return false;
    joiningCancelRequested = false;
    const generation = ++matchmakingGeneration;
    matchmakingBattleMode = battleMode;
    matchmakingDomain = options?.domain === 'air' ? 'air' : 'ground';
    airMatchStartLobbyId = null;
    airMatchStartInFlight = false;
    matchmakingActive = true;
    renderMatchmakingStatus();
    void pollMatchmaking(generation);
    return true;
  }

  function renderInvitationStatus() {
    const status = document.getElementById('mpInvitationStatus');
    if (!status) return;
    const outgoing = Boolean(lobby && lobby.status === 'invited' && lobby.host_user_id === userId);
    const incoming = requests.some((request) => request.request_type === 'invite');
    if (outgoing) {
      status.textContent = 'INVITATION SENT · WAITING FOR ACCEPTANCE';
      status.hidden = false;
    } else if (incoming) {
      status.textContent = 'NEW TEAM INVITATION · OPEN NOTIFICATIONS';
      status.hidden = false;
    } else {
      status.textContent = '';
      status.hidden = true;
    }
  }

  function renderLobby() {
    renderInvitationStatus();
    const profileDock = $('mpProfileDock');
    const battleControls = $('mpBattleControls');

    if (!lobby || lobby.status === 'closed') {
      profileDock.hidden = true;
      battleControls.innerHTML = '';
      battleControls.hidden = true;
      document.body.classList.remove('mp-lobby-active');
      if (joiningBattleActive) {
        setJoiningBattle(false);
        stopJoiningPoll();
      }
      onLobbyChange?.(null);
      return;
    }

    const isHost = lobby.host_user_id === userId;
    const randomMatch = lobby.match_type === 'random';
    const waitingForAccept = lobby.status === 'invited' && isHost;
    const invitePending = lobby.status === 'invited';
    const isStarting = lobby.status === 'starting';
    const teammateInBattle = lobby.host_user_id === userId
      ? lobby.guest_in_battle === true && Date.now() - new Date(lobby.updated_at).getTime() < 18000
      : lobby.host_in_battle === true && Date.now() - new Date(lobby.updated_at).getTime() < 18000;
    const guestReady = lobby.guest_ready === true;
    const hostName = lobby.host_name || 'Host';
    const guestName = lobby.guest_name || 'Waiting for player';
    const guestStatus = guestReady ? 'Ready' : (invitePending ? 'Invitation pending' : 'Not ready');

    if (randomMatch && matchmakingDomain === 'air') {
      profileDock.innerHTML = '';
      profileDock.hidden = true;
      battleControls.innerHTML = '';
      battleControls.hidden = true;
      document.body.classList.remove('mp-lobby-active');
      if (joiningBattleActive && !matchStarted) {
        setJoiningBattle(true, isHost
          ? 'Opponent found. Connecting directly to Air 1 vs 1...'
          : 'Opponent found. Waiting for the Air battle to open...');
      }
      onLobbyChange?.({
        isHost,
        invitePending: false,
        guestReady: false,
        status: lobby.status,
        matchType: 'random',
        battleMode: lobby.battle_mode || matchmakingBattleMode
      });
      if (isHost) void maybeStartAirRandomMatch(lobby.id);
      return;
    }

    if (randomMatch) {
      if (joiningBattleActive && !matchStarted) {
        profileDock.classList.add('mp-profile-dock-cancel');
        profileDock.innerHTML = `
          <button type="button" class="mp-random-cancel" data-mp-action="cancel-search"
            aria-label="Cancel Ground 1 vs 1 matchmaking" title="Cancel 1 vs 1">Cancel 1 vs 1</button>`;
        profileDock.hidden = false;

        const guestStateClass = guestReady ? 'is-ready' : 'is-not-ready';
        const guestStateText = guestReady ? 'Ready' : 'Not ready';
        const actionDisabled = (!matchChannelReady || matchStarted || isStarting || (isHost && !guestReady)) ? 'disabled' : '';
        const compactAction = isHost
          ? `<button type="button" class="mp-to-battle" data-mp-action="start-match" ${actionDisabled}>To Battle</button>`
          : `<button type="button" class="mp-ready-btn ${guestStateClass}" data-mp-action="ready" ${actionDisabled}>
              <span>${guestStateText}</span>
            </button>`;
        const caption = teammateInBattle
          ? 'TEAMMATE ALREADY IN BATTLE'
          : isHost
            ? (guestReady ? 'FOUND BATTLE · GUEST READY' : 'FOUND BATTLE · WAITING FOR GUEST')
            : 'FOUND BATTLE · CONFIRM READY';

        battleControls.innerHTML = `
          ${compactAction}
          <div class="mp-battle-caption">${caption}</div>`;
        battleControls.hidden = false;
        document.body.classList.add('mp-lobby-active');
        setJoiningBattle(true, isHost
          ? (guestReady ? 'Guest is Ready. Press To Battle to start the 1 vs 1.' : 'Opponent found. Waiting for the Guest to press Ready.')
          : (guestReady ? 'You are Ready. Press Unready to change your status before the Host starts.' : 'Opponent found. Press Ready to confirm you can join.'));
      } else {
        profileDock.hidden = true;
        battleControls.innerHTML = '';
        battleControls.hidden = true;
        document.body.classList.remove('mp-lobby-active');
        setJoiningBattle(false);
      }
      onLobbyChange?.({
        isHost,
        invitePending: false,
        guestReady,
        status: lobby.status,
        matchType: 'random',
        battleMode: lobby.battle_mode || matchmakingBattleMode
      });
      return;
    }

    profileDock.classList.remove('mp-profile-dock-cancel');
    const guestUserId = lobby.guest_user_id || lobby.invited_user_id || lobby.guest_id || friends.find((friend) => friend.player_name === guestName)?.user_id;
    const playerChip = (name, playerUserId, isPlayerHost, status, fallbackOnline = false) => {
      const ready = isPlayerHost || status === 'Ready';
      const online = playerUserId ? isOnline(playerUserId) : Boolean(fallbackOnline);
      return `
        <div class="mp-player-chip ${online ? 'mp-online-ring-online' : 'mp-online-ring-offline'}" title="${esc(name)} · ${esc(status)} · ${online ? 'Online' : 'Offline'}" aria-label="${esc(name)} · ${esc(status)} · ${online ? 'Online' : 'Offline'}">
          <span class="mp-player-avatar">${esc(initials(name))}</span>
          ${!isPlayerHost ? `<span class="mp-ready-dot ${ready ? 'is-ready' : 'is-waiting'}" role="img" aria-label="${ready ? 'Ready' : 'Not ready'}" title="${ready ? 'Ready' : 'Not ready'}"></span>` : ''}
          ${isPlayerHost ? '<span class="mp-player-star" aria-label="Host">★</span>' : ''}
        </div>`;
    };

    const inviteAccepted = lobby.status !== 'invited';
    // The Host appears in the squad as soon as the invitation is sent.
    // Do not show a Guest placeholder until the friend accepts and joins.
    profileDock.innerHTML = `
      <div class="mp-player-icons" aria-label="Lobby players">
        ${playerChip(hostName, lobby.host_user_id, true, 'Host')}
        ${inviteAccepted ? playerChip(guestName, guestUserId, false, guestStatus, true) : ''}
      </div>
      <button type="button" class="mp-exit-btn" data-mp-action="leave-lobby" aria-label="Leave lobby" title="Leave lobby">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10" />
          <path d="M13 8l5 4-5 4M18 12H9" />
        </svg>
      </button>`;
    profileDock.hidden = false;

    const actionName = isHost ? 'start-match' : 'ready';
    const actionLabel = matchStarted
      ? 'Battle Active'
      : isHost
        ? 'To Battle'
        : (guestReady ? 'Ready' : 'Not ready');
    const actionClass = isHost
      ? 'mp-to-battle'
      : ('mp-ready-btn ' + (guestReady ? 'is-ready' : 'is-not-ready'));
    const actionMarkup = actionLabel;
    const actionDisabled = randomMatch
      ? (!matchChannelReady || matchStarted || isStarting)
      : (isHost && invitePending)
        ? (matchStarted || isStarting)
        : (!matchChannelReady || matchStarted || (isHost ? isStarting : (invitePending || isStarting)));
    const caption = teammateInBattle
      ? 'TEAMMATE ALREADY IN BATTLE'
      : !matchChannelReady
        ? 'CONNECTING TO MULTIPLAYER'
        : matchStarted
        ? '1 VS 1 ACTIVE · HOST VS GUEST'
        : randomMatch
          ? (isHost
              ? (guestReady ? '1 VS 1 READY · TWO PLAYERS' : 'SQUAD FOUND · WAITING FOR GUEST READY')
              : (guestReady ? '1 VS 1 READY · WAITING FOR HOST' : 'SQUAD FOUND · PRESS READY'))
          : waitingForAccept
            ? 'WAITING FOR INVITE ACCEPTANCE'
            : isHost
              ? (guestReady ? 'GUEST READY · HOST VS GUEST' : 'WAITING FOR GUEST')
              : (guestReady ? 'READY · WAITING FOR HOST VS GUEST' : 'TEAM LOBBY · HOST VS GUEST');

    if (waitingForAccept) {
      // Keep the normal single-player To Battle button available until the
      // invited player accepts. Do not show the multiplayer Ready / To Battle strip.
      battleControls.innerHTML = '';
      battleControls.hidden = true;
      document.body.classList.remove('mp-lobby-active');
    } else {
      battleControls.innerHTML = `
      <button type="button" class="${actionClass}" data-mp-action="${actionName}" ${actionDisabled ? 'disabled' : ''}>${actionMarkup}</button>
      <div class="mp-battle-caption">${caption}</div>`;

      battleControls.hidden = false;
      document.body.classList.add('mp-lobby-active');
    }
    onLobbyChange?.({
      isHost,
      invitePending,
      guestReady,
      status: lobby.status,
      matchType: lobby.match_type || 'friend',
      battleMode: lobby.battle_mode || 'online-1v1-arcade'
    });
  }
  function getLobbyState() {
    if (!lobby || lobby.status === 'closed') return null;
    return {
      status: lobby.status,
      isHost: lobby.host_user_id === userId,
      invitePending: lobby.status === 'invited',
      guestReady: lobby.guest_ready === true,
      waitingForFriend: lobby.status === 'invited' || lobby.guest_ready !== true,
      teammateInBattle: lobby.host_user_id === userId
        ? lobby.guest_in_battle === true && Date.now() - new Date(lobby.updated_at).getTime() < 18000
        : lobby.host_in_battle === true && Date.now() - new Date(lobby.updated_at).getTime() < 18000,
      matchType: lobby.match_type || 'friend'
    };
  }

  async function updateBattlePresence(inBattle, lobbyId = lobby?.id) {
    if (!lobbyId) return false;
    await call('set_battle_presence', { lobby_id: lobbyId, in_battle: Boolean(inBattle) });
    return true;
  }

  let battlePresenceTimer = null;
  function startBattlePresenceHeartbeat(lobbyId) {
    if (battlePresenceTimer) clearInterval(battlePresenceTimer);
    battlePresenceTimer = setInterval(() => {
      if (!matchStarted || !lobby || lobby.id !== lobbyId) {
        clearInterval(battlePresenceTimer);
        battlePresenceTimer = null;
        return;
      }
      void updateBattlePresence(true, lobbyId).catch((error) =>
        console.warn('Could not refresh shared battle status:', error));
    }, 7000);
  }
  async function stopBattlePresenceHeartbeat(lobbyId = lobby?.id) {
    if (battlePresenceTimer) clearInterval(battlePresenceTimer);
    battlePresenceTimer = null;
    if (lobbyId) await updateBattlePresence(false, lobbyId).catch((error) =>
      console.warn('Could not clear shared battle status:', error));
  }

  async function setLobbyBattleMode(battleMode) {
    if (!lobby || lobby.host_user_id !== userId ||
        !['online-1v1-arcade', 'online-1v1-realistic'].includes(battleMode)) return false;
    const lobbyId = lobby.id;
    const data = await call('set_battle_mode', { lobby_id: lobbyId, battle_mode: battleMode });
    if (lobby && lobby.id === lobbyId && data.lobby) {
      lobby = data.lobby;
      renderLobby();
    }
    return true;
  }

  async function leaveLobby() {
    if (!lobby || lobby.status === 'closed') return false;
    await stopBattlePresenceHeartbeat(lobby.id);
    joiningCancelRequested = true;
    matchmakingGeneration++;
    lobbyRefreshGeneration++;
    matchmakingActive = false;
    if (matchmakingTimer) clearTimeout(matchmakingTimer);
    matchmakingTimer = null;
    stopJoiningPoll();
    const lobbyId = lobby.id;
    if (matchStarted && matchChannelReady) {
      await sendMatchMessage({ type: 'battle-player-left', role: lobby.host_user_id === userId ? 'host' : 'guest', reason: 'The other player left the lobby.' }).catch(() => {});
    }
    await call('leave_lobby', { lobby_id: lobbyId });
    if (lobby?.id === lobbyId) lobby = null;
    await ensureMatchChannel();
    renderLobby();
    onLeaveMatch?.();
    notify('You left the lobby.', 'info');
    return true;
  }

  async function resetGuestReady() {
    if (!lobby || lobby.host_user_id === userId || lobby.guest_ready !== true) return;
    const lobbyId = lobby.id;
    const data = await call('set_ready', { lobby_id: lobbyId, ready: false });
    if (lobby && lobby.id === lobbyId && data.lobby) lobby = data.lobby;
    renderLobby();
  }

  async function loadFriends() {
    const data = await call('list_friends');
    friends = data.friends || [];
    updateBell();
    if (!$('mpPanel').hidden) renderPanel();
  }

  async function loadRequests(showNew = false) {
    const data = await call('list_requests');
    requests = data.requests || [];
    updateBell();
    renderInvitationStatus();
    if (showNew) {
      const newRequest = requests.find((request) => !knownRequestIds.has(request.id));
      for (const request of requests) knownRequestIds.add(request.id);
      if (newRequest) showRequestToast(newRequest);
    } else {
      for (const request of requests) knownRequestIds.add(request.id);
    }
    if (!$('mpPanel').hidden && panelMode === 'notifications') renderPanel();
  }

  async function loadLobby() {
    const generation = lobbyRefreshGeneration;
    const data = await call('get_lobby');
    if (generation !== lobbyRefreshGeneration) return;
    const previousId = lobby?.id;
    const previousOpponentRole = lobby?.host_user_id === userId ? 'guest' : 'host';
    lobby = data.lobby || null;
    if (lobby?.id && lobby.id !== previousId) joiningCancelRequested = false;
    if (lobby?.match_type === 'random' && !matchStarted) {
      if (matchmakingActive) {
        matchmakingActive = false;
        if (matchmakingTimer) clearTimeout(matchmakingTimer);
        matchmakingTimer = null;
        renderMatchmakingStatus();
      }
      if (!joiningBattleActive) setJoiningBattle(true, 'Found an opponent. Connecting...');
      startJoiningPoll();
    }
    await ensureMatchChannel();
    renderLobby();
    if (lobby?.id && lobby.match_type === 'random' && matchmakingDomain === 'air' && lobby.host_user_id === userId) {
      void maybeStartAirRandomMatch(lobby.id);
    }
    if (previousId && !lobby) {
      const cancelledRandomMatch = autoRequeueAfterCancel && autoRequeueAfterCancel.lobbyId === previousId
        ? autoRequeueAfterCancel : null;
      if (cancelledRandomMatch) {
        autoRequeueAfterCancel = null;
        if (autoRequeuePollTimer) clearInterval(autoRequeuePollTimer);
        autoRequeuePollTimer = null;
        autoRequeuePollBusy = false;
        matchmakingBattleMode = cancelledRandomMatch.battleMode;
        joiningCancelRequested = false;
        startMatchmaking(cancelledRandomMatch.battleMode);
        notify('Your opponent cancelled. Searching for a new player...', 'info');
        return;
      }
      if (joiningBattleActive) {
        setJoiningBattle(false);
        stopJoiningPoll();
      }
      onMatchMessage?.({ type: 'battle-player-left', role: previousOpponentRole, reason: 'The other player left the lobby.' });
      notify('The lobby has been closed.', 'info');
    }
  }

  async function refreshAll(showNew = false) {
    const results = await Promise.allSettled([loadFriends(), loadRequests(showNew), loadLobby()]);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) console.warn('Multiplayer refresh:', failed.reason);
  }

  async function searchPlayers(query) {
    const value = String(query || '').trim();
    if (value.length < 2) {
      searchResults = [];
      searchMessage = 'Enter at least 2 letters to search.';
      renderPanel();
      return;
    }
    searchMessage = 'Searching…';
    renderPanel();
    try {
      const data = await call('search_players', { query: value });
      searchResults = data.results || [];
      searchMessage = searchResults.length ? '' : 'No players found with that name.';
    } catch (error) {
      searchResults = [];
      searchMessage = error.message;
    }
    renderPanel();
    const input = $('mpSearchInput');
    if (input) { input.value = value; input.focus(); }
  }

  async function respond(requestId, accept) {
    try {
      const data = await call('respond_request', { request_id: requestId, accept });
      if (toastRequestId === requestId) {
        if (toastTimer) clearTimeout(toastTimer);
        $('mpToast').hidden = true;
        toastRequestId = null;
      }
      await refreshAll(false);
      if (data.lobby) {
        if (lobby?.id !== data.lobby.id) joiningCancelRequested = false;
        lobby = data.lobby;
        renderLobby();
      }
      notify(accept ? 'Request accepted.' : 'Request denied.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  async function onClick(event) {
    const tab = event.target.closest('[data-mp-tab]');
    if (tab) {
      panelMode = tab.dataset.mpTab;
      searchMessage = '';
      searchResults = [];
      renderPanel();
      if (panelMode === 'friends') await loadFriends().catch((error) => notify(error.message, 'error'));
      return;
    }
    const actionEl = event.target.closest('[data-mp-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.mpAction;
    try {
      if (action === 'close-panel') { $('mpPanel').hidden = true; return; }
      if (action === 'respond' || action === 'respond-toast') {
        await respond(actionEl.dataset.id, actionEl.dataset.accept === 'yes');
        return;
      }
      if (action === 'add-friend') {
        await call('send_friend_request', { target_user_id: actionEl.dataset.id });
        notify('Friend request sent.', 'success');
        return;
      }
      if (action === 'invite') {
        const data = await call('send_invite', { target_user_id: actionEl.dataset.id });
        if (data.lobby?.id && lobby?.id !== data.lobby.id) joiningCancelRequested = false;
        lobby = data.lobby || null;
        await ensureMatchChannel();
        renderLobby();
        $('mpPanel').hidden = true;
        notify('Lobby invitation sent.', 'success');
        return;
      }
      if (action === 'cancel-search') {
        await cancelMatchmaking();
        return;
      }
      if (action === 'ready') {
        if (!lobby || lobby.host_user_id === userId || lobby.status === 'invited') {
          throw new Error('Only the Guest can press Ready after joining the squad.');
        }
        const lobbyId = lobby.id;
        const data = await call('set_ready', { lobby_id: lobbyId, ready: !lobby.guest_ready });
        if (lobby?.id === lobbyId && data.lobby) lobby = data.lobby;
        renderLobby();
        return;
      }
      if (action === 'leave-lobby') {
        if (typeof onConfirmLeaveTeam === 'function' &&
            !(await onConfirmLeaveTeam('return to the hangar'))) return;
        await leaveLobby();
        return;
      }
      if (action === 'start-match') {
        const teamState = getLobbyState();
        if (teamState?.teammateInBattle) {
          if (typeof onLeaveTeamForBattle === 'function') {
            await onLeaveTeamForBattle();
            return;
          }
          throw new Error('Your teammate is already in battle. Leave the team before starting another battle.');
        }
        if (!lobby || lobby.host_user_id !== userId) {
          throw new Error('Only the Host can start this battle.');
        }
        // The saved lobby mode is authoritative. A stale hangar selector must not
        // trigger the Leave Team flow when the Guest has already readied the 1 vs 1.
        const lobbyMode = ['online-1v1-arcade', 'online-1v1-realistic'].includes(lobby.battle_mode)
          ? lobby.battle_mode : null;
        const currentSelectedMode = typeof getSelectedBattleMode === 'function'
          ? getSelectedBattleMode() : 'online-1v1-arcade';
        const isRandomLobby = lobby.match_type === 'random';
        const selectedMode = isRandomLobby && lobbyMode ? lobbyMode : currentSelectedMode;
        const isOnline1v1 = ['online-1v1-arcade', 'online-1v1-realistic'].includes(selectedMode);
        const isFriendGroundRealistic = !isRandomLobby && selectedMode === 'ground-realistic';
        const isFriendAirArcade = !isRandomLobby && selectedMode === 'air-arcade';
        // Friend teams may launch Ground Realistic or Air Arcade once both
        // players are Ready; random matchmaking remains a strict 1 vs 1.
        if (!isOnline1v1 && !isFriendGroundRealistic && !isFriendAirArcade) {
          if (typeof onLeaveTeamForBattle === 'function') {
            await onLeaveTeamForBattle();
            return;
          }
          throw new Error('Choose Online · 1 vs 1 to start a team battle.');
        }
        // The small squad To Battle button must offer the same Leave Team
        // confirmation as the large hangar button if the Guest is not Ready.
        // Only enter a 1 vs 1 match when both players have explicitly readied.
        if (lobby.status !== 'ready' || lobby.guest_ready !== true) {
          if (typeof onLeaveTeamForBattle === 'function') {
            await onLeaveTeamForBattle();
            return;
          }
          throw new Error('The Guest must press Ready in the squad before the Host can start the 1 vs 1 battle.');
        }
        if (matchStarted && document.body.classList.contains('battle')) {
          notify('The multiplayer battle is already open.', 'info');
          return;
        }
        // A previous attempt may have failed while opening the screen. Never
        // leave the session flag stuck in "running" after a failed callback.
        matchStarted = false;
        const lobbyId = lobby.id;
        joiningCancelRequested = false;
        const details = typeof createStartPayload === 'function' ? createStartPayload() : {};
        const packet = {
          type: 'start',
          mode: 'battle',
          ...details,
          matchType: lobby.match_type || 'friend'
        };
        if (typeof onStartMatch !== 'function') throw new Error('The multiplayer battle screen is not available.');
        try {
          // Show the joining card on the Host before the battle scene replaces the hangar.
          setJoiningBattle(true, 'Guest is ready. Loading the 1 vs 1 battlefield...', { forceDialog: true });
          await waitForJoiningPanelPaint();
          if (joiningCancelRequested || !lobby || lobby.id !== lobbyId || matchStarted) {
            setJoiningBattle(false);
            return;
          }
          await withTimeout(updateBattlePresence(true, lobbyId), 6000,
            'Could not confirm that your teammate is in the battle.');
          if (joiningCancelRequested || !lobby || lobby.id !== lobbyId || matchStarted) {
            await updateBattlePresence(false, lobbyId).catch(() => {});
            setJoiningBattle(false);
            return;
          }
          // Broadcast first, but do not wait for the acknowledgement before opening locally.
          const startDelivery = sendMatchMessage(packet);
          onStartMatch({
            ...packet,
            role: 'host',
            opponentName: lobby.guest_name || 'Guest'
          });
          matchStarted = true;
          startBattlePresenceHeartbeat(lobbyId);
          setJoiningBattle(false);
          stopJoiningPoll();
          renderLobby();
          void startDelivery.catch((error) => {
            console.warn('Battle opened, but the start notice was not acknowledged:', error);
            notify('Battle started on this computer, but the other player may not have received the start notice. Check the connection and try again.', 'error');
          });
        } catch (error) {
          matchStarted = false;
          await stopBattlePresenceHeartbeat(lobbyId);
          setJoiningBattle(false);
          try { onLeaveMatch?.(); } catch (leaveError) { console.warn('Could not reset multiplayer Battle:', leaveError); }
          throw error;
        }
      }
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  $('mpPlus').addEventListener('click', () => {
    if (!$('mpPanel').hidden && panelMode !== 'notifications') {
      $('mpPanel').hidden = true;
      return;
    }
    panelMode = 'search';
    searchMessage = '';
    searchResults = [];
    renderPanel();
    $('mpPanel').hidden = false;
  });
  $('mpBell').addEventListener('click', () => {
    if (!$('mpPanel').hidden && panelMode === 'notifications') {
      $('mpPanel').hidden = true;
      return;
    }
    panelMode = 'notifications';
    renderPanel();
    $('mpPanel').hidden = false;
  });
  // Direct native-button handler: this dialog is attached to body, outside
  // #mpRoot, so Cancel does not depend on multiplayer-panel event bubbling.
  const handleJoiningCancel = async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (joiningCancelInProgress || joiningCancelButton.disabled) return;
    joiningCancelInProgress = true;
    joiningCancelButton.disabled = true;
    joiningCancelButton.setAttribute('aria-busy', 'true');
    joiningCancelButton.textContent = 'Cancelling...';

    const currentLobby = lobby;
    const friendTeam = Boolean(currentLobby && currentLobby.match_type !== 'random' && currentLobby.status !== 'closed');

    // The visible cancellation is immediate. Never leave this button waiting on
    // Supabase channel acknowledgements or the matchmaking RPC.
    joiningCancelRequested = true;
    matchmakingGeneration++;
    lobbyRefreshGeneration++;
    matchmakingActive = false;
    if (matchmakingTimer) clearTimeout(matchmakingTimer);
    matchmakingTimer = null;
    stopJoiningPoll();
    renderMatchmakingStatus();
    setJoiningBattle(false);

    try {
      if (friendTeam) {
        const lobbyId = currentLobby.id;
        if (matchChannelReady && matchChannelId === lobbyId) {
          void sendMatchMessage({
            type: 'cancel-start', keepTeam: true, restartSearch: false
          }).catch((error) => console.warn('Could not send the team cancel notice:', error));
        }
        void stopBattlePresenceHeartbeat(lobbyId)
          .then(() => updateBattlePresence(false, lobbyId))
          .catch((error) => console.warn('Could not clear battle presence after Cancel:', error));
        matchStarted = false;
        onCancelJoining?.({ keepTeam: true, remote: false });
        renderLobby();
        notify('Back to Hangar.', 'info');
        return;
      }

      // Start server cleanup first so it can capture the active queue/lobby state,
      // then return this computer to the Hangar without waiting for the reply.
      const cleanup = cancelMatchmaking(true);
      airMatchStartLobbyId = null;
      airMatchStartInFlight = false;
      onCancelJoining?.({ keepTeam: false, remote: false });
      renderLobby();
      notify('Back to Hangar. Matchmaking cancellation was sent.', 'info');
      void cleanup.then((cancelled) => {
        if (!cancelled) {
          notify('You are back in the Hangar, but the server did not confirm queue removal.', 'error');
        }
      }).catch((error) => {
        notify('You are back in the Hangar, but queue cleanup failed: ' + (error?.message || 'Please try again.'), 'error');
      });
    } catch (error) {
      console.warn('Joining Cancel cleanup failed:', error);
      notify('You are back in the Hangar, but multiplayer cleanup reported an error.', 'error');
    } finally {
      joiningCancelInProgress = false;
      joiningCancelButton.removeAttribute('aria-busy');
      joiningCancelButton.textContent = 'Cancel';
      joiningCancelButton.disabled = false;
    }
  };
  // Native click activation also supports keyboard Enter/Space.
  joiningCancelButton.onclick = (event) => {
    void handleJoiningCancel(event);
  };

  root.addEventListener('click', onClick);
  root.addEventListener('submit', (event) => {
    if (event.target.id !== 'mpSearchForm') return;
    event.preventDefault();
    void searchPlayers($('mpSearchInput')?.value || '');
  });

  void refreshAll(false);
  // All clients share this topic so Supabase Presence can show online friends.
  channel = supabase.channel('social-presence', { config: { presence: { key: String(userId) } } })
    .on('presence', { event: 'sync' }, syncPresence)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_social_requests', filter: 'recipient_user_id=eq.' + userId }, () => { void loadRequests(true).catch((e) => console.warn(e)); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_friends' }, () => { void loadFriends().catch((e) => console.warn(e)); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_multiplayer_lobbies' }, () => { void loadLobby().catch((e) => console.warn(e)); })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void channel.track({ user_id: String(userId), player_name: String(playerName || 'Player'), online_at: new Date().toISOString() })
          .then(syncPresence)
          .catch((error) => console.warn('Could not publish multiplayer presence:', error));
        void refreshAll(true);
      }
    });
  window.addEventListener('beforeunload', () => {
    if (channel) void supabase.removeChannel(channel);
    if (matchChannel) void supabase.removeChannel(matchChannel);
  });

  async function endMatch() {
    await stopBattlePresenceHeartbeat(lobby?.id);
    matchStarted = false;
    setJoiningBattle(false);
    stopJoiningPoll();
    if (lobby?.match_type === 'random') {
      const lobbyId = lobby.id;
      const wasReadyGuest = lobby.host_user_id !== userId && lobby.guest_ready === true;
      if (wasReadyGuest) {
        try {
          const data = await withTimeout(
            call('set_ready', { lobby_id: lobbyId, ready: false }),
            3500,
            'The Ready status reset timed out.'
          );
          if (lobby?.id === lobbyId && data.lobby) lobby = data.lobby;
        } catch (error) {
          console.warn('Could not clear random-match Ready state before exit:', error);
        }
      }
      if (lobby?.id === lobbyId) lobby = null;
      void call('leave_lobby', { lobby_id: lobbyId })
        .catch((error) => console.warn('Could not close random 1 vs 1 lobby:', error));
      void ensureMatchChannel();
      renderLobby();
      return;
    }
    try {
      await withTimeout(resetGuestReady(), 3500, 'The Ready status reset timed out.');
    } catch (error) {
      console.warn('Could not reset multiplayer Ready state:', error);
    }
    renderLobby();
  }

  return { sendMatchMessage, endMatch, getLobbyState, leaveLobby, startMatchmaking, cancelMatchmaking, setLobbyBattleMode, setBattlePresence: updateBattlePresence };
}
