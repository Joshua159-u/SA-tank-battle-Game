import { supabase } from './supabaseClient.js';
import { getOrCreatePlayerGameProfiles, flushCloudProfileSave } from './cloud.js';

const INTERNAL_LOGIN_DOMAIN = '@login.sa-tank-battle.invalid';

async function loginEmailForUsername(username) {
  const normalized = String(username || '').trim().toLowerCase();
  const source = new TextEncoder().encode('sa-tank-battle-login-v1:' + normalized);
  const digest = await crypto.subtle.digest('SHA-256', source);
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'p' + hex.slice(0, 48) + INTERNAL_LOGIN_DOMAIN;
}


async function showRecoveryCodes(codes) {
  if (!Array.isArray(codes) || !codes.length) return;
  return new Promise((resolve) => {
    const style = document.createElement('style');
    style.textContent =
      '#recoveryCodesOverlay{position:fixed;inset:0;z-index:32000;display:grid;place-items:center;padding:20px;background:rgba(3,8,12,.94);color:#edf3f2;font-family:Arial,sans-serif}' +
      '#recoveryCodesOverlay *{box-sizing:border-box}' +
      '#recoveryCodesOverlay .rc-card{width:min(560px,100%);max-height:calc(100vh - 40px);overflow:auto;padding:26px;border:1px solid rgba(209,180,119,.55);border-radius:14px;background:#142128;box-shadow:0 22px 70px rgba(0,0,0,.6)}' +
      '#recoveryCodesOverlay h2{margin:0 0 10px;font-size:22px;color:#f2d79f}' +
      '#recoveryCodesOverlay p{color:#bfceca;font-size:13px;line-height:1.55}' +
      '#recoveryCodesOverlay pre{padding:15px;border:1px solid #53666c;border-radius:8px;background:#081219;color:#fff;font:700 14px/2 monospace;white-space:pre-wrap;user-select:all}' +
      '#recoveryCodesOverlay button{width:100%;margin-top:10px;padding:11px;border:1px solid #d2b87e;border-radius:8px;background:#b99a63;color:#101820;font-weight:800;cursor:pointer}' +
      '#recoveryCodesOverlay button:disabled{opacity:.5;cursor:not-allowed}' +
      '#recoveryCodesOverlay label{display:flex;gap:9px;align-items:flex-start;margin-top:15px;color:#d2ddda;font-size:13px;line-height:1.45}';
    const overlay = document.createElement('div');
    overlay.id = 'recoveryCodesOverlay';
    const card = document.createElement('section');
    card.className = 'rc-card';
    const heading = document.createElement('h2');
    heading.textContent = 'Save your recovery codes';
    const message = document.createElement('p');
    message.textContent = 'These codes are shown only now. Each code can reset your password once. Keep them somewhere private and safe. Do not share them with anyone.';
    const codeList = document.createElement('pre');
    codeList.textContent = codes.join('\n');
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy recovery codes';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(codes.join('\n'));
        copy.textContent = 'Copied';
      } catch (_) {
        copy.textContent = 'Select the codes above and copy them';
      }
    });
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    const labelText = document.createElement('span');
    labelText.textContent = 'I have saved these recovery codes somewhere safe.';
    label.append(check, labelText);
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = 'Continue';
    done.disabled = true;
    check.addEventListener('change', () => { done.disabled = !check.checked; });
    done.addEventListener('click', () => {
      overlay.remove();
      style.remove();
      resolve();
    });
    card.append(heading, message, codeList, copy, label, done);
    overlay.append(card);
    document.head.append(style);
    document.body.append(overlay);
  });
}

async function invokePlayerAuth(payload) {
  const { data, error } = await supabase.functions.invoke('player-auth', { body: payload });
  if (error) {
    let message = error.message || 'The account request could not be completed.';
    try {
      const detail = await error.context?.json();
      if (detail?.error) message = detail.error;
    } catch (_) {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data || {};
}

async function migrateLegacyUser(user, requestedName = '') {
  if (!user?.email || user.email.toLowerCase().endsWith(INTERNAL_LOGIN_DOMAIN)) return user;
  try {
    await invokePlayerAuth({ action: 'migrate_legacy', username: requestedName });
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session?.user) return data.session.user;
    const refreshed = await supabase.auth.getUser();
    return refreshed.data?.user || user;
  } catch (error) {
    console.warn('Could not migrate the legacy login yet:', error.message);
    throw error;
  }
}

async function activateUser(signedInUser, requestedName = '') {
  const user = await migrateLegacyUser(signedInUser, requestedName);
  const { data: account, error: accountError } = await supabase
    .from('player_accounts')
    .select('username')
    .eq('user_id', user.id)
    .maybeSingle();

  if (accountError) throw accountError;
  if (!account) throw new Error('This login is not linked to a SA Tank Battle player account. Contact the project owner.');

  const recovery = await invokePlayerAuth({ action: 'ensure_recovery_codes' });
  if (Array.isArray(recovery.recoveryCodes) && recovery.recoveryCodes.length) {
    await showRecoveryCodes(recovery.recoveryCodes);
  }

  const profiles = await getOrCreatePlayerGameProfiles(user, account.username);
  const profile = profiles.find((item) =>
    String(item.player_name || '').trim().toLowerCase() === account.username.toLowerCase()
  ) || profiles[0];

  if (!profile) throw new Error('The saved player data could not be opened. Please try again.');
  return {
    id: profile.id,
    userId: user.id,
    displayName: profile.player_name || account.username || 'Commander',
    gameState: profile.game_state && typeof profile.game_state === 'object' ? profile.game_state : {}
  };
}

const ACCOUNT_SESSION_TIMEOUT_MS = 12000;
const ACCOUNT_PROFILE_TIMEOUT_MS = 18000;

function withAccountTimeout(task, timeoutMs, message) {
  let timer = null;
  return Promise.race([
    Promise.resolve(task),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    })
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function isTemporaryAccountConnectionError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return /timed?\s*out|timeout|network|fetch|connection|load failed|temporarily unavailable|failed to send a request/.test(message);
}

export async function openAccountSession() {
  let session = null;
  try {
    const { data, error } = await withAccountTimeout(
      supabase.auth.getSession(),
      ACCOUNT_SESSION_TIMEOUT_MS,
      'Checking the saved account took too long. Check your internet connection and try again.'
    );
    if (error) throw error;
    session = data.session || null;
  } catch (error) {
    console.error('Could not restore the Supabase session:', error);
    return accountGate(error.message || 'Could not connect to your saved account. Check your internet connection and try again.');
  }

  if (session?.user) {
    try {
      return await withAccountTimeout(
        activateUser(session.user),
        ACCOUNT_PROFILE_TIMEOUT_MS,
        'Loading the saved player profile took too long. Check your internet connection, then log in again.'
      );
    } catch (accountError) {
      console.error('Could not open the saved player account:', accountError);
      // Keep the existing session on temporary network failures. Signing out here
      // could lock the player out even though their saved account is still valid.
      if (!isTemporaryAccountConnectionError(accountError)) {
        try { await supabase.auth.signOut(); } catch (signOutError) {
          console.warn('Could not clear the invalid account session:', signOutError);
        }
      }
      return accountGate(accountError.message || 'Could not open this player account.');
    }
  }

  return accountGate();
}

export async function logoutToAccountScreen() {
  const saved = await flushCloudProfileSave();
  if (!saved) {
    alert('The latest cloud save could not be confirmed. Check your connection and try again before logging out.');
    return;
  }
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error('Sign out failed:', error);
    alert('Could not log out. Please try again.');
    return;
  }
  location.reload();
}

function accountGate(initialMessage = '') {
  return new Promise((resolve) => {
    const style = document.createElement('style');
    style.textContent =
      '#accountGate{position:fixed;inset:0;z-index:30000;display:grid;place-items:center;padding:22px;background:radial-gradient(ellipse at 50% 0%,rgba(47,91,105,.38),transparent 58%),linear-gradient(145deg,#070d12,#101b23 58%,#080d12);color:#edf3f2;font-family:Arial,sans-serif}' +
      '#accountGate *{box-sizing:border-box}' +
      '#accountGate .ag-card{width:min(440px,100%);max-height:calc(100vh - 44px);overflow:auto;padding:28px;border:1px solid rgba(173,197,194,.28);border-radius:16px;background:linear-gradient(160deg,rgba(30,46,53,.98),rgba(13,21,27,.98));box-shadow:0 24px 80px rgba(0,0,0,.55)}' +
      '#accountGate .ag-kicker{color:#9eb8b4;font-size:10px;font-weight:800;letter-spacing:2px;text-transform:uppercase}' +
      '#accountGate h1{margin:9px 0 5px;font-size:25px;letter-spacing:.3px}' +
      '#accountGate .ag-sub{margin:0 0 22px;color:#aab9b8;font-size:13px;line-height:1.5}' +
      '#accountGate .ag-tabs{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:18px}' +
      '#accountGate button{font:inherit;cursor:pointer}' +
      '#accountGate .ag-tab{padding:10px;border:1px solid #41545a;border-radius:8px;background:#18272e;color:#b9c9c7;font-weight:700}' +
      '#accountGate .ag-tab[aria-selected=true]{border-color:#c5a66b;background:#34332b;color:#f2d79f}' +
      '#accountGate label{display:block;margin:13px 0 6px;color:#c8d4d1;font-size:12px;font-weight:700}' +
      '#accountGate input{width:100%;margin-top:7px;padding:12px;border:1px solid #53666c;border-radius:8px;outline:none;background:#0b141a;color:#fff;font-size:15px}' +
      '#accountGate input:focus{border-color:#d1b477;box-shadow:0 0 0 2px rgba(209,180,119,.15)}' +
      '#accountGate .ag-submit{width:100%;margin-top:19px;padding:12px;border:1px solid #d2b87e;border-radius:8px;background:linear-gradient(#d4bd86,#aa8953);color:#111820;font-weight:900}' +
      '#accountGate .ag-submit:disabled,#accountGate .ag-secondary:disabled{opacity:.65;cursor:wait}' +
      '#accountGate .ag-secondary{width:100%;margin-top:9px;padding:10px;border:1px solid #53666c;border-radius:8px;background:#18272e;color:#c4d0ce;font-weight:700}' +
      '#accountGate .ag-error{min-height:18px;margin-top:12px;color:#ffaaa1;font-size:12px;line-height:1.4}' +
      '#accountGate .ag-success{color:#9fe0b3}' +
      '#accountGate .ag-note{margin:18px 0 0;padding-top:14px;border-top:1px solid rgba(170,190,187,.18);color:#9eadaa;font-size:11px;line-height:1.5}' +
      '#accountGate [hidden]{display:none!important}' +
      '@media(max-width:480px){#accountGate .ag-card{padding:22px}#accountGate h1{font-size:22px}}';

    const root = document.createElement('div');
    root.id = 'accountGate';
    root.innerHTML =
      '<section class="ag-card" aria-labelledby="agTitle">' +
      '<div class="ag-kicker">South African Forces · Player Access</div>' +
      '<h1 id="agTitle">SA Tank Battle</h1>' +
      '<p class="ag-sub">Create an account using only a player name and password. Your saved game progress stays linked to your account.</p>' +
      '<div class="ag-tabs" id="agTabs" role="tablist" aria-label="Account actions">' +
      '<button class="ag-tab" id="agLoginTab" type="button" role="tab">Log In</button>' +
      '<button class="ag-tab" id="agCreateTab" type="button" role="tab">Create Account</button>' +
      '</div>' +
      '<form id="agForm" novalidate>' +
      '<label id="agNameLabel">Player name<input id="agUsername" name="username" maxlength="254" autocomplete="username" autocapitalize="none" placeholder="Your player name" required></label>' +

      '<label id="agPasswordLabel">Password<input id="agPassword" name="password" type="password" maxlength="72" autocomplete="current-password" placeholder="Enter your password" required></label>' +
      '<label id="agConfirmLabel" hidden>Confirm password<input id="agConfirm" name="confirm" type="password" maxlength="72" autocomplete="new-password" placeholder="Enter the password again"></label>' +
      '<label id="agRecoveryCodeLabel" hidden>Recovery code<input id="agRecoveryCode" name="recoveryCode" maxlength="44" autocomplete="off" autocapitalize="characters" placeholder="Paste one recovery code"></label>' +
      '<label id="agNewPasswordLabel" hidden>New password<input id="agNewPassword" name="newPassword" type="password" maxlength="72" autocomplete="new-password" placeholder="Choose a new password"></label>' +
      '<label id="agNewConfirmLabel" hidden>Confirm new password<input id="agNewConfirm" name="newConfirm" type="password" maxlength="72" autocomplete="new-password" placeholder="Enter the new password again"></label>' +
      '<div class="ag-error" id="agError" role="alert" aria-live="polite"></div>' +
      '<button class="ag-submit" id="agSubmit" type="submit">Log In</button>' +
      '</form>' +
      '<button class="ag-secondary" id="agLegacyCancel" type="button" hidden>Cancel account linking</button>' +
      '<button class="ag-secondary" id="agForgot" type="button">Forgot password?</button>' +
      '<p class="ag-note" id="agNote">Log in using your player name and password. Save your recovery codes: each code can be used once if you forget your password. Never share your password or recovery codes.</p>' +
      '</section>';
    document.head.append(style);
    document.body.append(root);

    const $ = (id) => root.querySelector('#' + id);
    let mode = 'login';
    let pendingLegacyUser = null;
    const error = $('agError');
    const finishLogin = (account) => {
      root.remove();
      style.remove();
      resolve(account);
    };
    const submitText = () => mode === 'create'
      ? 'Create Account'
      : mode === 'recover'
        ? 'Reset Password'
        : mode === 'legacy-link'
          ? 'Link Player Name'
          : 'Log In';

    const setMessage = (message, success = false) => {
      error.textContent = message || '';
      error.classList.toggle('ag-success', !!success);
    };

    const setMode = (next) => {
      mode = next;
      const isLinking = mode === 'legacy-link';
      const isRecovering = mode === 'recover';
      $('agTabs').hidden = isLinking || isRecovering;
      $('agLoginTab').setAttribute('aria-selected', String(mode === 'login'));
      $('agCreateTab').setAttribute('aria-selected', String(mode === 'create'));
      $('agLoginTab').setAttribute('aria-pressed', String(mode === 'login'));
      $('agCreateTab').setAttribute('aria-pressed', String(mode === 'create'));
      $('agNameLabel').childNodes[0].nodeValue = isLinking ? 'Choose player name' : 'Player name';
      $('agNameLabel').hidden = false;
      $('agConfirmLabel').hidden = mode !== 'create';
      $('agRecoveryCodeLabel').hidden = !isRecovering;
      $('agNewPasswordLabel').hidden = !isRecovering;
      $('agNewConfirmLabel').hidden = !isRecovering;
      $('agPasswordLabel').hidden = isLinking || isRecovering;
      $('agPassword').autocomplete = mode === 'create' ? 'new-password' : 'current-password';
      $('agUsername').maxLength = mode === 'login' ? 254 : 24;
      $('agUsername').placeholder = isLinking
        ? 'Choose a unique player name'
        : mode === 'create' ? 'Choose a unique player name' : 'Your player name';
      $('agSubmit').textContent = submitText();
      $('agLegacyCancel').hidden = !isLinking;
      $('agForgot').hidden = mode !== 'login' && !isRecovering;
      $('agForgot').textContent = isRecovering ? 'Back to Log In' : 'Use recovery code';
      $('agNote').textContent = isLinking
        ? 'This older account is being linked to a player name. After linking, use the player name you choose and the same password to log in.'
        : isRecovering
          ? 'Enter one unused recovery code saved when the account was created or last recovered. A successful reset gives you a fresh set of codes.'
          : 'Log in using your player name and password. Save your recovery codes: each code can be used once if you forget your password. Never share your password or recovery codes.';
      setMessage('');
    };

    $('agLoginTab').addEventListener('click', () => setMode('login'));
    $('agCreateTab').addEventListener('click', () => setMode('create'));
    $('agLegacyCancel').addEventListener('click', async () => {
      await supabase.auth.signOut();
      pendingLegacyUser = null;
      $('agUsername').value = '';
      $('agPassword').value = '';
      setMode('login');
      $('agUsername').focus();
    });

    $('agForgot').addEventListener('click', () => {
      if (mode === 'recover') {
        setMode('login');
        $('agRecoveryCode').value = '';
        $('agNewPassword').value = '';
        $('agNewConfirm').value = '';
        $('agUsername').focus();
      } else {
        setMode('recover');
        $('agRecoveryCode').focus();
      }
    });

    $('agForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const username = $('agUsername').value.trim();
      const password = mode === 'recover' ? $('agNewPassword').value : $('agPassword').value;
      const confirm = mode === 'recover' ? $('agNewConfirm').value : $('agConfirm').value;
      const recoveryCode = $('agRecoveryCode').value.trim();
      const submit = $('agSubmit');
      setMessage('');

      if (mode === 'legacy-link') {
        if (!/^[a-zA-Z0-9 _-]{3,24}$/.test(username)) {
          setMessage('Player names must be 3–24 characters and use letters, numbers, spaces, _ or -.');
          return;
        }
        if (!pendingLegacyUser) {
          setMode('login');
          setMessage('Your old email session expired. Sign in with that email and password again.');
          return;
        }
        submit.disabled = true;
        submit.textContent = 'Linking…';
        try {
          const account = await activateUser(pendingLegacyUser, username);
          finishLogin(account);
          return;
        } catch (err) {
          console.error('Legacy player account linking failed:', err);
          setMessage(err?.message || 'Could not link this account. Check the player name and try again.');
        } finally {
          submit.disabled = false;
          submit.textContent = submitText();
        }
        return;
      }

      const isLegacyEmailLogin = mode === 'login' && username.includes('@');
      if ((mode === 'create' || mode === 'recover') && !/^[a-zA-Z0-9 _-]{3,24}$/.test(username)) {
        setMessage('Player names must be 3–24 characters and use letters, numbers, spaces, _ or -.');
        return;
      }
      if (isLegacyEmailLogin && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
        setMessage('Enter your player name. To move an old account, enter its old email address here once.');
        return;
      }
      if (password.length < 8 || password.length > 72) {
        setMessage('Use a password between 8 and 72 characters.');
        return;
      }

      submit.disabled = true;
      submit.textContent = mode === 'create' ? 'Creating…' : 'Checking…';
      try {
        if (mode === 'create') {
          if (password !== confirm) {
            setMessage('The passwords do not match.');
            return;
          }
          const data = await invokePlayerAuth({ action: 'register', username, password });
          await showRecoveryCodes(data.recoveryCodes || []);
          setMode('login');
          $('agUsername').value = username;
          $('agPassword').value = '';
          $('agConfirm').value = '';
          setMessage(data.message || 'Account created. Log in using your player name and password.', true);
          return;
        }

        if (mode === 'recover') {
          if (!recoveryCode) {
            setMessage('Enter one of your recovery codes.');
            return;
          }
          if (password !== confirm) {
            setMessage('The new passwords do not match.');
            return;
          }
          const data = await invokePlayerAuth({
            action: 'recover_password',
            username,
            recoveryCode,
            password
          });
          await showRecoveryCodes(data.recoveryCodes || []);
          setMode('login');
          $('agUsername').value = username;
          $('agPassword').value = '';
          $('agRecoveryCode').value = '';
          $('agNewPassword').value = '';
          $('agNewConfirm').value = '';
          setMessage(data.message || 'Password updated. Log in using your new password.', true);
          return;
        }

        let signedIn;
        let legacyPlayerName = '';
        if (username.includes('@')) {
          const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: username.toLowerCase(), password });
          if (signInError) throw new Error('Could not log in with that old email and password. Check the details and try again.');
          signedIn = data.user;

          const { data: linkedAccount, error: linkError } = await supabase
            .from('player_accounts').select('user_id').eq('user_id', signedIn.id).maybeSingle();
          if (linkError) throw linkError;
          if (!linkedAccount) {
            pendingLegacyUser = signedIn;
            setMode('legacy-link');
            $('agUsername').value = '';
            setMessage('Your Outlook login was accepted. Choose a player name to finish linking this existing account.', true);
            $('agUsername').focus();
            return;
          }
        } else {
          const syntheticEmail = await loginEmailForUsername(username);
          const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: syntheticEmail, password });
          if (signInError) throw new Error('Incorrect player name or password. Older accounts that have not yet been linked may need their original sign-in address once.');
          signedIn = data.user;
        }

        const account = await activateUser(signedIn, legacyPlayerName);
        root.remove();
        style.remove();
        resolve(account);
        return;
      } catch (err) {
        console.error('Account sign-in failed:', err);
        setMessage(err?.message || 'Could not open this account. Check your details and internet connection.');
      } finally {
        submit.disabled = false;
        submit.textContent = submitText();
      }
    });

    setMode('login');
    if (initialMessage) setMessage(initialMessage);
    setTimeout(() => $('agUsername').focus(), 40);
  });
}
