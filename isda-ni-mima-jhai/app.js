/* ==========================================================================
   Isda ni Mima Jhai — Vanilla JS SPA State, Persistence & UI Logic
   No backend, no database — full state persisted in localStorage
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'imj_spa_state_v1';
  const THEME_KEY = 'imj_theme_v1';
  const AUTH_SESSION_KEY = 'imj_auth_session_v1';
  const USERS_KEY = 'imj_users_v1';
  const PENDING_REF_KEY = 'imj_pending_ref_v1';
  const DAILY_RATE = 0.25; // Flat 25% daily earnings rate
  const REFERRAL_COMMISSION_RATE = 0.10; // 10% referral commission rate
  const CASHIN_MIN = 300;
  const CASHIN_MAX = 5000;
  const WITHDRAW_MIN = 100;
  const MAX_PAYOUT_WALLET_CHANGES_PER_DAY = 2;

  // Default Demo Login Credentials (client-side prototype only)
  const DEFAULT_CREDENTIALS = {
    username: 'mimajhai',
    password: 'isda2026',
    displayName: 'Mima Jhai',
    referralCode: 'IMJ-F8T7HW',
    role: 'user'
  };

  const DEFAULT_ADMIN_CREDENTIALS = {
    username: 'admin',
    password: 'admin2026',
    displayName: 'Mima Admin',
    referralCode: 'IMJ-ADMIN1',
    role: 'admin'
  };

  // Exact Product Catalog per specification
  const PRODUCTS = [
    {
      id: 'bangus',
      name: 'Fresh Bangus (Milkfish)',
      price: 300,
      dailyRate: DAILY_RATE,
      dailyEarning: 75,
      description: 'Cleaned, descaled, and gutted',
      image: 'assets/bangus.jpg'
    },
    {
      id: 'tilapia',
      name: 'Fresh Tilapia',
      price: 500,
      dailyRate: DAILY_RATE,
      dailyEarning: 125,
      description: 'Live-caught, medium to large size',
      image: 'assets/tilapia.jpg'
    },
    {
      id: 'galunggong',
      name: 'Galunggong (Round Scad)',
      price: 800,
      dailyRate: DAILY_RATE,
      dailyEarning: 200,
      description: 'Fresh catch, ideal for frying',
      image: 'assets/galunggong.jpg'
    },
    {
      id: 'tuna',
      name: 'Tuna Belly / Panga',
      price: 1500,
      dailyRate: DAILY_RATE,
      dailyEarning: 375,
      description: 'Fresh cut, ready for grilling or sinigang',
      image: 'assets/tuna.jpg'
    },
    {
      id: 'suahe',
      name: 'Suahe (Fresh Shrimp)',
      price: 3000,
      dailyRate: DAILY_RATE,
      dailyEarning: 750,
      description: 'Sweet, firm, medium-sized',
      image: 'assets/suahe.jpg'
    }
  ];

  // Fallback SVG data URI in case an image asset fails to load
  const FALLBACK_IMG =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0b6e72"/><stop offset="100%" stop-color="#14919b"/></linearGradient></defs>
        <rect width="400" height="300" fill="url(#g)"/>
        <path d="M95 150C138 92 206 76 268 106L325 78V222L268 194C206 224 138 208 95 150Z" fill="#ffffff" fill-opacity="0.22" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>
        <circle cx="158" cy="136" r="9" fill="#ffffff"/>
      </svg>`
    );

  // Formatters
  const numFormatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function roundMoney(val) {
    return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
  }

  function formatPHP(amount) {
    const n = roundMoney(amount || 0);
    const abs = numFormatter.format(Math.abs(n));
    return n < 0 ? `-₱${abs}` : `₱${abs}`;
  }

  function formatDateTime(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  }

  function formatShortDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      return iso;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizePhMobile(raw) {
    return String(raw || '').replace(/[\s\-()]/g, '');
  }

  function isValidPhMobile(raw) {
    const cleaned = normalizePhMobile(raw);
    return /^(09\d{9}|\+?639\d{9})$/.test(cleaned);
  }

  function formatDisplayMobile(raw) {
    const cleaned = normalizePhMobile(raw);
    if (/^\+639\d{9}$/.test(cleaned)) return cleaned;
    if (/^639\d{9}$/.test(cleaned)) return `+${cleaned}`;
    if (/^09\d{9}$/.test(cleaned)) {
      return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 7)} ${cleaned.slice(7)}`;
    }
    return raw;
  }

  function getProductById(id) {
    return PRODUCTS.find((p) => p.id === id) || null;
  }

  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function createDefaultPayoutWallet() {
    return {
      provider: '',
      number: '',
      updatedAt: null,
      changesDate: '',
      changesCount: 0
    };
  }

  function getPayoutWalletMeta(targetState = state) {
    const pw = {
      ...createDefaultPayoutWallet(),
      ...(targetState?.payoutWallet || {})
    };
    const isConfigured = Boolean(pw.provider && pw.number);
    const todayKey = getLocalDateKey();
    const usedToday = pw.changesDate === todayKey ? Number(pw.changesCount || 0) : 0;
    const remaining = Math.max(0, MAX_PAYOUT_WALLET_CHANGES_PER_DAY - usedToday);
    return {
      ...pw,
      isConfigured,
      todayKey,
      changesUsedToday: usedToday,
      changesRemaining: remaining,
      canChange: !isConfigured || remaining > 0
    };
  }

  // Default Clean State
  function createDefaultState() {
    return {
      cart: [], // [{ productId, qty }]
      walletBalance: 0,
      totalDaysSimulated: 0,
      nextOrderNumber: 1001,
      nextWithdrawNumber: 2001,
      nextCashinNumber: 3001,
      payoutWallet: createDefaultPayoutWallet(),
      activeProducts: [], // [{ lotId, orderId, productId, name, image, unitPrice, dailyEarning, qty, purchasedAt, daysCredited, accumulatedEarnings }]
      orders: [], // [{ orderId, customerName, contactNumber, paymentMethod, items, totalPrice, combinedDaily, createdAt }]
      transactions: [] // [{ id, type: 'cashin'|'purchase'|'earning'|'referral'|'withdrawal'|'refund', refId, title, subtitle, amount, balanceImpact: 'credit'|'debit'|'external', status?, timestamp }]
    };
  }

  // ==================== REFERRAL & MULTI-USER STORAGE ====================
  function generateReferralCode(existingUsers = []) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    let attempts = 0;
    do {
      let suffix = '';
      for (let i = 0; i < 6; i += 1) {
        suffix += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      code = `IMJ-${suffix}`;
      attempts += 1;
    } while (
      attempts < 50 &&
      existingUsers.some((u) => u.referralCode === code)
    );
    return code;
  }

  function buildInviteLink(referralCode) {
    const base = window.location.origin + window.location.pathname;
    return `${base}?ref=${encodeURIComponent(referralCode)}`;
  }

  function normalizeRefCode(raw) {
    return String(raw || '').trim().toUpperCase();
  }

  function getPendingRefCode() {
    try {
      return normalizeRefCode(
        sessionStorage.getItem(PENDING_REF_KEY) || localStorage.getItem(PENDING_REF_KEY) || ''
      );
    } catch {
      return '';
    }
  }

  function setPendingRefCode(code) {
    const normalized = normalizeRefCode(code);
    if (!normalized) return;
    try {
      sessionStorage.setItem(PENDING_REF_KEY, normalized);
      localStorage.setItem(PENDING_REF_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }

  function clearPendingRefCode() {
    try {
      sessionStorage.removeItem(PENDING_REF_KEY);
      localStorage.removeItem(PENDING_REF_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function capturePendingRefFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const refParam = params.get('ref');
      if (refParam && refParam.trim()) {
        setPendingRefCode(refParam);
      }
    } catch {
      // ignore URL errors
    }
  }

  function createUserRecord({ username, password, displayName, referredBy = null, role = 'user', existingUsers = [], initialState = null }) {
    return {
      username: username.trim().toLowerCase(),
      displayName: displayName.trim(),
      password,
      role: role === 'admin' ? 'admin' : 'user',
      referralCode: generateReferralCode(existingUsers),
      referredBy: referredBy ? normalizeRefCode(referredBy) : null,
      invitedUsers: [], // [{ username, displayName, joinedAt, totalPurchases, totalCommissionEarned }]
      totalReferralEarnings: 0,
      createdAt: new Date().toISOString(),
      state: initialState ? normalizeState(initialState) : createDefaultState()
    };
  }

  function normalizeState(raw) {
    return {
      ...createDefaultState(),
      ...(raw || {}),
      payoutWallet: {
        ...createDefaultPayoutWallet(),
        ...(raw?.payoutWallet || {})
      },
      cart: Array.isArray(raw?.cart) ? raw.cart : [],
      activeProducts: Array.isArray(raw?.activeProducts) ? raw.activeProducts : [],
      orders: Array.isArray(raw?.orders) ? raw.orders : [],
      transactions: Array.isArray(raw?.transactions) ? raw.transactions : []
    };
  }

  function loadUsers() {
    let users = [];
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) users = parsed;
      }
    } catch {
      users = [];
    }

    // Ensure default demo account exists (migrating any legacy single-user state)
    let defaultUser = users.find(
      (u) => u.username.toLowerCase() === DEFAULT_CREDENTIALS.username.toLowerCase()
    );

    if (!defaultUser) {
      let legacyState = null;
      try {
        const legacyRaw = localStorage.getItem(STORAGE_KEY);
        if (legacyRaw) legacyState = JSON.parse(legacyRaw);
      } catch {
        legacyState = null;
      }

      defaultUser = createUserRecord({
        username: DEFAULT_CREDENTIALS.username,
        password: DEFAULT_CREDENTIALS.password,
        displayName: DEFAULT_CREDENTIALS.displayName,
        role: DEFAULT_CREDENTIALS.role,
        existingUsers: users,
        initialState: legacyState
      });
      defaultUser.referralCode = DEFAULT_CREDENTIALS.referralCode;
      users.unshift(defaultUser);
      saveUsers(users);
    } else if (defaultUser.referralCode !== DEFAULT_CREDENTIALS.referralCode) {
      defaultUser.referralCode = DEFAULT_CREDENTIALS.referralCode;
      saveUsers(users);
    }

    // Ensure default demo admin account exists
    let adminUser = users.find(
      (u) => u.username.toLowerCase() === DEFAULT_ADMIN_CREDENTIALS.username.toLowerCase()
    );
    if (!adminUser) {
      adminUser = createUserRecord({
        username: DEFAULT_ADMIN_CREDENTIALS.username,
        password: DEFAULT_ADMIN_CREDENTIALS.password,
        displayName: DEFAULT_ADMIN_CREDENTIALS.displayName,
        role: DEFAULT_ADMIN_CREDENTIALS.role,
        existingUsers: users
      });
      adminUser.referralCode = DEFAULT_ADMIN_CREDENTIALS.referralCode;
      users.push(adminUser);
      saveUsers(users);
    } else if (adminUser.role !== 'admin') {
      adminUser.role = 'admin';
      saveUsers(users);
    }

    // Ensure every user has referral & role fields
    let changed = false;
    users.forEach((u) => {
      if (!u.role) {
        u.role = u.username.toLowerCase() === DEFAULT_ADMIN_CREDENTIALS.username ? 'admin' : 'user';
        changed = true;
      }
      if (!u.referralCode) {
        u.referralCode = generateReferralCode(users);
        changed = true;
      }
      if (!Array.isArray(u.invitedUsers)) {
        u.invitedUsers = [];
        changed = true;
      }
      if (typeof u.totalReferralEarnings !== 'number') {
        u.totalReferralEarnings = 0;
        changed = true;
      }
      u.state = normalizeState(u.state);
    });
    if (changed) saveUsers(users);

    return users;
  }

  function saveUsers(list) {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(list));
    } catch {
      showToast('Storage Full', 'Could not save user data to localStorage.', 'error');
    }
  }

  function getUserByUsername(username) {
    if (!username) return null;
    const key = username.trim().toLowerCase();
    return users.find((u) => u.username.toLowerCase() === key) || null;
  }

  function getUserByReferralCode(code) {
    const normalized = normalizeRefCode(code);
    if (!normalized) return null;
    return users.find((u) => normalizeRefCode(u.referralCode) === normalized) || null;
  }

  function getCurrentUser() {
    const session = getActiveSession();
    if (!session || !session.username) return null;
    return getUserByUsername(session.username);
  }

  function isCurrentUserAdmin() {
    const user = getCurrentUser();
    return Boolean(user && user.role === 'admin');
  }

  // Safe localStorage Load/Save (scoped to currently signed-in user)
  function loadState() {
    const user = getCurrentUser();
    if (user) {
      return normalizeState(user.state);
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      return normalizeState(JSON.parse(raw));
    } catch {
      return createDefaultState();
    }
  }

  function saveState() {
    const user = getCurrentUser();
    if (user) {
      user.state = normalizeState(state);
      saveUsers(users);
      if (user.username === DEFAULT_CREDENTIALS.username) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
          // ignore
        }
      }
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('Storage Full', 'Could not save changes to localStorage.', 'error');
    }
  }

  // Runtime App State
  let users = loadUsers();
  let state = loadState();
  let activeTab = 'shop';
  let authMode = 'login';
  let txFilter = 'all';
  let txSortNewest = true;
  let adminFilter = 'pending';
  let adminSearchQuery = '';
  const shopQuantities = Object.fromEntries(PRODUCTS.map((p) => [p.id, 1]));

  // DOM Cache
  const els = {
    // Auth & Shell
    loginScreen: document.getElementById('loginScreen'),
    appShell: document.getElementById('appShell'),
    authSubtitle: document.getElementById('authSubtitle'),
    showLoginTabBtn: document.getElementById('showLoginTabBtn'),
    showRegisterTabBtn: document.getElementById('showRegisterTabBtn'),
    pendingRefBanner: document.getElementById('pendingRefBanner'),
    pendingRefCodeLabel: document.getElementById('pendingRefCodeLabel'),
    loginForm: document.getElementById('loginForm'),
    loginUsername: document.getElementById('loginUsername'),
    loginPassword: document.getElementById('loginPassword'),
    loginRemember: document.getElementById('loginRemember'),
    togglePasswordBtn: document.getElementById('togglePasswordBtn'),
    fillDemoCredsBtn: document.getElementById('fillDemoCredsBtn'),
    fillAdminCredsBtn: document.getElementById('fillAdminCredsBtn'),
    errorLoginUsername: document.getElementById('errorLoginUsername'),
    errorLoginPassword: document.getElementById('errorLoginPassword'),
    registerForm: document.getElementById('registerForm'),
    regFullName: document.getElementById('regFullName'),
    regUsername: document.getElementById('regUsername'),
    regPassword: document.getElementById('regPassword'),
    regReferralCode: document.getElementById('regReferralCode'),
    toggleRegPasswordBtn: document.getElementById('toggleRegPasswordBtn'),
    errorRegFullName: document.getElementById('errorRegFullName'),
    errorRegUsername: document.getElementById('errorRegUsername'),
    errorRegPassword: document.getElementById('errorRegPassword'),
    errorRegReferralCode: document.getElementById('errorRegReferralCode'),
    logoutBtn: document.getElementById('logoutBtn'),

    // Refer & Earn
    referRateBadge: document.getElementById('referRateBadge'),
    referCodeDisplay: document.getElementById('referCodeDisplay'),
    inviteLinkInput: document.getElementById('inviteLinkInput'),
    copyInviteLinkBtn: document.getElementById('copyInviteLinkBtn'),
    referTotalInvited: document.getElementById('referTotalInvited'),
    referTotalEarned: document.getElementById('referTotalEarned'),
    referRateDisplay: document.getElementById('referRateDisplay'),
    referCountChip: document.getElementById('referCountChip'),
    referEmptyState: document.getElementById('referEmptyState'),
    referTableWrap: document.getElementById('referTableWrap'),
    referTableBody: document.getElementById('referTableBody'),

    themeToggleBtns: document.querySelectorAll('[data-theme-toggle]'),
    brandHomeBtn: document.getElementById('brandHomeBtn'),
    headerWalletPill: document.getElementById('headerWalletPill'),
    headerWalletBalance: document.getElementById('headerWalletBalance'),
    navCartBadge: document.getElementById('navCartBadge'),
    navProductsBadge: document.getElementById('navProductsBadge'),
    navAdminTab: document.getElementById('navAdminTab'),
    navAdminBadge: document.getElementById('navAdminBadge'),
    mobileCartBadge: document.getElementById('mobileCartBadge'),
    mobileProductsBadge: document.getElementById('mobileProductsBadge'),
    mobileAdminTab: document.getElementById('mobileAdminTab'),
    mobileAdminBadge: document.getElementById('mobileAdminBadge'),
    allNavTabs: document.querySelectorAll('[data-tab]'),
    allTabPanels: document.querySelectorAll('[data-view]'),

    // Hero
    heroActiveDaily: document.getElementById('heroActiveDaily'),
    heroInvestment: document.getElementById('heroInvestment'),
    heroDays: document.getElementById('heroDays'),
    heroCartTotal: document.getElementById('heroCartTotal'),
    heroGoCartBtn: document.getElementById('heroGoCartBtn'),
    heroGoDashboardBtn: document.getElementById('heroGoDashboardBtn'),

    // Shop
    productGrid: document.getElementById('productGrid'),

    // Cart & Checkout
    cartContinueBtn: document.getElementById('cartContinueBtn'),
    emptyShopBtn: document.getElementById('emptyShopBtn'),
    cartEmptyState: document.getElementById('cartEmptyState'),
    cartContentLayout: document.getElementById('cartContentLayout'),
    cartItemCount: document.getElementById('cartItemCount'),
    clearCartBtn: document.getElementById('clearCartBtn'),
    cartList: document.getElementById('cartList'),
    cartTotalPrice: document.getElementById('cartTotalPrice'),
    cartCombinedDaily: document.getElementById('cartCombinedDaily'),
    checkoutForm: document.getElementById('checkoutForm'),
    checkoutAmountDue: document.getElementById('checkoutAmountDue'),
    checkoutEstDaily: document.getElementById('checkoutEstDaily'),

    // Dashboard
    simulateDayBtn: document.getElementById('simulateDayBtn'),
    dashWalletBalance: document.getElementById('dashWalletBalance'),
    dashActiveInvestment: document.getElementById('dashActiveInvestment'),
    dashActiveUnits: document.getElementById('dashActiveUnits'),
    dashDailyEarnings: document.getElementById('dashDailyEarnings'),
    dashDaysSimulated: document.getElementById('dashDaysSimulated'),
    dashTotalAccumulated: document.getElementById('dashTotalAccumulated'),
    activeCountChip: document.getElementById('activeCountChip'),
    activeProductsEmpty: document.getElementById('activeProductsEmpty'),
    activeGoShopBtn: document.getElementById('activeGoShopBtn'),
    activeProductsList: document.getElementById('activeProductsList'),

    // Wallet
    resetDemoBtn: document.getElementById('resetDemoBtn'),
    walletHeroBalance: document.getElementById('walletHeroBalance'),
    walletTotalCashin: document.getElementById('walletTotalCashin'),
    walletTotalEarned: document.getElementById('walletTotalEarned'),
    walletTotalWithdrawn: document.getElementById('walletTotalWithdrawn'),
    walletTotalPurchases: document.getElementById('walletTotalPurchases'),
    cashinForm: document.getElementById('cashinForm'),
    cashinAmount: document.getElementById('cashinAmount'),
    cashinNumber: document.getElementById('cashinNumber'),
    errorCashinAmount: document.getElementById('errorCashinAmount'),
    errorCashinNumber: document.getElementById('errorCashinNumber'),
    payoutChangesBadge: document.getElementById('payoutChangesBadge'),
    payoutCurrentDisplay: document.getElementById('payoutCurrentDisplay'),
    payoutUpdatedHint: document.getElementById('payoutUpdatedHint'),
    payoutWalletForm: document.getElementById('payoutWalletForm'),
    payoutWalletNumber: document.getElementById('payoutWalletNumber'),
    payoutWalletSubmitBtn: document.getElementById('payoutWalletSubmitBtn'),
    payoutLimitHint: document.getElementById('payoutLimitHint'),
    errorPayoutWallet: document.getElementById('errorPayoutWallet'),
    withdrawForm: document.getElementById('withdrawForm'),
    withdrawAmount: document.getElementById('withdrawAmount'),
    withdrawWalletPreview: document.getElementById('withdrawWalletPreview'),
    withdrawSubmitBtn: document.getElementById('withdrawSubmitBtn'),
    errorWithdrawAmount: document.getElementById('errorWithdrawAmount'),
    errorWithdrawWallet: document.getElementById('errorWithdrawWallet'),
    txSortToggleBtn: document.getElementById('txSortToggleBtn'),
    txSortLabel: document.getElementById('txSortLabel'),
    txEmptyState: document.getElementById('txEmptyState'),
    txTableWrap: document.getElementById('txTableWrap'),
    txTableBody: document.getElementById('txTableBody'),
    txFilterBtns: document.querySelectorAll('[data-tx-filter]'),

    // Admin
    adminPendingChip: document.getElementById('adminPendingChip'),
    adminPendingTotal: document.getElementById('adminPendingTotal'),
    adminPendingCount: document.getElementById('adminPendingCount'),
    adminApprovedTotal: document.getElementById('adminApprovedTotal'),
    adminApprovedCount: document.getElementById('adminApprovedCount'),
    adminTotalCashin: document.getElementById('adminTotalCashin'),
    adminTotalUsers: document.getElementById('adminTotalUsers'),
    adminSearchInput: document.getElementById('adminSearchInput'),
    adminWithdrawEmpty: document.getElementById('adminWithdrawEmpty'),
    adminWithdrawTableWrap: document.getElementById('adminWithdrawTableWrap'),
    adminWithdrawTableBody: document.getElementById('adminWithdrawTableBody'),
    adminUsersTableBody: document.getElementById('adminUsersTableBody'),
    adminFilterBtns: document.querySelectorAll('[data-admin-filter]'),

    // Modals
    receiptModal: document.getElementById('receiptModal'),
    receiptBody: document.getElementById('receiptBody'),
    receiptContinueBtn: document.getElementById('receiptContinueBtn'),
    receiptDashboardBtn: document.getElementById('receiptDashboardBtn'),
    resetModal: document.getElementById('resetModal'),
    cancelResetBtn: document.getElementById('cancelResetBtn'),
    confirmResetBtn: document.getElementById('confirmResetBtn'),

    // Toasts
    toastContainer: document.getElementById('toastContainer')
  };

  /* ==================== THEME ==================== */
  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
    applyTheme(theme, false);
  }

  function applyTheme(theme, persist = true) {
    document.documentElement.setAttribute('data-theme', theme);
    const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    els.themeToggleBtns.forEach((btn) => {
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    });
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch {
        // ignore storage errors
      }
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    showToast(
      next === 'dark' ? 'Dark Mode On' : 'Light Mode On',
      `Switched to ${next} theme and saved preference.`,
      'info'
    );
  }

  /* ==================== AUTH (Demo Login Gate) ==================== */
  function getActiveSession() {
    try {
      const localRaw = localStorage.getItem(AUTH_SESSION_KEY);
      if (localRaw) return JSON.parse(localRaw);
      const sessionRaw = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (sessionRaw) return JSON.parse(sessionRaw);
    } catch {
      return null;
    }
    return null;
  }

  function saveSession(session, remember) {
    try {
      localStorage.removeItem(AUTH_SESSION_KEY);
      sessionStorage.removeItem(AUTH_SESSION_KEY);
      const target = remember ? localStorage : sessionStorage;
      target.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore storage errors
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(AUTH_SESSION_KEY);
      sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function setAuthMode(mode) {
    authMode = mode === 'register' ? 'register' : 'login';
    const isRegister = authMode === 'register';

    els.showLoginTabBtn.classList.toggle('is-active', !isRegister);
    els.showLoginTabBtn.setAttribute('aria-selected', String(!isRegister));
    els.showRegisterTabBtn.classList.toggle('is-active', isRegister);
    els.showRegisterTabBtn.setAttribute('aria-selected', String(isRegister));

    els.loginForm.hidden = isRegister;
    els.registerForm.hidden = !isRegister;
    els.authSubtitle.textContent = isRegister
      ? 'Create your account to start shopping and earning referral commissions.'
      : 'Sign in to access your fresh catch shop & simulated earnings dashboard.';

    clearLoginErrors();
    clearRegisterErrors();
    syncPendingReferralUI();
  }

  function syncPendingReferralUI() {
    const pending = getPendingRefCode();
    if (pending) {
      els.pendingRefCodeLabel.textContent = pending;
      els.pendingRefBanner.hidden = false;
      if (!els.regReferralCode.value.trim()) {
        els.regReferralCode.value = pending;
      }
    } else {
      els.pendingRefBanner.hidden = true;
    }
  }

  function updateAuthUI() {
    const user = getCurrentUser();
    const isLoggedIn = Boolean(user);
    const isAdmin = Boolean(user && user.role === 'admin');

    els.loginScreen.hidden = isLoggedIn;
    els.appShell.hidden = !isLoggedIn;
    document.body.classList.toggle('is-logged-out', !isLoggedIn);
    document.body.classList.toggle('is-admin', isAdmin);

    if (els.navAdminTab) els.navAdminTab.hidden = !isAdmin;
    if (els.mobileAdminTab) els.mobileAdminTab.hidden = !isAdmin;

    if (isLoggedIn) {
      state = normalizeState(user.state);
      if (!isAdmin && activeTab === 'admin') {
        activeTab = 'shop';
      }
      els.logoutBtn.setAttribute(
        'title',
        `Sign out (${user.displayName || user.username})`
      );
      renderAll();
    } else {
      closeModal(els.receiptModal);
      closeModal(els.resetModal);
      clearLoginErrors();
      clearRegisterErrors();
      setPasswordVisibility(false);
      setRegPasswordVisibility(false);
      syncPendingReferralUI();
    }
  }

  function clearLoginErrors() {
    els.errorLoginUsername.textContent = '';
    els.errorLoginPassword.textContent = '';
    els.loginUsername.classList.remove('is-invalid');
    els.loginPassword.classList.remove('is-invalid');
  }

  function clearRegisterErrors() {
    els.errorRegFullName.textContent = '';
    els.errorRegUsername.textContent = '';
    els.errorRegPassword.textContent = '';
    els.errorRegReferralCode.textContent = '';
    els.regFullName.classList.remove('is-invalid');
    els.regUsername.classList.remove('is-invalid');
    els.regPassword.classList.remove('is-invalid');
    els.regReferralCode.classList.remove('is-invalid');
  }

  function setPasswordVisibility(show) {
    els.loginPassword.type = show ? 'text' : 'password';
    const eye = els.togglePasswordBtn.querySelector('.icon-eye');
    const eyeOff = els.togglePasswordBtn.querySelector('.icon-eye-off');
    if (eye) eye.hidden = show;
    if (eyeOff) eyeOff.hidden = !show;
    const label = show ? 'Hide password' : 'Show password';
    els.togglePasswordBtn.setAttribute('aria-label', label);
    els.togglePasswordBtn.setAttribute('title', label);
  }

  function setRegPasswordVisibility(show) {
    els.regPassword.type = show ? 'text' : 'password';
    const eye = els.toggleRegPasswordBtn.querySelector('.icon-eye');
    const eyeOff = els.toggleRegPasswordBtn.querySelector('.icon-eye-off');
    if (eye) eye.hidden = show;
    if (eyeOff) eyeOff.hidden = !show;
    const label = show ? 'Hide password' : 'Show password';
    els.toggleRegPasswordBtn.setAttribute('aria-label', label);
    els.toggleRegPasswordBtn.setAttribute('title', label);
  }

  function handleLoginSubmit(event) {
    event.preventDefault();
    clearLoginErrors();

    const usernameInput = els.loginUsername.value.trim();
    const passwordInput = els.loginPassword.value;
    const remember = Boolean(els.loginRemember.checked);

    let hasError = false;

    if (!usernameInput) {
      els.errorLoginUsername.textContent = 'Please enter your username.';
      els.loginUsername.classList.add('is-invalid');
      hasError = true;
    }

    if (!passwordInput) {
      els.errorLoginPassword.textContent = 'Please enter your password.';
      els.loginPassword.classList.add('is-invalid');
      hasError = true;
    }

    if (hasError) {
      showToast('Missing Credentials', 'Enter both username and password to sign in.', 'error');
      return;
    }

    const matchedUser = getUserByUsername(usernameInput);

    if (!matchedUser || matchedUser.password !== passwordInput) {
      els.loginUsername.classList.add('is-invalid');
      els.loginPassword.classList.add('is-invalid');
      els.errorLoginPassword.textContent =
        'Invalid username or password. Use the demo credentials or Register a new account.';
      showToast('Sign In Failed', 'Incorrect username or password.', 'error');
      return;
    }

    saveSession(
      {
        username: matchedUser.username,
        displayName: matchedUser.displayName,
        loggedInAt: new Date().toISOString()
      },
      remember
    );

    els.loginForm.reset();
    els.loginRemember.checked = true;
    const landingTab = matchedUser.role === 'admin' ? 'admin' : 'shop';
    updateAuthUI();
    switchTab(landingTab, { skipScroll: true });
    showToast(
      `Welcome, ${matchedUser.displayName}!`,
      matchedUser.role === 'admin'
        ? 'Signed in with Admin access to control user withdrawals.'
        : 'Signed in to the Isda ni Mima Jhai demo dashboard.',
      'success'
    );
  }

  function handleRegisterSubmit(event) {
    event.preventDefault();
    clearRegisterErrors();

    const fullName = els.regFullName.value.trim();
    const usernameRaw = els.regUsername.value.trim().toLowerCase();
    const password = els.regPassword.value;
    const refCodeRaw = normalizeRefCode(els.regReferralCode.value);

    let hasError = false;

    if (fullName.length < 2) {
      els.errorRegFullName.textContent = 'Please enter your full name (at least 2 characters).';
      els.regFullName.classList.add('is-invalid');
      hasError = true;
    }

    if (!/^[a-z0-9_]{3,20}$/.test(usernameRaw)) {
      els.errorRegUsername.textContent =
        'Username must be 3–20 characters (letters, numbers, or underscores).';
      els.regUsername.classList.add('is-invalid');
      hasError = true;
    } else if (getUserByUsername(usernameRaw)) {
      els.errorRegUsername.textContent = 'That username is already taken. Choose another one.';
      els.regUsername.classList.add('is-invalid');
      hasError = true;
    }

    if (password.length < 6) {
      els.errorRegPassword.textContent = 'Password must be at least 6 characters.';
      els.regPassword.classList.add('is-invalid');
      hasError = true;
    }

    let referrer = null;
    if (refCodeRaw) {
      referrer = getUserByReferralCode(refCodeRaw);
      if (!referrer) {
        els.errorRegReferralCode.textContent =
          'Referral code not found. Double-check the code or leave it blank.';
        els.regReferralCode.classList.add('is-invalid');
        hasError = true;
      } else if (referrer.username.toLowerCase() === usernameRaw) {
        els.errorRegReferralCode.textContent = 'You cannot use your own referral code.';
        els.regReferralCode.classList.add('is-invalid');
        hasError = true;
      }
    }

    if (hasError) {
      showToast('Check Registration Form', 'Please fix the highlighted fields.', 'error');
      return;
    }

    const newUser = createUserRecord({
      username: usernameRaw,
      password,
      displayName: fullName,
      referredBy: referrer ? referrer.referralCode : null,
      existingUsers: users
    });

    users.push(newUser);

    if (referrer) {
      if (!Array.isArray(referrer.invitedUsers)) referrer.invitedUsers = [];
      referrer.invitedUsers.push({
        username: newUser.username,
        displayName: newUser.displayName,
        joinedAt: newUser.createdAt,
        totalPurchases: 0,
        totalCommissionEarned: 0
      });
    }

    saveUsers(users);
    clearPendingRefCode();

    saveSession(
      {
        username: newUser.username,
        displayName: newUser.displayName,
        loggedInAt: new Date().toISOString()
      },
      true
    );

    els.registerForm.reset();
    switchTab('shop', { skipScroll: true });
    updateAuthUI();

    showToast(
      `Account Created!`,
      referrer
        ? `Welcome, ${newUser.displayName}! Linked to ${referrer.displayName}'s referral code.`
        : `Welcome, ${newUser.displayName}! Your referral code is ${newUser.referralCode}.`,
      'success',
      4500
    );
  }

  function handleLogout() {
    clearSession();
    activeTab = 'shop';
    setAuthMode('login');
    updateAuthUI();
    showToast(
      'Signed Out',
      'Your cart, active products, and wallet data remain saved.',
      'info'
    );
  }

  /* ==================== TOASTS (Non-Blocking) ==================== */
  const TOAST_ICONS = {
    success: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    error: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    warning: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    info: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
  };

  function showToast(title, message = '', type = 'info', duration = 3600) {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
      <span class="toast-icon" aria-hidden="true">${TOAST_ICONS[type] || TOAST_ICONS.info}</span>
      <div class="toast-body">
        <div class="toast-title">${escapeHtml(title)}</div>
        ${message ? `<div class="toast-msg">${escapeHtml(message)}</div>` : ''}
      </div>
      <button type="button" class="toast-close" aria-label="Dismiss notification">&times;</button>
    `;

    const dismiss = () => {
      if (toast.classList.contains('is-leaving')) return;
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    };

    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    els.toastContainer.appendChild(toast);

    // Keep stack tidy
    while (els.toastContainer.children.length > 4) {
      els.toastContainer.firstElementChild.remove();
    }

    setTimeout(dismiss, duration);
  }

  /* ==================== NAVIGATION ==================== */
  function switchTab(tabName, options = {}) {
    if (tabName === 'admin' && !isCurrentUserAdmin()) {
      tabName = 'shop';
    }
    activeTab = tabName;
    els.allNavTabs.forEach((btn) => {
      const isMatch = btn.dataset.tab === tabName;
      btn.classList.toggle('is-active', isMatch);
      if (isMatch) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    els.allTabPanels.forEach((panel) => {
      const isMatch = panel.dataset.view === tabName;
      panel.hidden = !isMatch;
      panel.classList.toggle('is-active', isMatch);
    });

    renderAll();
    if (!options.skipScroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (options.focusCheckout && state.cart.length > 0) {
      setTimeout(() => {
        const submitBtn = document.getElementById('placeOrderBtn');
        if (submitBtn) submitBtn.focus({ preventScroll: false });
      }, 120);
    }
  }

  /* ==================== METRICS HELPERS ==================== */
  function getCartSummary() {
    let totalItems = 0;
    let totalPrice = 0;
    let combinedDaily = 0;

    state.cart.forEach((entry) => {
      const prod = getProductById(entry.productId);
      if (!prod) return;
      totalItems += entry.qty;
      totalPrice += prod.price * entry.qty;
      combinedDaily += prod.dailyEarning * entry.qty;
    });

    return {
      totalItems,
      totalPrice: roundMoney(totalPrice),
      combinedDaily: roundMoney(combinedDaily)
    };
  }

  function getDashboardSummary() {
    let totalInvestment = 0;
    let combinedDaily = 0;
    let totalUnits = 0;
    let totalAccumulated = 0;

    state.activeProducts.forEach((lot) => {
      totalUnits += lot.qty;
      totalInvestment += lot.unitPrice * lot.qty;
      combinedDaily += lot.dailyEarning * lot.qty;
      totalAccumulated += lot.accumulatedEarnings || 0;
    });

    return {
      totalInvestment: roundMoney(totalInvestment),
      combinedDaily: roundMoney(combinedDaily),
      totalUnits,
      totalAccumulated: roundMoney(totalAccumulated)
    };
  }

  function getWalletTotals(targetState = state) {
    let totalCashin = 0;
    let totalEarned = 0;
    let totalWithdrawn = 0;
    let totalPurchases = 0;

    (targetState.transactions || []).forEach((tx) => {
      if (tx.type === 'cashin') totalCashin += tx.amount;
      if (tx.type === 'earning') totalEarned += tx.amount;
      if (tx.type === 'withdrawal' && (tx.status || 'approved') === 'approved') totalWithdrawn += tx.amount;
      if (tx.type === 'purchase') totalPurchases += tx.amount;
    });

    return {
      totalCashin: roundMoney(totalCashin),
      totalEarned: roundMoney(totalEarned),
      totalWithdrawn: roundMoney(totalWithdrawn),
      totalPurchases: roundMoney(totalPurchases)
    };
  }

  function getAllWithdrawalRequests() {
    const list = [];
    users.forEach((u) => {
      const uState = normalizeState(u.state);
      uState.transactions.forEach((tx) => {
        if (tx.type !== 'withdrawal') return;
        list.push({
          username: u.username,
          displayName: u.displayName || u.username,
          tx,
          status: tx.status || 'approved'
        });
      });
    });
    return list.sort((a, b) => new Date(b.tx.timestamp) - new Date(a.tx.timestamp));
  }

  /* ==================== RENDERING ==================== */
  function renderHeaderAndHero() {
    const cartSum = getCartSummary();
    const dashSum = getDashboardSummary();

    // Header wallet & badges
    els.headerWalletBalance.textContent = formatPHP(state.walletBalance);

    const setBadge = (el, count) => {
      if (count > 0) {
        el.textContent = count > 99 ? '99+' : String(count);
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    };

    setBadge(els.navCartBadge, cartSum.totalItems);
    setBadge(els.mobileCartBadge, cartSum.totalItems);
    setBadge(els.navProductsBadge, state.activeProducts.length);
    setBadge(els.mobileProductsBadge, state.activeProducts.length);

    if (isCurrentUserAdmin()) {
      const pendingCount = getAllWithdrawalRequests().filter((r) => r.status === 'pending').length;
      setBadge(els.navAdminBadge, pendingCount);
      setBadge(els.mobileAdminBadge, pendingCount);
    } else {
      setBadge(els.navAdminBadge, 0);
      setBadge(els.mobileAdminBadge, 0);
    }

    // Hero mini stats
    els.heroActiveDaily.textContent = `${formatPHP(dashSum.combinedDaily)}/day`;
    els.heroInvestment.textContent = formatPHP(dashSum.totalInvestment);
    els.heroDays.textContent = `${state.totalDaysSimulated} ${state.totalDaysSimulated === 1 ? 'day' : 'days'}`;
    els.heroCartTotal.textContent = formatPHP(cartSum.totalPrice);
  }

  function renderShop() {
    els.productGrid.innerHTML = PRODUCTS.map((product, index) => {
      const qty = shopQuantities[product.id] || 1;
      const previewDaily = formatPHP(product.dailyEarning * qty);
      return `
        <article class="product-card" data-product-card="${product.id}">
          <div class="product-media">
            <img
              src="${product.image}"
              alt="${escapeHtml(product.name)}"
              loading="lazy"
              onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
            />
            <span class="product-index-badge">#${index + 1}</span>
            <span class="product-rate-badge">25% / day</span>
          </div>
          <div class="product-body">
            <div>
              <h3 class="product-title">${escapeHtml(product.name)}</h3>
              <p class="product-desc">${escapeHtml(product.description)}</p>
            </div>

            <div class="product-pricing">
              <div class="price-col">
                <span class="price-label">Price</span>
                <span class="price-value tabular">${formatPHP(product.price)}</span>
              </div>
              <div class="price-col is-return">
                <span class="price-label">Daily Earning</span>
                <span class="price-value tabular">${formatPHP(product.dailyEarning)}/day</span>
              </div>
            </div>

            <div class="qty-row">
              <div>
                <div class="qty-label">Quantity</div>
                <div class="qty-preview tabular" data-qty-preview="${product.id}">
                  ${qty > 1 ? `Total: ${previewDaily}/day` : `Rate: 25%/day flat`}
                </div>
              </div>
              <div class="qty-stepper" aria-label="Quantity selector for ${escapeHtml(product.name)}">
                <button type="button" class="qty-btn" data-shop-dec="${product.id}" aria-label="Decrease quantity">&minus;</button>
                <input
                  type="number"
                  class="qty-input tabular"
                  min="1"
                  max="99"
                  value="${qty}"
                  data-shop-qty="${product.id}"
                  aria-label="Quantity"
                />
                <button type="button" class="qty-btn" data-shop-inc="${product.id}" aria-label="Increase quantity">+</button>
              </div>
            </div>

            <div class="product-actions">
              <button type="button" class="btn btn-outline btn-sm" data-add-cart="${product.id}">
                Add to Cart
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-buy-now="${product.id}">
                Buy Now
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderCart() {
    const cartSum = getCartSummary();
    const isEmpty = state.cart.length === 0;

    els.cartEmptyState.hidden = !isEmpty;
    els.cartContentLayout.hidden = isEmpty;

    els.cartItemCount.textContent = String(cartSum.totalItems);
    els.cartTotalPrice.textContent = formatPHP(cartSum.totalPrice);
    els.cartCombinedDaily.textContent = `${formatPHP(cartSum.combinedDaily)}/day`;
    els.checkoutAmountDue.textContent = formatPHP(cartSum.totalPrice);
    els.checkoutEstDaily.textContent = `+${formatPHP(cartSum.combinedDaily)}/day`;

    if (isEmpty) {
      els.cartList.innerHTML = '';
      return;
    }

    els.cartList.innerHTML = state.cart
      .map((entry) => {
        const prod = getProductById(entry.productId);
        if (!prod) return '';
        const subtotal = roundMoney(prod.price * entry.qty);
        const dailyTotal = roundMoney(prod.dailyEarning * entry.qty);
        return `
          <div class="cart-item" data-cart-item="${prod.id}">
            <img
              class="cart-thumb"
              src="${prod.image}"
              alt="${escapeHtml(prod.name)}"
              onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
            />
            <div class="cart-item-info">
              <h3>${escapeHtml(prod.name)}</h3>
              <div class="cart-item-meta tabular">${formatPHP(prod.price)} each &bull; 25%/day</div>
              <div class="cart-item-return tabular">+${formatPHP(dailyTotal)}/day (${formatPHP(prod.dailyEarning)} &times; ${entry.qty})</div>
            </div>
            <div class="cart-item-controls">
              <div class="cart-item-subtotal tabular">${formatPHP(subtotal)}</div>
              <div class="cart-remove-row">
                <div class="qty-stepper" aria-label="Cart quantity for ${escapeHtml(prod.name)}">
                  <button type="button" class="qty-btn" data-cart-dec="${prod.id}" aria-label="Decrease quantity">&minus;</button>
                  <input
                    type="number"
                    class="qty-input tabular"
                    min="1"
                    max="99"
                    value="${entry.qty}"
                    data-cart-qty="${prod.id}"
                    aria-label="Cart item quantity"
                  />
                  <button type="button" class="qty-btn" data-cart-inc="${prod.id}" aria-label="Increase quantity">+</button>
                </div>
                <button type="button" class="remove-btn" data-cart-remove="${prod.id}" aria-label="Remove ${escapeHtml(prod.name)}">
                  Remove
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderDashboard() {
    const dash = getDashboardSummary();

    els.dashWalletBalance.textContent = formatPHP(state.walletBalance);
    els.dashActiveInvestment.textContent = formatPHP(dash.totalInvestment);
    els.dashActiveUnits.textContent = String(dash.totalUnits);
    els.dashDailyEarnings.textContent = `${formatPHP(dash.combinedDaily)}/day`;
    els.dashDaysSimulated.textContent = `${state.totalDaysSimulated}`;
    els.dashTotalAccumulated.textContent = formatPHP(dash.totalAccumulated);
    els.activeCountChip.textContent = `${state.activeProducts.length} Active`;

    const isEmpty = state.activeProducts.length === 0;
    els.activeProductsEmpty.hidden = !isEmpty;
    els.activeProductsList.hidden = isEmpty;

    if (isEmpty) {
      els.activeProductsList.innerHTML = '';
      return;
    }

    // Show newest purchases first on the dashboard
    const ordered = [...state.activeProducts].reverse();

    els.activeProductsList.innerHTML = ordered
      .map((lot) => {
        const totalCost = roundMoney(lot.unitPrice * lot.qty);
        const dailyReturn = roundMoney(lot.dailyEarning * lot.qty);
        const accumulated = roundMoney(lot.accumulatedEarnings || 0);
        const roiPct = totalCost > 0 ? Math.min(100, Math.round((accumulated / totalCost) * 100)) : 0;
        const multiple = totalCost > 0 ? accumulated / totalCost : 0;

        return `
          <article class="active-item">
            <div class="active-item-top">
              <img
                class="active-thumb"
                src="${escapeHtml(lot.image || FALLBACK_IMG)}"
                alt="${escapeHtml(lot.name)}"
                onerror="this.onerror=null;this.src='${FALLBACK_IMG}';"
              />
              <div class="active-title-wrap">
                <h3>${escapeHtml(lot.name)}</h3>
                <div class="active-meta">
                  Order <strong>${escapeHtml(lot.orderId)}</strong> &bull; Purchased ${escapeHtml(formatShortDate(lot.purchasedAt))}
                </div>
              </div>
              <span class="chip chip-green">Qty: ${lot.qty}</span>
            </div>

            <div class="active-stats">
              <div class="active-stat">
                <span class="active-stat-lbl">Purchase</span>
                <span class="active-stat-val tabular">${formatPHP(totalCost)}</span>
              </div>
              <div class="active-stat">
                <span class="active-stat-lbl">Daily Return</span>
                <span class="active-stat-val is-green tabular">${formatPHP(dailyReturn)}/d</span>
              </div>
              <div class="active-stat">
                <span class="active-stat-lbl">Days Paid</span>
                <span class="active-stat-val tabular">${lot.daysCredited || 0}</span>
              </div>
              <div class="active-stat">
                <span class="active-stat-lbl">Accumulated</span>
                <span class="active-stat-val is-green tabular">${formatPHP(accumulated)}</span>
              </div>
            </div>

            <div class="progress-wrap">
              <div class="progress-labels">
                <span>Simulated Payback (4 days = 100%)</span>
                <span class="tabular">${multiple >= 1 ? `${(multiple * 100).toFixed(0)}% earned` : `${roiPct}%`}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width: ${roiPct}%"></div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderWallet() {
    const totals = getWalletTotals();

    els.walletHeroBalance.textContent = formatPHP(state.walletBalance);
    els.walletTotalCashin.textContent = formatPHP(totals.totalCashin);
    els.walletTotalEarned.textContent = formatPHP(totals.totalEarned);
    els.walletTotalWithdrawn.textContent = formatPHP(totals.totalWithdrawn);
    els.walletTotalPurchases.textContent = formatPHP(totals.totalPurchases);
    els.txSortLabel.textContent = txSortNewest ? 'Newest' : 'Oldest';

    // Default Payout Wallet UI
    const pw = getPayoutWalletMeta();
    const providerChipClass = (p) => (p === 'Maya' ? 'payout-provider-maya' : 'payout-provider-gcash');

    if (!pw.isConfigured) {
      els.payoutChangesBadge.textContent = 'Initial setup free';
      els.payoutChangesBadge.className = 'chip chip-teal';
      els.payoutCurrentDisplay.innerHTML =
        '<span class="payout-empty-note">Not set yet &mdash; add your GCash or Maya account to enable withdrawals.</span>';
      els.payoutUpdatedHint.textContent = '';
      els.payoutWalletSubmitBtn.textContent = 'Save Payout Wallet';
      els.payoutWalletSubmitBtn.disabled = false;
      els.payoutWalletNumber.disabled = false;
      els.payoutLimitHint.textContent =
        'Initial setup is free. Changes after saving are limited to 2 per day.';
      els.withdrawWalletPreview.classList.add('is-missing');
      els.withdrawWalletPreview.innerHTML =
        '<span>No default payout wallet set. Save GCash or Maya above first.</span>' +
        '<button type="button" class="btn-link" id="goSetPayoutWalletBtn">Set now</button>';
      els.withdrawSubmitBtn.textContent = 'Request Withdrawal';
    } else {
      const rem = pw.changesRemaining;
      els.payoutChangesBadge.textContent =
        rem === 0
          ? '0/2 changes left today'
          : `${rem}/${MAX_PAYOUT_WALLET_CHANGES_PER_DAY} change${rem === 1 ? '' : 's'} left today`;
      els.payoutChangesBadge.className =
        rem === 0 ? 'chip chip-danger' : rem === 1 ? 'chip chip-amber' : 'chip chip-green';
      els.payoutCurrentDisplay.innerHTML =
        `<span class="chip ${providerChipClass(pw.provider)}">${escapeHtml(pw.provider)}</span>` +
        `<span class="payout-current-number tabular">${escapeHtml(pw.number)}</span>`;
      els.payoutUpdatedHint.textContent = pw.updatedAt
        ? `Last updated: ${formatDateTime(pw.updatedAt)}`
        : '';
      els.payoutWalletSubmitBtn.textContent = 'Change Payout Wallet';
      els.payoutWalletSubmitBtn.disabled = !pw.canChange;
      els.payoutWalletNumber.disabled = !pw.canChange;
      els.payoutLimitHint.textContent = pw.canChange
        ? `${rem} of ${MAX_PAYOUT_WALLET_CHANGES_PER_DAY} daily payout wallet change${rem === 1 ? '' : 's'} remaining.`
        : `Daily change limit reached (${MAX_PAYOUT_WALLET_CHANGES_PER_DAY}/${MAX_PAYOUT_WALLET_CHANGES_PER_DAY}). You can change it again tomorrow.`;

      els.withdrawWalletPreview.classList.remove('is-missing');
      els.withdrawWalletPreview.innerHTML =
        `<span class="payout-provider-wrap">` +
        `<span class="chip ${providerChipClass(pw.provider)}">${escapeHtml(pw.provider)}</span>` +
        `<strong class="tabular">${escapeHtml(pw.number)}</strong>` +
        `</span>` +
        `<button type="button" class="btn-link" id="goSetPayoutWalletBtn">Change</button>`;
      els.withdrawSubmitBtn.textContent = `Request ${pw.provider} Withdrawal`;
    }

    // Keep radio button & input synced when idle (not actively focused)
    if (document.activeElement !== els.payoutWalletNumber) {
      els.payoutWalletNumber.value = pw.isConfigured ? pw.number : '';
      const targetRadio = els.payoutWalletForm.querySelector(
        `input[name="payoutProvider"][value="${pw.isConfigured ? pw.provider : 'GCash'}"]`
      );
      if (targetRadio) targetRadio.checked = true;
    }
    const providerRadios = els.payoutWalletForm.querySelectorAll('input[name="payoutProvider"]');
    providerRadios.forEach((r) => {
      r.disabled = !pw.canChange;
    });

    // Filter pills active state
    els.txFilterBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.txFilter === txFilter);
    });

    const filtered = state.transactions.filter((tx) => {
      if (txFilter === 'all') return true;
      return tx.type === txFilter;
    });

    const ordered = txSortNewest ? [...filtered].reverse() : [...filtered];

    const isEmpty = ordered.length === 0;
    els.txEmptyState.hidden = !isEmpty;
    els.txTableWrap.hidden = isEmpty;

    if (isEmpty) {
      els.txTableBody.innerHTML = '';
      return;
    }

    const typeMeta = {
      cashin: { label: 'Cash-In', chip: 'chip-green' },
      purchase: { label: 'Purchase', chip: 'chip-teal' },
      earning: { label: 'Daily Earning', chip: 'chip-green' },
      referral: { label: 'Referral Commission', chip: 'chip-accent' },
      withdrawal: { label: 'Withdrawal', chip: 'chip-danger' },
      refund: { label: 'Refund', chip: 'chip-teal' }
    };

    const statusMeta = {
      pending: { label: 'Pending', chip: 'chip-amber' },
      approved: { label: 'Approved • Granted', chip: 'chip-green' },
      rejected: { label: 'Rejected • Refunded', chip: 'chip-danger' }
    };

    els.txTableBody.innerHTML = ordered
      .map((tx) => {
        const meta = typeMeta[tx.type] || { label: tx.type, chip: 'chip-teal' };
        let amountClass = 'is-neutral';
        let prefix = '';

        if (tx.balanceImpact === 'credit') {
          amountClass = 'is-pos';
          prefix = '+';
        } else if (tx.balanceImpact === 'debit') {
          amountClass = 'is-neg';
          prefix = '-';
        }

        const wStatus = tx.type === 'withdrawal' ? statusMeta[tx.status || 'approved'] : null;

        return `
          <tr>
            <td><span class="chip ${meta.chip}">${escapeHtml(meta.label)}</span></td>
            <td><span class="tx-ref">${escapeHtml(tx.refId)}</span></td>
            <td>
              <strong>${escapeHtml(tx.title)}</strong>
              ${wStatus ? `<span class="chip ${wStatus.chip} tx-status-chip">${escapeHtml(wStatus.label)}</span>` : ''}
              ${tx.subtitle ? `<span class="tx-sub">${escapeHtml(tx.subtitle)}</span>` : ''}
            </td>
            <td class="tx-date">${escapeHtml(formatDateTime(tx.timestamp))}</td>
            <td class="text-right">
              <span class="tx-amt tabular ${amountClass}">${prefix}${formatPHP(tx.amount)}</span>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderReferAndEarn() {
    const user = getCurrentUser();
    if (!user) return;

    const ratePct = Math.round(REFERRAL_COMMISSION_RATE * 100);
    const inviteLink = buildInviteLink(user.referralCode);
    const invited = Array.isArray(user.invitedUsers) ? user.invitedUsers : [];

    els.referRateBadge.textContent = `${ratePct}% Commission`;
    els.referRateDisplay.textContent = `${ratePct}%`;
    els.referCodeDisplay.textContent = user.referralCode;
    els.inviteLinkInput.value = inviteLink;
    els.referTotalInvited.textContent = String(invited.length);
    els.referTotalEarned.textContent = formatPHP(user.totalReferralEarnings || 0);
    els.referCountChip.textContent = `${invited.length} Invited`;

    const isEmpty = invited.length === 0;
    els.referEmptyState.hidden = !isEmpty;
    els.referTableWrap.hidden = isEmpty;

    if (isEmpty) {
      els.referTableBody.innerHTML = '';
      return;
    }

    const ordered = [...invited].reverse();
    els.referTableBody.innerHTML = ordered
      .map(
        (inv) => `
          <tr>
            <td>
              <strong>${escapeHtml(inv.displayName || inv.username)}</strong>
              <span class="tx-sub">@${escapeHtml(inv.username)}</span>
            </td>
            <td class="tx-date">${escapeHtml(formatShortDate(inv.joinedAt))}</td>
            <td class="text-right tabular">${formatPHP(inv.totalPurchases || 0)}</td>
            <td class="text-right">
              <span class="tx-amt tabular is-pos">+${formatPHP(inv.totalCommissionEarned || 0)}</span>
            </td>
          </tr>
        `
      )
      .join('');
  }

  function renderAdmin() {
    if (!isCurrentUserAdmin()) return;
    users = loadUsers();

    const requests = getAllWithdrawalRequests();
    const pendingReqs = requests.filter((r) => r.status === 'pending');
    const approvedReqs = requests.filter((r) => r.status === 'approved');
    const pendingTotal = roundMoney(pendingReqs.reduce((s, r) => s + (r.tx.amount || 0), 0));
    const approvedTotal = roundMoney(approvedReqs.reduce((s, r) => s + (r.tx.amount || 0), 0));

    let totalCashinAll = 0;
    const customerAccounts = users.filter((u) => u.role !== 'admin');
    users.forEach((u) => {
      totalCashinAll += getWalletTotals(normalizeState(u.state)).totalCashin;
    });

    els.adminPendingChip.textContent = `${pendingReqs.length} Pending`;
    els.adminPendingTotal.textContent = formatPHP(pendingTotal);
    els.adminPendingCount.textContent = String(pendingReqs.length);
    els.adminApprovedTotal.textContent = formatPHP(approvedTotal);
    els.adminApprovedCount.textContent = String(approvedReqs.length);
    els.adminTotalCashin.textContent = formatPHP(totalCashinAll);
    els.adminTotalUsers.textContent = String(customerAccounts.length);

    els.adminFilterBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.adminFilter === adminFilter);
    });

    const query = adminSearchQuery.trim().toLowerCase();
    const filtered = requests.filter((item) => {
      if (adminFilter !== 'all' && item.status !== adminFilter) return false;
      if (!query) return true;
      const hay = `${item.tx.refId} ${item.username} ${item.displayName} ${item.tx.payoutProvider || ''} ${item.tx.payoutNumber || item.tx.gcashNumber || ''} ${item.tx.subtitle || ''}`.toLowerCase();
      return hay.includes(query);
    });

    const isEmpty = filtered.length === 0;
    els.adminWithdrawEmpty.hidden = !isEmpty;
    els.adminWithdrawTableWrap.hidden = isEmpty;

    const statusMeta = {
      pending: { label: 'Pending', chip: 'chip-amber' },
      approved: { label: 'Approved • Granted', chip: 'chip-green' },
      rejected: { label: 'Rejected • Refunded', chip: 'chip-danger' }
    };

    if (isEmpty) {
      els.adminWithdrawTableBody.innerHTML = '';
    } else {
      els.adminWithdrawTableBody.innerHTML = filtered
        .map((item) => {
          const st = statusMeta[item.status] || statusMeta.pending;
          const providerLabel = item.tx.payoutProvider || 'GCash';
          const numberDisplay = item.tx.payoutNumber || item.tx.gcashNumber || item.tx.subtitle || '—';
          const pChipClass = providerLabel === 'Maya' ? 'payout-provider-maya' : 'payout-provider-gcash';
          const actionKey = `${escapeHtml(item.username)}|${escapeHtml(item.tx.id)}`;
          const actionHtml =
            item.status === 'pending'
              ? `
                <div class="admin-action-btns">
                  <button type="button" class="btn btn-primary btn-xs" data-admin-approve="${actionKey}">Approve</button>
                  <button type="button" class="btn btn-danger-outline btn-xs" data-admin-reject="${actionKey}">Reject</button>
                </div>
              `
              : `<span class="tx-date">${item.tx.payoutRef ? `<strong>${escapeHtml(item.tx.payoutRef)}</strong><br>` : ''}${item.tx.reviewedAt ? escapeHtml(formatDateTime(item.tx.reviewedAt)) : 'Reviewed'}</span>`;

          return `
            <tr>
              <td><span class="tx-ref">${escapeHtml(item.tx.refId)}</span></td>
              <td>
                <strong>${escapeHtml(item.displayName)}</strong>
                <span class="tx-sub">@${escapeHtml(item.username)}</span>
              </td>
              <td class="tabular"><span class="payout-cell"><span class="chip ${pChipClass}">${escapeHtml(providerLabel)}</span>${escapeHtml(numberDisplay)}</span></td>
              <td class="tx-date">${escapeHtml(formatDateTime(item.tx.timestamp))}</td>
              <td><span class="chip ${st.chip}">${escapeHtml(st.label)}</span></td>
              <td class="text-right"><span class="tx-amt tabular">${formatPHP(item.tx.amount)}</span></td>
              <td class="text-right">${actionHtml}</td>
            </tr>
          `;
        })
        .join('');
    }

    els.adminUsersTableBody.innerHTML = users
      .map((u) => {
        const uState = normalizeState(u.state);
        const uTotals = getWalletTotals(uState);
        const roleChip = u.role === 'admin' ? 'chip-accent' : 'chip-teal';
        return `
          <tr>
            <td>
              <strong>${escapeHtml(u.displayName || u.username)}</strong>
              <span class="tx-sub">@${escapeHtml(u.username)}</span>
            </td>
            <td><span class="chip ${roleChip}">${u.role === 'admin' ? 'Admin' : 'User'}</span></td>
            <td class="text-right tabular"><strong>${formatPHP(uState.walletBalance)}</strong></td>
            <td class="text-right"><span class="tx-amt tabular is-pos">${formatPHP(uTotals.totalCashin)}</span></td>
            <td class="text-right tabular">${formatPHP(uTotals.totalWithdrawn)}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderHeaderAndHero();
    renderShop();
    renderCart();
    renderDashboard();
    renderWallet();
    renderReferAndEarn();
    renderAdmin();
  }

  /* ==================== CART ACTIONS ==================== */
  function clampQty(value) {
    const num = parseInt(value, 10);
    if (isNaN(num) || num < 1) return 1;
    if (num > 99) return 99;
    return num;
  }

  function addToCart(productId, qty, openCheckout = false) {
    const prod = getProductById(productId);
    if (!prod) return;
    const cleanQty = clampQty(qty);

    const existing = state.cart.find((item) => item.productId === productId);
    if (existing) {
      existing.qty = clampQty(existing.qty + cleanQty);
    } else {
      state.cart.push({ productId, qty: cleanQty });
    }

    // Reset card selector to 1 for clarity
    shopQuantities[productId] = 1;

    saveState();
    renderAll();

    if (openCheckout) {
      showToast(
        'Ready for Checkout',
        `Added ${cleanQty} × ${prod.name}. Complete your details below.`,
        'info'
      );
      switchTab('cart', { focusCheckout: true });
    } else {
      showToast(
        'Added to Cart',
        `${cleanQty} × ${prod.name} (${formatPHP(prod.price * cleanQty)}) added.`,
        'success'
      );
    }
  }

  function updateCartQty(productId, newQty) {
    const entry = state.cart.find((item) => item.productId === productId);
    if (!entry) return;
    entry.qty = clampQty(newQty);
    saveState();
    renderAll();
  }

  function removeFromCart(productId) {
    const prod = getProductById(productId);
    state.cart = state.cart.filter((item) => item.productId !== productId);
    saveState();
    renderAll();
    if (prod) {
      showToast('Item Removed', `${prod.name} removed from your cart.`, 'info');
    }
  }

  function clearCart() {
    if (state.cart.length === 0) return;
    state.cart = [];
    saveState();
    renderAll();
    showToast('Cart Cleared', 'All items were removed from your cart.', 'info');
  }

  /* ==================== CHECKOUT & RECEIPT ==================== */
  function clearCheckoutErrors() {
    // Delivery inputs removed — no validation errors to clear
  }

  function handleCheckoutSubmit(event) {
    event.preventDefault();
    clearCheckoutErrors();

    if (state.cart.length === 0) {
      showToast('Cart is Empty', 'Add at least one seafood pack before checking out.', 'warning');
      return;
    }

    const cartSum = getCartSummary();
    const nowIso = new Date().toISOString();
    const orderId = `IMJ-${state.nextOrderNumber++}`;
    const currentUser = getCurrentUser();
    const customerName = currentUser ? currentUser.displayName : 'Wallet User';

    // Automatically credit purchase amount to user's wallet
    state.walletBalance = roundMoney(state.walletBalance + cartSum.totalPrice);

    // Build order items & activate products immediately
    const orderItems = [];
    state.cart.forEach((entry, idx) => {
      const prod = getProductById(entry.productId);
      if (!prod) return;
      const lineTotal = roundMoney(prod.price * entry.qty);
      const lineDaily = roundMoney(prod.dailyEarning * entry.qty);

      orderItems.push({
        productId: prod.id,
        name: prod.name,
        qty: entry.qty,
        unitPrice: prod.price,
        dailyEarning: prod.dailyEarning,
        lineTotal,
        lineDaily
      });

      state.activeProducts.push({
        lotId: `${orderId}-${prod.id}-${idx}`,
        orderId,
        productId: prod.id,
        name: prod.name,
        image: prod.image,
        unitPrice: prod.price,
        dailyEarning: prod.dailyEarning,
        qty: entry.qty,
        purchasedAt: nowIso,
        daysCredited: 0,
        accumulatedEarnings: 0
      });
    });

    const orderRecord = {
      orderId,
      customerName,
      paymentMethod: 'Auto-Credited to Wallet',
      items: orderItems,
      totalPrice: cartSum.totalPrice,
      combinedDaily: cartSum.combinedDaily,
      createdAt: nowIso
    };

    state.orders.push(orderRecord);

    // Log purchase in transaction history
    const itemSummary = orderItems.map((i) => `${i.name} × ${i.qty}`).join(', ');
    state.transactions.push({
      id: `TX-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'purchase',
      refId: orderId,
      title: `Order Placed (${orderItems.reduce((s, i) => s + i.qty, 0)} unit${orderItems.reduce((s, i) => s + i.qty, 0) === 1 ? '' : 's'})`,
      subtitle: `${itemSummary} • Credited to Wallet`,
      amount: cartSum.totalPrice,
      balanceImpact: 'credit',
      timestamp: nowIso
    });

    // Credit Referral Commission to inviter if buyer was referred
    const buyer = getCurrentUser();
    if (buyer && buyer.referredBy) {
      const inviter = getUserByReferralCode(buyer.referredBy);
      if (inviter && inviter.username !== buyer.username) {
        const commission = roundMoney(cartSum.totalPrice * REFERRAL_COMMISSION_RATE);
        inviter.state = normalizeState(inviter.state);
        inviter.state.walletBalance = roundMoney(inviter.state.walletBalance + commission);
        inviter.totalReferralEarnings = roundMoney(
          (inviter.totalReferralEarnings || 0) + commission
        );

        if (!Array.isArray(inviter.invitedUsers)) inviter.invitedUsers = [];
        let invitedEntry = inviter.invitedUsers.find(
          (entry) => entry.username === buyer.username
        );
        if (!invitedEntry) {
          invitedEntry = {
            username: buyer.username,
            displayName: buyer.displayName,
            joinedAt: buyer.createdAt || nowIso,
            totalPurchases: 0,
            totalCommissionEarned: 0
          };
          inviter.invitedUsers.push(invitedEntry);
        }
        invitedEntry.totalPurchases = roundMoney(
          (invitedEntry.totalPurchases || 0) + cartSum.totalPrice
        );
        invitedEntry.totalCommissionEarned = roundMoney(
          (invitedEntry.totalCommissionEarned || 0) + commission
        );

        inviter.state.transactions.push({
          id: `TX-REF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'referral',
          refId: `REF-${orderId}`,
          title: 'Referral Commission',
          subtitle: `${buyer.displayName} (@${buyer.username}) • ${itemSummary} (${formatPHP(cartSum.totalPrice)})`,
          amount: commission,
          balanceImpact: 'credit',
          timestamp: nowIso
        });
        saveUsers(users);
      }
    }

    // Clear cart & form inputs
    state.cart = [];
    els.checkoutForm.reset();
    saveState();
    renderAll();

    showReceiptModal(orderRecord);
    showToast(
      `Order ${orderId} Placed!`,
      `${formatPHP(orderRecord.totalPrice)} credited to your wallet. Earning ${formatPHP(orderRecord.combinedDaily)}/day.`,
      'success',
      4500
    );
  }

  function showReceiptModal(order) {
    const itemsHtml = order.items
      .map(
        (item) => `
          <div class="receipt-line">
            <div>
              <strong>${escapeHtml(item.name)}</strong> &times; ${item.qty}
              <span class="receipt-line-sub tabular">+${formatPHP(item.lineDaily)}/day (25%/day)</span>
            </div>
            <strong class="tabular">${formatPHP(item.lineTotal)}</strong>
          </div>
        `
      )
      .join('');

    els.receiptBody.innerHTML = `
      <div class="receipt-meta-grid">
        <div class="receipt-meta-item">
          <span class="receipt-meta-lbl">Order ID</span>
          <span class="receipt-meta-val tabular">${escapeHtml(order.orderId)}</span>
        </div>
        <div class="receipt-meta-item">
          <span class="receipt-meta-lbl">Date</span>
          <span class="receipt-meta-val">${escapeHtml(formatDateTime(order.createdAt))}</span>
        </div>
        <div class="receipt-meta-item">
          <span class="receipt-meta-lbl">Account</span>
          <span class="receipt-meta-val">${escapeHtml(order.customerName)}</span>
        </div>
        <div class="receipt-meta-item">
          <span class="receipt-meta-lbl">Wallet Credit</span>
          <span class="receipt-meta-val">${escapeHtml(order.paymentMethod)}</span>
        </div>
        <div class="receipt-meta-item">
          <span class="receipt-meta-lbl">Status</span>
          <span class="receipt-meta-val" style="color: var(--green);">Activated Immediately</span>
        </div>
      </div>

      <div class="receipt-items">
        ${itemsHtml}
      </div>

      <div class="receipt-totals">
        <div class="receipt-total-row is-grand">
          <span>Credited to Wallet</span>
          <span class="tabular">+${formatPHP(order.totalPrice)}</span>
        </div>
        <div class="receipt-total-row is-earn">
          <span>Combined Daily Earnings</span>
          <span class="tabular">+${formatPHP(order.combinedDaily)}/day</span>
        </div>
      </div>
    `;

    openModal(els.receiptModal);
  }

  /* ==================== SIMULATE NEXT DAY (+24h) ==================== */
  function simulateNextDay() {
    if (state.activeProducts.length === 0) {
      showToast(
        'No Active Products',
        'Purchase at least one seafood pack in the Shop to simulate daily earnings.',
        'warning'
      );
      return;
    }

    state.totalDaysSimulated += 1;
    const dayNum = state.totalDaysSimulated;
    const nowIso = new Date().toISOString();
    let totalCredited = 0;

    state.activeProducts.forEach((lot, idx) => {
      const payout = roundMoney(lot.dailyEarning * lot.qty);
      lot.daysCredited = (lot.daysCredited || 0) + 1;
      lot.accumulatedEarnings = roundMoney((lot.accumulatedEarnings || 0) + payout);
      state.walletBalance = roundMoney(state.walletBalance + payout);
      totalCredited = roundMoney(totalCredited + payout);

      state.transactions.push({
        id: `TX-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        type: 'earning',
        refId: `DAY-${String(dayNum).padStart(2, '0')}`,
        title: `Daily Earning: ${lot.name}`,
        subtitle: `${lot.qty} unit${lot.qty === 1 ? '' : 's'} (${lot.orderId}) • 25% daily payout`,
        amount: payout,
        balanceImpact: 'credit',
        timestamp: nowIso
      });
    });

    saveState();
    renderAll();

    showToast(
      `Day ${dayNum} Simulated (+24h)`,
      `Credited ${formatPHP(totalCredited)} across ${state.activeProducts.length} active product${state.activeProducts.length === 1 ? '' : 's'} to your Wallet.`,
      'success',
      4200
    );
  }

  /* ==================== CASH-IN (TOP UP) ==================== */
  function clearCashinErrors() {
    els.errorCashinAmount.textContent = '';
    els.errorCashinNumber.textContent = '';
    els.cashinAmount.classList.remove('is-invalid');
    els.cashinNumber.classList.remove('is-invalid');
  }

  function handleCashinSubmit(event) {
    event.preventDefault();
    clearCashinErrors();

    const methodRadio = els.cashinForm.querySelector('input[name="cashinMethod"]:checked');
    const method = methodRadio ? methodRadio.value : 'GCash';
    const amountVal = parseFloat(els.cashinAmount.value);
    const numberRaw = els.cashinNumber.value.trim();

    let hasError = false;

    if (isNaN(amountVal) || roundMoney(amountVal) < CASHIN_MIN || roundMoney(amountVal) > CASHIN_MAX) {
      els.errorCashinAmount.textContent = `Enter a top-up amount between ${formatPHP(CASHIN_MIN)} and ${formatPHP(CASHIN_MAX)}.`;
      els.cashinAmount.classList.add('is-invalid');
      hasError = true;
    }

    if (!isValidPhMobile(numberRaw)) {
      els.errorCashinNumber.textContent = `Enter a valid ${method} mobile number (e.g., 0917 123 4567).`;
      els.cashinNumber.classList.add('is-invalid');
      hasError = true;
    }

    if (hasError) {
      showToast('Cash-In Validation Failed', 'Please check your top-up amount (₱300–₱5,000) and mobile number.', 'error');
      return;
    }

    const amount = roundMoney(amountVal);
    const refId = `TOP-${state.nextCashinNumber++}`;
    const displayNum = formatDisplayMobile(numberRaw);
    const nowIso = new Date().toISOString();

    state.walletBalance = roundMoney(state.walletBalance + amount);
    state.transactions.push({
      id: `TX-TOP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'cashin',
      refId,
      title: `Cash-In via ${method}`,
      subtitle: `From ${displayNum} (${method})`,
      amount,
      balanceImpact: 'credit',
      timestamp: nowIso
    });

    els.cashinForm.reset();
    saveState();
    renderAll();

    showToast(
      'Wallet Topped Up!',
      `${formatPHP(amount)} via ${method} credited to your wallet (${refId}).`,
      'success',
      4200
    );
  }

  /* ==================== DEFAULT PAYOUT WALLET ==================== */
  function clearPayoutWalletErrors() {
    els.errorPayoutWallet.textContent = '';
    els.payoutWalletNumber.classList.remove('is-invalid');
  }

  function handlePayoutWalletSubmit(event) {
    event.preventDefault();
    clearPayoutWalletErrors();

    const pw = getPayoutWalletMeta();
    if (!pw.canChange) {
      els.errorPayoutWallet.textContent =
        `Daily limit reached (${MAX_PAYOUT_WALLET_CHANGES_PER_DAY}/${MAX_PAYOUT_WALLET_CHANGES_PER_DAY}). Try again tomorrow.`;
      showToast(
        'Daily Change Limit Reached',
        'You can only change your payout wallet 2 times per day.',
        'warning'
      );
      return;
    }

    const providerRadio = els.payoutWalletForm.querySelector('input[name="payoutProvider"]:checked');
    const provider = providerRadio ? providerRadio.value : 'GCash';
    const rawNumber = els.payoutWalletNumber.value.trim();

    if (!isValidPhMobile(rawNumber)) {
      els.errorPayoutWallet.textContent =
        `Enter a valid ${provider} mobile number (e.g., 0917 123 4567).`;
      els.payoutWalletNumber.classList.add('is-invalid');
      showToast('Invalid Number', `Enter a valid PH mobile number for ${provider}.`, 'error');
      return;
    }

    const displayNum = formatDisplayMobile(rawNumber);
    const sameProvider = pw.isConfigured && pw.provider === provider;
    const sameNumber =
      pw.isConfigured && normalizePhMobile(pw.number) === normalizePhMobile(displayNum);

    if (sameProvider && sameNumber) {
      showToast(
        'No Changes Made',
        `Your default payout wallet is already ${provider} (${displayNum}).`,
        'info'
      );
      return;
    }

    const isInitial = !pw.isConfigured;
    const nextCount = isInitial ? 0 : pw.changesUsedToday + 1;
    const nowIso = new Date().toISOString();

    state.payoutWallet = {
      provider,
      number: displayNum,
      updatedAt: nowIso,
      changesDate: pw.todayKey,
      changesCount: nextCount
    };

    saveState();
    els.payoutWalletNumber.blur();
    renderAll();

    const remaining = Math.max(0, MAX_PAYOUT_WALLET_CHANGES_PER_DAY - nextCount);
    showToast(
      isInitial ? 'Default Payout Wallet Saved' : 'Payout Wallet Updated',
      isInitial
        ? `${provider} (${displayNum}) will be used for withdrawals. (${MAX_PAYOUT_WALLET_CHANGES_PER_DAY} changes left today)`
        : `Updated to ${provider} (${displayNum}). ${remaining} of ${MAX_PAYOUT_WALLET_CHANGES_PER_DAY} change${remaining === 1 ? '' : 's'} left today.`,
      'success',
      4200
    );
  }

  /* ==================== WITHDRAW TO DEFAULT PAYOUT WALLET ==================== */
  function clearWithdrawErrors() {
    els.errorWithdrawAmount.textContent = '';
    els.errorWithdrawWallet.textContent = '';
    els.withdrawAmount.classList.remove('is-invalid');
  }

  function handleWithdrawSubmit(event) {
    event.preventDefault();
    clearWithdrawErrors();

    const pw = getPayoutWalletMeta();
    const amountVal = parseFloat(els.withdrawAmount.value);

    let hasError = false;

    if (!pw.isConfigured) {
      els.errorWithdrawWallet.textContent =
        'Please set your default GCash or Maya payout wallet above before withdrawing.';
      hasError = true;
    }

    if (isNaN(amountVal) || roundMoney(amountVal) < WITHDRAW_MIN) {
      els.errorWithdrawAmount.textContent = `Minimum withdrawal is ${formatPHP(WITHDRAW_MIN)}.`;
      els.withdrawAmount.classList.add('is-invalid');
      hasError = true;
    } else if (roundMoney(amountVal) > state.walletBalance) {
      els.errorWithdrawAmount.textContent = `Insufficient balance. Maximum available is ${formatPHP(state.walletBalance)}.`;
      els.withdrawAmount.classList.add('is-invalid');
      hasError = true;
    }

    if (hasError) {
      showToast(
        'Withdrawal Validation Failed',
        !pw.isConfigured
          ? 'Set your default GCash or Maya payout wallet first.'
          : 'Please check your withdrawal amount (min ₱100).',
        'error'
      );
      return;
    }

    const amount = roundMoney(amountVal);
    const refId = `WDR-${state.nextWithdrawNumber++}`;
    const provider = pw.provider;
    const displayNum = pw.number;
    const nowIso = new Date().toISOString();

    state.walletBalance = roundMoney(state.walletBalance - amount);
    state.transactions.push({
      id: `TX-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'withdrawal',
      refId,
      title: `${provider} Withdrawal`,
      subtitle: `To ${provider} ${displayNum} • Pending Admin Approval`,
      payoutProvider: provider,
      payoutNumber: displayNum,
      gcashNumber: displayNum,
      status: 'pending',
      amount,
      balanceImpact: 'debit',
      timestamp: nowIso
    });

    els.withdrawForm.reset();
    saveState();
    renderAll();

    showToast(
      'Withdrawal Submitted',
      `${formatPHP(amount)} to ${provider} ${displayNum} (${refId}) is pending Admin approval.`,
      'info',
      4500
    );
  }

  /* ==================== ADMIN WITHDRAWAL CONTROL ==================== */
  function handleAdminWithdrawalAction(action, key) {
    if (!isCurrentUserAdmin() || !key) return;
    users = loadUsers();
    const sepIdx = key.indexOf('|');
    if (sepIdx === -1) return;
    const targetUsername = key.slice(0, sepIdx);
    const txId = key.slice(sepIdx + 1);

    const targetUser = getUserByUsername(targetUsername);
    if (!targetUser) return;
    targetUser.state = normalizeState(targetUser.state);

    const tx = targetUser.state.transactions.find(
      (item) => item.id === txId && item.type === 'withdrawal'
    );
    if (!tx || (tx.status || 'approved') !== 'pending') return;

    const adminUser = getCurrentUser();
    const nowIso = new Date().toISOString();
    const providerLabel = tx.payoutProvider || 'GCash';
    const walletLabel = `${providerLabel} ${tx.payoutNumber || tx.gcashNumber || ''}`.trim();

    if (action === 'approve') {
      const payoutRef = `PAY-${tx.refId}`;
      tx.status = 'approved';
      tx.payoutGranted = true;
      tx.payoutRef = payoutRef;
      tx.reviewedAt = nowIso;
      tx.reviewedBy = adminUser ? adminUser.username : 'admin';
      tx.subtitle = `To ${walletLabel} • Payout Granted (${payoutRef})`;
      showToast(
        'Withdrawal Approved & Granted',
        `${formatPHP(tx.amount)} payout granted to ${walletLabel} for @${targetUser.username} (${payoutRef}).`,
        'success',
        4500
      );
    } else if (action === 'reject') {
      tx.status = 'rejected';
      tx.reviewedAt = nowIso;
      tx.reviewedBy = adminUser ? adminUser.username : 'admin';
      tx.subtitle = `To ${walletLabel} • Rejected & Refunded`;

      // Refund held amount back to the user's wallet
      targetUser.state.walletBalance = roundMoney(
        (targetUser.state.walletBalance || 0) + tx.amount
      );
      targetUser.state.transactions.push({
        id: `TX-RFD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'refund',
        refId: `RFD-${tx.refId}`,
        title: 'Withdrawal Refunded',
        subtitle: `Rejected request ${tx.refId} returned to wallet`,
        amount: tx.amount,
        balanceImpact: 'credit',
        timestamp: nowIso
      });

      showToast(
        'Withdrawal Rejected & Refunded',
        `${formatPHP(tx.amount)} returned to @${targetUser.username}'s wallet.`,
        'warning'
      );
    }

    if (adminUser && adminUser.username === targetUser.username) {
      state = normalizeState(targetUser.state);
    }

    saveUsers(users);
    renderAll();
  }

  /* ==================== MODALS & RESET DEMO DATA ==================== */
  function openModal(modalEl) {
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
    if (els.receiptModal.hidden && els.resetModal.hidden) {
      document.body.style.overflow = '';
    }
  }

  function performResetDemoData() {
    const activeUser = getCurrentUser();
    if (!activeUser || activeUser.username === DEFAULT_CREDENTIALS.username) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    }
    state = createDefaultState();
    Object.keys(shopQuantities).forEach((k) => {
      shopQuantities[k] = 1;
    });
    txFilter = 'all';
    txSortNewest = true;
    clearCheckoutErrors();
    clearCashinErrors();
    clearPayoutWalletErrors();
    clearWithdrawErrors();
    els.checkoutForm.reset();
    els.cashinForm.reset();
    els.payoutWalletForm.reset();
    els.withdrawForm.reset();
    saveState();
    closeModal(els.resetModal);
    switchTab('shop');
    showToast(
      'Demo Data Reset',
      'localStorage cleared. Wallet, products, and transactions are fresh.',
      'info',
      3800
    );
  }

  /* ==================== EVENT BINDING ==================== */
  function bindEvents() {
    // Auth events
    els.showLoginTabBtn.addEventListener('click', () => setAuthMode('login'));
    els.showRegisterTabBtn.addEventListener('click', () => setAuthMode('register'));
    els.loginForm.addEventListener('submit', handleLoginSubmit);
    els.registerForm.addEventListener('submit', handleRegisterSubmit);
    els.logoutBtn.addEventListener('click', handleLogout);
    els.togglePasswordBtn.addEventListener('click', () => {
      setPasswordVisibility(els.loginPassword.type === 'password');
    });
    els.toggleRegPasswordBtn.addEventListener('click', () => {
      setRegPasswordVisibility(els.regPassword.type === 'password');
    });
    els.fillDemoCredsBtn.addEventListener('click', () => {
      setAuthMode('login');
      clearLoginErrors();
      els.loginUsername.value = DEFAULT_CREDENTIALS.username;
      els.loginPassword.value = DEFAULT_CREDENTIALS.password;
      showToast('Demo User Filled', 'Click Sign In to continue.', 'info', 2500);
    });
    if (els.fillAdminCredsBtn) {
      els.fillAdminCredsBtn.addEventListener('click', () => {
        setAuthMode('login');
        clearLoginErrors();
        els.loginUsername.value = DEFAULT_ADMIN_CREDENTIALS.username;
        els.loginPassword.value = DEFAULT_ADMIN_CREDENTIALS.password;
        showToast('Demo Admin Filled', 'Click Sign In to access the Admin Dashboard.', 'info', 2500);
      });
    }

    // Copy Invite Link button
    els.copyInviteLinkBtn.addEventListener('click', async () => {
      const link = els.inviteLinkInput.value;
      if (!link) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(link);
        } else {
          els.inviteLinkInput.select();
          document.execCommand('copy');
        }
        showToast('Invite link copied!', 'Share it with friends to earn commission.', 'success');
      } catch {
        els.inviteLinkInput.select();
        showToast('Select & Copy', 'Press Ctrl+C to copy your invite link.', 'info');
      }
    });

    // Theme toggles (login screen & header)
    els.themeToggleBtns.forEach((btn) => {
      btn.addEventListener('click', toggleTheme);
    });

    // Navigation clicks
    els.brandHomeBtn.addEventListener('click', () => switchTab('shop'));
    els.headerWalletPill.addEventListener('click', () => switchTab('wallet'));
    els.heroGoCartBtn.addEventListener('click', () => switchTab('cart'));
    els.heroGoDashboardBtn.addEventListener('click', () => switchTab('products'));
    els.cartContinueBtn.addEventListener('click', () => switchTab('shop'));
    els.emptyShopBtn.addEventListener('click', () => switchTab('shop'));
    els.activeGoShopBtn.addEventListener('click', () => switchTab('shop'));

    els.allNavTabs.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Shop Grid Delegation
    els.productGrid.addEventListener('click', (e) => {
      const decBtn = e.target.closest('[data-shop-dec]');
      const incBtn = e.target.closest('[data-shop-inc]');
      const addBtn = e.target.closest('[data-add-cart]');
      const buyBtn = e.target.closest('[data-buy-now]');

      if (decBtn) {
        const id = decBtn.dataset.shopDec;
        shopQuantities[id] = clampQty((shopQuantities[id] || 1) - 1);
        updateShopCardQtyUI(id);
      } else if (incBtn) {
        const id = incBtn.dataset.shopInc;
        shopQuantities[id] = clampQty((shopQuantities[id] || 1) + 1);
        updateShopCardQtyUI(id);
      } else if (addBtn) {
        const id = addBtn.dataset.addCart;
        addToCart(id, shopQuantities[id] || 1, false);
      } else if (buyBtn) {
        const id = buyBtn.dataset.buyNow;
        addToCart(id, shopQuantities[id] || 1, true);
      }
    });

    els.productGrid.addEventListener('change', (e) => {
      const qtyInput = e.target.closest('[data-shop-qty]');
      if (!qtyInput) return;
      const id = qtyInput.dataset.shopQty;
      shopQuantities[id] = clampQty(qtyInput.value);
      updateShopCardQtyUI(id);
    });

    // Cart List Delegation
    els.cartList.addEventListener('click', (e) => {
      const decBtn = e.target.closest('[data-cart-dec]');
      const incBtn = e.target.closest('[data-cart-inc]');
      const remBtn = e.target.closest('[data-cart-remove]');

      if (decBtn) {
        const id = decBtn.dataset.cartDec;
        const entry = state.cart.find((i) => i.productId === id);
        if (entry) updateCartQty(id, entry.qty - 1);
      } else if (incBtn) {
        const id = incBtn.dataset.cartInc;
        const entry = state.cart.find((i) => i.productId === id);
        if (entry) updateCartQty(id, entry.qty + 1);
      } else if (remBtn) {
        removeFromCart(remBtn.dataset.cartRemove);
      }
    });

    els.cartList.addEventListener('change', (e) => {
      const qtyInput = e.target.closest('[data-cart-qty]');
      if (!qtyInput) return;
      updateCartQty(qtyInput.dataset.cartQty, qtyInput.value);
    });

    els.clearCartBtn.addEventListener('click', clearCart);

    // Checkout form submit
    els.checkoutForm.addEventListener('submit', handleCheckoutSubmit);

    // Simulate Next Day (+24h)
    els.simulateDayBtn.addEventListener('click', simulateNextDay);

    // Cash-in form submit & quick preset chips
    els.cashinForm.addEventListener('submit', handleCashinSubmit);
    els.cashinForm.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cashin-amount]');
      if (!chip) return;
      const val = Number(chip.dataset.cashinAmount);
      if (!isNaN(val)) {
        els.cashinAmount.value = val.toFixed(2);
        els.errorCashinAmount.textContent = '';
        els.cashinAmount.classList.remove('is-invalid');
      }
    });

    // Default Payout Wallet form submit
    els.payoutWalletForm.addEventListener('submit', handlePayoutWalletSubmit);

    // Withdraw form submit, quick chips & shortcut to set/change wallet
    els.withdrawForm.addEventListener('submit', handleWithdrawSubmit);
    els.withdrawForm.addEventListener('click', (e) => {
      if (e.target.closest('#goSetPayoutWalletBtn')) {
        els.payoutWalletForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (!els.payoutWalletNumber.disabled) {
          setTimeout(() => els.payoutWalletNumber.focus({ preventScroll: true }), 180);
        }
        return;
      }
      const chip = e.target.closest('[data-quick-amount]');
      if (!chip) return;
      const val = chip.dataset.quickAmount;
      if (val === 'max') {
        els.withdrawAmount.value = state.walletBalance > 0 ? state.walletBalance.toFixed(2) : '';
        if (state.walletBalance <= 0) {
          showToast('Empty Wallet', 'Top up or simulate a day first to withdraw funds.', 'info');
        } else if (state.walletBalance < WITHDRAW_MIN) {
          showToast(
            'Below Minimum Withdrawal',
            `Your balance (${formatPHP(state.walletBalance)}) is below the ${formatPHP(WITHDRAW_MIN)} minimum.`,
            'warning'
          );
        }
      } else {
        els.withdrawAmount.value = Number(val).toFixed(2);
      }
      els.errorWithdrawAmount.textContent = '';
      els.withdrawAmount.classList.remove('is-invalid');
    });

    // Transaction filters & sort
    els.txFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        txFilter = btn.dataset.txFilter;
        renderWallet();
      });
    });

    els.txSortToggleBtn.addEventListener('click', () => {
      txSortNewest = !txSortNewest;
      renderWallet();
    });

    // Admin filters, search & withdrawal actions
    els.adminFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        adminFilter = btn.dataset.adminFilter;
        renderAdmin();
      });
    });

    if (els.adminSearchInput) {
      els.adminSearchInput.addEventListener('input', () => {
        adminSearchQuery = els.adminSearchInput.value;
        renderAdmin();
      });
    }

    if (els.adminWithdrawTableBody) {
      els.adminWithdrawTableBody.addEventListener('click', (e) => {
        const approveBtn = e.target.closest('[data-admin-approve]');
        const rejectBtn = e.target.closest('[data-admin-reject]');
        if (approveBtn) {
          handleAdminWithdrawalAction('approve', approveBtn.dataset.adminApprove);
        } else if (rejectBtn) {
          handleAdminWithdrawalAction('reject', rejectBtn.dataset.adminReject);
        }
      });
    }

    // Receipt modal buttons
    els.receiptContinueBtn.addEventListener('click', () => {
      closeModal(els.receiptModal);
      switchTab('shop');
    });
    els.receiptDashboardBtn.addEventListener('click', () => {
      closeModal(els.receiptModal);
      switchTab('products');
    });

    // Reset Demo Data modal
    els.resetDemoBtn.addEventListener('click', () => openModal(els.resetModal));
    els.cancelResetBtn.addEventListener('click', () => closeModal(els.resetModal));
    els.confirmResetBtn.addEventListener('click', performResetDemoData);

    // Backdrop click closes modals
    [els.receiptModal, els.resetModal].forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(modal);
      });
    });

    // Escape key closes modals
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!els.receiptModal.hidden) closeModal(els.receiptModal);
      if (!els.resetModal.hidden) closeModal(els.resetModal);
    });

    // Keep user & admin views synced across browser tabs
    window.addEventListener('storage', (e) => {
      if (e.key !== USERS_KEY) return;
      users = loadUsers();
      const activeUser = getCurrentUser();
      if (activeUser) {
        state = normalizeState(activeUser.state);
        renderAll();
      }
    });
  }

  function updateShopCardQtyUI(productId) {
    const prod = getProductById(productId);
    if (!prod) return;
    const qty = shopQuantities[productId] || 1;
    const input = els.productGrid.querySelector(`[data-shop-qty="${productId}"]`);
    const preview = els.productGrid.querySelector(`[data-qty-preview="${productId}"]`);
    if (input) input.value = String(qty);
    if (preview) {
      preview.textContent =
        qty > 1 ? `Total: ${formatPHP(prod.dailyEarning * qty)}/day` : 'Rate: 25%/day flat';
    }
  }

  /* ==================== INIT ==================== */
  function init() {
    initTheme();
    capturePendingRefFromUrl();
    bindEvents();
    if (getPendingRefCode() && !getCurrentUser()) {
      setAuthMode('register');
    } else {
      syncPendingReferralUI();
    }
    updateAuthUI();
  }

  init();
})();
