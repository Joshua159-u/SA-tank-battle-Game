import { supabase } from './supabaseClient.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
const initials = (value) => String(value || 'P').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'P';

export function initMultiplayer({ userId, playerName } = {}) {
  if (!userId) return;
  const root = document.createElement('div');
  root.id = 'mpRoot';
  root.innerHTML = `
    <div id="mpDock">
      <button id="mpBell" class="mp-dock-btn mp-bell" type="button" title="Notifications" aria-label="Notifications">♧<span class="mp-badge" hidden></span></button>
      <button id="mpPlus" class="mp-dock-btn" type="button" title="Friends and player search" aria-label="Friends and player search">＋</button>
    </div>
    <section id="mpPanel" class="mp-panel" hidden aria-live="polite">
      <header class="mp-panel-head"><b id="mpPanelTitle">Find players</b><button type="button" data-mp-action="close-panel" aria-label="Close">×</button></header>
      <div id="mpPanelBody"></div>
    </section>
    <section id="mpToast" class="mp-toast" hidden aria-live="assertive"></section>
    <section id="mpProfileDock" class="mp-profile-dock" hidden aria-live="polite"></section>
    <div id="mpBattleControls" class="mp-battle-controls" hidden></div>
    <div id="mpLobbyLayer" class="mp-lobby-layer" hidden>
      <section id="mpLobbyCard" class="mp-lobby-card" aria-live="polite"></section>
    </div>`;
  document.body.append(root);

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
    // An incoming lobby invitation stays visible until the player accepts or denies it.
    // Friend-request toasts still fade after five seconds; the request remains in Notifications.
    if (isInvite) {
      toastTimer = null;
    } else {
      toastTimer = setTimeout(() => {
        toast.hidden = true;
        toastRequestId = null;
      }, 5000);
    }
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
          <div class="mp-avatar">${esc(initials(f.player_name))}</div>
          <div class="mp-row-copy"><b>${esc(f.player_name)}</b><span>Friend</span></div>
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
            <div class="mp-avatar">${esc(initials(p.player_name))}</div>
            <div class="mp-row-copy"><b>${esc(p.player_name)}</b><span>${alreadyFriend ? 'Already friends' : 'Player'}</span></div>
            ${alreadyFriend ? '<span class="mp-added">✓ Friend</span>' : '<button type="button" class="mp-invite-btn mp-add-btn" data-mp-action="add-friend" data-id="' + esc(p.user_id) + '">＋ Add</button>'}
          </div>`;
      }).join('')}</div>`;
  }

  function renderLobby() {
    const layer = $('mpLobbyLayer');
    const card = $('mpLobbyCard');
    const profileDock = $('mpProfileDock');
    const battleControls = $('mpBattleControls');

    if (!lobby || lobby.status === 'closed') {
      layer.hidden = true;
      profileDock.hidden = true;
      battleControls.hidden = true;
      document.body.classList.remove('mp-lobby-active');
      return;
    }

    const isHost = lobby.host_user_id === userId;
    const waitingForAccept = lobby.status === 'invited' && isHost;
    const invitePending = lobby.status === 'invited';
    const isStarting = lobby.status === 'starting';
    const guestReady = lobby.guest_ready === true;
    const hostStatus = waitingForAccept ? 'Host · invite pending' : 'Host';
    const guestStatus = guestReady ? 'Ready' : (invitePending ? 'Invite pending' : 'Not ready');
    const statusText = isStarting
      ? 'Map selected: ' + (lobby.map_id || 'Random map') + '. Shared battlefield launch is the next multiplayer step.'
      : waitingForAccept
        ? 'Waiting for ' + lobby.guest_name + ' to accept or deny the invitation.'
        : guestReady
          ? 'The guest is ready. The Host can continue.'
          : 'The other player can press Ready when they are prepared.';

    card.innerHTML = `
      <div class="mp-lobby-top"><div><span class="mp-kicker">MULTIPLAYER</span><h2>Friends Lobby</h2></div><span class="mp-lobby-code">2 PLAYERS</span></div>
      <div class="mp-player-slots">
        <div class="mp-player-card">
          <div class="mp-avatar mp-avatar-large">${esc(initials(lobby.host_name))}</div>
          <div class="mp-player-name">${esc(lobby.host_name)}</div>
          <div class="mp-player-meta"><i class="mp-dot host"></i><span>${esc(hostStatus)}</span></div>
        </div>
        <div class="mp-player-card">
          <div class="mp-avatar mp-avatar-large">${esc(initials(lobby.guest_name))}</div>
          <div class="mp-player-name">${esc(lobby.guest_name)}</div>
          <div class="mp-player-meta"><i class="mp-dot ${guestReady ? 'green' : 'yellow'}"></i><span>${esc(guestStatus)}</span></div>
        </div>
      </div>
      <p class="mp-lobby-status">${esc(statusText)}</p>
      <p class="mp-lobby-footnote">Your profile and Leave button are shown in the bottom-right corner.</p>`;

    const myName = isHost ? lobby.host_name : lobby.guest_name;
    const myRole = isHost ? 'HOST' : 'GUEST';
    const myStatus = isHost
      ? (waitingForAccept ? 'Waiting for acceptance' : 'Host · not Ready')
      : (guestReady ? 'Ready' : 'Not ready');

    profileDock.innerHTML = `
      <div class="mp-profile-head"><span>YOUR PROFILE</span><b>${myRole}</b></div>
      <div class="mp-profile-main">
        <div class="mp-avatar mp-avatar-large">${esc(initials(myName))}</div>
        <div class="mp-profile-copy"><b>${esc(myName)}</b><span>${esc(myStatus)}</span></div>
      </div>
      <button type="button" class="mp-leave-btn" data-mp-action="leave-lobby">Leave Lobby</button>`;

    const actionName = isHost ? 'start-match' : 'ready';
    const actionLabel = isHost ? 'To Battle' : (guestReady ? 'Ready ✓' : 'Ready');
    const actionClass = isHost ? 'mp-to-battle' : ('mp-ready-btn' + (guestReady ? ' is-ready' : ''));
    const actionDisabled = isHost
      ? (!guestReady || waitingForAccept || isStarting)
      : (invitePending || isStarting);
    const caption = waitingForAccept
      ? 'WAITING FOR INVITE ACCEPTANCE'
      : isHost
        ? (guestReady ? 'GUEST READY' : 'WAITING FOR GUEST')
        : (guestReady ? 'YOU ARE READY · CLICK TO CANCEL' : 'MULTIPLAYER LOBBY');

    battleControls.innerHTML = `
      <button type="button" class="${actionClass}" data-mp-action="${actionName}" ${actionDisabled ? 'disabled' : ''}>${actionLabel}</button>
      <div class="mp-battle-caption">${caption}</div>`;

    profileDock.hidden = false;
    battleControls.hidden = false;
    layer.hidden = false;
    document.body.classList.add('mp-lobby-active');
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
    const data = await call('get_lobby');
    const previousId = lobby?.id;
    lobby = data.lobby || null;
    renderLobby();
    if (previousId && !lobby) notify('The lobby has been closed.', 'info');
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
        lobby = data.lobby || null;
        renderLobby();
        $('mpPanel').hidden = true;
        notify('Lobby invitation sent.', 'success');
        return;
      }
      if (action === 'ready') {
        if (!lobby || lobby.host_user_id === userId || lobby.status === 'invited') {
          throw new Error('Only the invited player can press Ready after accepting the invitation.');
        }
        const data = await call('set_ready', { lobby_id: lobby.id, ready: !lobby.guest_ready });
        lobby = data.lobby;
        renderLobby();
        return;
      }
      if (action === 'leave-lobby') {
        await call('leave_lobby', { lobby_id: lobby.id });
        lobby = null;
        renderLobby();
        notify('You left the lobby.', 'info');
        return;
      }
      if (action === 'start-match') {
        if (!lobby || lobby.host_user_id !== userId || lobby.status !== 'ready' || lobby.guest_ready !== true) {
          throw new Error('The Host can continue only after the invited player accepts and presses Ready.');
        }
        notify('The lobby is ready. Shared multiplayer gameplay has not been connected yet.', 'info');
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
  root.addEventListener('click', onClick);
  root.addEventListener('submit', (event) => {
    if (event.target.id !== 'mpSearchForm') return;
    event.preventDefault();
    void searchPlayers($('mpSearchInput')?.value || '');
  });

  void refreshAll(false);
  channel = supabase.channel('social-' + userId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_social_requests', filter: 'recipient_user_id=eq.' + userId }, () => { void loadRequests(true).catch((e) => console.warn(e)); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_friends' }, () => { void loadFriends().catch((e) => console.warn(e)); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_multiplayer_lobbies' }, () => { void loadLobby().catch((e) => console.warn(e)); })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') void refreshAll(true);
    });
  window.addEventListener('beforeunload', () => {
    if (channel) void supabase.removeChannel(channel);
  });
}
