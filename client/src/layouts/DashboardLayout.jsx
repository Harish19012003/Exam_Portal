import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { AppFooter } from '../components/AppFooter/AppFooter';
import { examIdFromUrl, examPath } from '../pages/exams/examUrl';
import { useExamsList } from '../hooks/useExamsQuery';
import {
  DeviceMasterBioExamProvider,
  useDeviceMasterBioExam,
} from '../hooks/useDeviceMasterBioExam.jsx';
import { usePlatformSettings } from '../hooks/usePlatformSettings';
import { SectionErrorBoundary } from '../components/ErrorPage/ErrorPage';
import { Megaphone } from 'lucide-react';
import { optimizedAvatarUrl } from '../utils/avatarImage';
import { Outlet, NavLink, useNavigate, useLocation, Link } from 'react-router-dom';
import { useSocketManager } from '../hooks/useSocket';
import { apiClient } from '../api/client';
import { useAccess, clearAccessCache } from '../hooks/useAccess';
import { useRememberRouteParams } from '../hooks/useUrlListState';
import { NetworkIndicator } from '../components/ui/NetworkIndicator';
import { NotificationDropdown } from '../components/ui/NotificationDropdown';
import {
  LayoutDashboard,
  LayoutGrid,
  FileText,
  CalendarCheck,
  GraduationCap,
  Database,
  DatabaseZap,
  Package,
  PackageOpen,
  ShieldCheck,
  TableProperties,
  Table2,
  Users,
  Menu,
  ChevronLeft,
  Crown,
  LogOut,
  ChevronRight,
  User,
  UserCheck,
  Shield,
  Sun,
  Moon,
  CircleHelp,
  BookOpen,
  Bug,
  Settings,
  Settings2,
  Zap,
  MapPin,
  Map,
  MapPinned,
  BookUser,
  ClipboardList,
  Minus,
  Plus,
  CalendarClock,
  PhoneCall,
  UsersRound,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { ExamSwitcher } from './ExamSwitcher';
import { HelpModal } from '../components/HelpModal/HelpModal';
import { FeedbackModal } from '../components/Feedback/FeedbackModal';
import {
  PlatformStageChip,
  ReleaseInfoModal,
} from '../components/PlatformRelease';
import { useReleaseInfoPrompt } from '../components/PlatformRelease/useReleaseInfoPrompt';
import { optimizedLogoUrl, preferBrandingUrl } from '../utils/brandingImage';
import { useLocalBranding } from '../hooks/useLocalBranding';
import { isBioMetricService, isVerificationService } from '../utils/bioService';
import { deviceMasterTableId, examViewTableId } from '@exam-view/shared';

const deviceTabTableId = (tab) => {
  if (tab === 'devices') return 'devices';
  if (tab === 'center-csr-matching') return 'center_csr_matching';
  return deviceMasterTableId(tab);
};
const canSeeDeviceTab = (can, tab) => can(deviceTabTableId(tab), 'view') || can('devices', 'configure');
import { pick } from '../pages/exams/examLabel';
import {
  DEFAULT_DEVICE_MASTER_VIEW,
  DEVICE_MASTER_VIEWS,
  deviceMasterPath,
} from '../pages/deviceMasterViews';
import './DashboardLayout.css';
import './ExamSidebar.css';

/** Shown under "Exams" while an exam is open. */
const EXAM_SUB_ITEMS = [
  { tab: 'center-list', label: 'Center list', icon: MapPin },
  { tab: 'bio-address', label: 'Bio Address', icon: BookUser, bioOnly: true },
  { tab: 'op-guard-list', label: 'Op/Guard List', icon: UsersRound, hideForVerification: true },
  { tab: 'mock-day', label: 'Mock Day', icon: ClipboardList },
  { tab: 'tv-data', label: 'TV Data', icon: Monitor, bioOnly: true },
  { tab: 'operator-guard-calling', label: 'Op/Guard Calling', icon: PhoneCall },
  { tab: 'exam-day', label: 'Exam Day', icon: CalendarClock },
  { tab: 'map-view', label: 'Map view', icon: Map },
];
/** Param + Center-CSR stay pinned; remaining tabs sit under collapsible Reports. */
const DM_PINNED_TABS = ['devices', 'center-csr-matching'];
const DM_PINNED_VIEWS = DM_PINNED_TABS
  .map((tab) => DEVICE_MASTER_VIEWS.find((v) => v.tab === tab))
  .filter(Boolean);
const DM_REPORT_VIEWS = DEVICE_MASTER_VIEWS.filter((v) => !DM_PINNED_TABS.includes(v.tab));
const DM_REPORTS_OPEN_KEY = 'xs:dmReportsOpen';

// Top-level pages whose inner tab/section is restored when re-opened from the sidebar.
const REMEMBERED_PATHS = ['/settings', '/vendors', '/consignees', '/device-master', '/seq-view', '/locations', '/tables'];
const DEFAULT_DEVICE_MASTER_PATH = deviceMasterPath(DEFAULT_DEVICE_MASTER_VIEW);

const NAV_ITEMS = [
  {
    to: '/dashboard',
    page: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    activeIcon: LayoutGrid,
    end: true,
  },
  {
    to: '/exams',
    page: 'exams',
    label: 'Exams',
    icon: FileText,
    activeIcon: GraduationCap,
  },
  {
    to: '/device-master',
    page: 'device_master',
    label: 'Device Master',
    icon: Smartphone,
    activeIcon: Smartphone,
  },
  {
    to: '/vendors',
    page: 'vendors',
    label: 'Vendor Data',
    icon: Database,
    activeIcon: DatabaseZap,
  },
  {
    to: '/consignees',
    page: 'consignees',
    label: 'Consignee DB',
    icon: Package,
    activeIcon: PackageOpen,
  },
  {
    to: '/seq-view',
    page: 'seq_view',
    label: 'SeqView',
    icon: ShieldCheck,
    activeIcon: ShieldCheck,
  },
  {
    to: '/locations',
    page: 'locations',
    label: 'Location DB',
    icon: MapPinned,
    activeIcon: MapPinned,
  },
  {
    to: '/tables',
    page: 'tables',
    label: 'Dynamic Table',
    icon: TableProperties,
    activeIcon: Table2,
  },
];

export const DashboardLayout = () => (
  <DeviceMasterBioExamProvider>
    <DashboardLayoutInner />
  </DeviceMasterBioExamProvider>
);

const DashboardLayoutInner = () => {
  // Initialize and hold the global socket connection
  useSocketManager();
  useRememberRouteParams();
  const navigate = useNavigate();
  const location = useLocation();
  const avatarRef = useRef(null);

  const [isExpanded, setIsExpanded] = useState(() => {
    try {
      return localStorage.getItem('sidebarExpanded') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setIsExpanded((prev) => {
      try {
        localStorage.setItem('sidebarExpanded', String(!prev));
      } catch {
        // ignore storage errors
      }
      return !prev;
    });
  };
  const { ready: accessReady, canPage, can, me } = useAccess();
  // Until permissions load, show the full menu; the server still blocks anything not allowed.
  const navItems = accessReady ? NAV_ITEMS.filter((item) => canPage(item.page)) : NAV_ITEMS;
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = () => setMobileOpen(false);
  // Mobile drawer is always the full labeled menu — never the desktop collapsed rail.
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const sidebarExpanded = isExpanded || isMobileViewport;
  /** Collapsed rail hides labels — expand so Exams / Device Master sub-items are visible. */
  const expandForSubnav = useCallback(() => {
    setMobileOpen(false);
    setIsExpanded((prev) => {
      if (prev) return prev;
      if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 768px)').matches) {
        return prev;
      }
      try {
        localStorage.setItem('sidebarExpanded', 'true');
      } catch {
        // ignore storage errors
      }
      return true;
    });
  }, []);

  // Remember where the user was inside each page (tabs/sections live in the query string) so the
  // sidebar links return there instead of the first tab. UI preference only (sessionStorage), not data.
  const [lastUrls, setLastUrls] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('xs:lastUrls') || '{}'); } catch { return {}; }
  });
  useEffect(() => {
    const base = '/' + (location.pathname.split('/')[1] || '');
    if (!REMEMBERED_PATHS.includes(base)) return;
    const url = location.pathname + location.search;
    setLastUrls((prev) => {
      if (prev[base] === url) return prev;
      const next = { ...prev, [base]: url };
      try { sessionStorage.setItem('xs:lastUrls', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [location.pathname, location.search]);
  const settingsLink = lastUrls['/settings'] || '/settings';

  /** Device Master → Reports group: remember open/closed; force open when a report tab is active. */
  const [dmReportsOpen, setDmReportsOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(DM_REPORTS_OPEN_KEY);
      if (stored === null) return true;
      return stored === 'true';
    } catch {
      return true;
    }
  });
  const dmPathNorm = location.pathname.replace(/\/$/, '');
  const dmOnReportTab = DM_REPORT_VIEWS.some((v) => dmPathNorm === deviceMasterPath(v.tab));
  useEffect(() => {
    if (!dmOnReportTab) return;
    setDmReportsOpen(true);
    try {
      localStorage.setItem(DM_REPORTS_OPEN_KEY, 'true');
    } catch {
      /* ignore */
    }
  }, [dmOnReportTab]);
  const toggleDmReports = useCallback(() => {
    setDmReportsOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DM_REPORTS_OPEN_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  // Pages with a drill-down (e.g. /exams/:id) set the trailing breadcrumb label here.
  // The label is remembered together with the exam it belongs to, so switching sections of the same
  // exam (which remounts the page) keeps the name on screen instead of flashing "Exam".
  const [tailState, setTailState] = useState({ text: null, forId: null });
  const setBreadcrumbTail = useCallback((text, forId = null) => setTailState({ text, forId }), []);
  // A page can portal its own control into the top bar (left of the clock).
  const [topbarSlot, setTopbarSlot] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark';
  });

  // Re-read the cached user when the profile page saves (name / photo) so the sidebar updates at once.
  const [, setUserTick] = useState(0);
  useEffect(() => {
    const onUpdated = () => setUserTick((n) => n + 1);
    window.addEventListener('user-profile-updated', onUpdated);
    return () => window.removeEventListener('user-profile-updated', onUpdated);
  }, []);
  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  })();

  const isPrimaryAdmin = Boolean(currentUser.is_primary);
  const avatarLetter = (currentUser.first_name?.[0] || currentUser.email?.[0] || 'A').toUpperCase();
  const displayName = [currentUser.first_name, currentUser.last_name].filter(Boolean).join(' ') || currentUser.email || 'User';
  const roleDisplay = currentUser.role ? currentUser.role.replace(/_/g, ' ').toUpperCase() : 'USER';

  // Update clock every minute
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // The full-screen template windows have their own light/dark switch; keep this state in step with it.
  useEffect(() => {
    const onThemeChanged = (e) => setIsDarkMode(e.detail === 'dark');
    window.addEventListener('theme-changed', onThemeChanged);
    return () => window.removeEventListener('theme-changed', onThemeChanged);
  }, []);

  // Handle dark mode toggle (data-theme for app CSS + .dark for Tailwind dark: variants)
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const formatTime = (date) => {
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  const handleLogout = async (e) => {
    e?.stopPropagation();
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // ignore network errors if server is down or unreachable
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
      localStorage.removeItem('sessionActive');
      localStorage.removeItem('accessCache');
      clearAccessCache();
      navigate('/login');
    }
  };

  const getBreadcrumb = () => {
    const path = location.pathname.replace(/\/$/, '');
    if (/^\/exams\/[^/]+(\/[^/]+)?$/.test(path)) {
      const pageExamId = examIdFromUrl(decodeURIComponent(path.split('/')[2]));
      const tail = tailState.forId === pageExamId ? tailState.text : null;
      return { label: 'Exams', icon: GraduationCap, to: '/exams', tail: tail || 'Exam' };
    }
    if (path === '/dashboard/exams' || path === '/exams') {
      return { label: 'Exams', icon: GraduationCap };
    }
    if (path === '/exam-day') {
      return { label: 'Exam Day', icon: CalendarCheck };
    }
    if (path === '/device-master' || path.startsWith('/device-master/')) {
      return {
        label: 'Device Master',
        icon: Smartphone,
        to: '/device-master',
        bioExamSwitcher: true,
        tail: 'Bio exam',
      };
    }
    if (path === '/dashboard/vendors' || path === '/vendors') {
      return { label: 'Vendor Data', icon: DatabaseZap };
    }
    if (path === '/dashboard/consignees' || path === '/consignees') {
      return { label: 'Consignee DB', icon: PackageOpen };
    }
    if (path === '/seq-view') {
      return { label: 'SeqView', icon: ShieldCheck };
    }
    if (path === '/locations') {
      return { label: 'Location DB', icon: MapPinned };
    }
    if (path === '/dashboard/users' || path === '/users') {
      return { label: 'Settings / Users & Roles', icon: Users };
    }
    if (path === '/dashboard/tables' || path === '/tables') {
      return { label: 'Dynamic Table', icon: Table2 };
    }
    if (path === '/dashboard/profile' || path === '/profile') {
      return { label: 'Profile & Security', icon: UserCheck };
    }
    if (path === '/docs') {
      return { label: 'Documentation', icon: BookOpen };
    }
    if (path === '/settings' || path.startsWith('/settings')) {
      if (location.search.includes('tab=users')) {
        return { label: 'Settings / Users & Roles', icon: Users };
      }
      return { label: 'Settings', icon: Settings2 };
    }
    if (path === '/dashboard/admin' || path === '/admin') {
      return { label: 'Settings / Users & Roles', icon: Shield };
    }
    return null;
  };
  const currentBreadcrumb = getBreadcrumb();
  // On /exams/:id the breadcrumb's last part becomes a quick switch between exams.
  const examPageId = /^\/exams\/[^/]+(\/[^/]+)?$/.test(location.pathname.replace(/\/$/, ''))
    ? examIdFromUrl(decodeURIComponent(location.pathname.replace(/\/$/, '').split('/')[2]))
    : null;
  // Remember the last opened exam so the sidebar sections stay usable from other pages.
  const [lastExamId, setLastExamId] = useState(() => {
    try {
      return localStorage.getItem('lastExamId') || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!examPageId) return;
    setLastExamId(examPageId);
    try {
      localStorage.setItem('lastExamId', examPageId);
    } catch {
      // ignore storage errors
    }
  }, [examPageId]);
  // Nothing opened yet in this browser: fall back to the first exam in the (cached) list so the
  // sections are still clickable. Shares the exams-list query key, so no extra request.
  // Platform-wide settings (portal name, maintenance banner). Cached, so no refetch per page.
  const { settings: platform } = usePlatformSettings();
  const localBranding = useLocalBranding(platform.logo_url, platform.favicon_url);
  const sidebarLogoSrc = preferBrandingUrl(localBranding.logo, platform.logo_url, optimizedLogoUrl);
  const {
    release,
    releaseOpen,
    releaseAutoPrompt,
    openReleaseInfo,
    closeReleaseInfo,
  } = useReleaseInfoPrompt();
  const [helpOpen, setHelpOpen] = useState(false);
  const [reportKind, setReportKind] = useState(null); // 'bug' | 'feature' | null
  // Tab title + favicon come from DocumentBranding (works on login too).
  const { data: examsForSidebar } = useExamsList();
  const fallbackExamId = examsForSidebar?.[0]?.id ? String(examsForSidebar[0].id) : '';
  const targetExamIdForSubnav = examPageId || lastExamId || fallbackExamId;
  const targetExamForSubnav = (examsForSidebar || []).find(
    (e) => String(e?.id || '') === String(targetExamIdForSubnav || ''),
  );
  const targetExamIsBio = isBioMetricService(
    pick(targetExamForSubnav?.values || {}, ['service']),
  );
  const targetExamIsVerification = isVerificationService(
    pick(targetExamForSubnav?.values || {}, ['service']),
  );
  const {
    examId: deviceMasterBioExamId,
    selectedExamId: deviceMasterSelectedExamId,
    label: deviceMasterBioExamLabel,
    setExamId: rememberDeviceMasterBioExam,
  } = useDeviceMasterBioExam();
  // Device Master used to keep its own last exam. Opening it from Exam Day must
  // follow the exam in context, and must not jump to a different bio exam.
  const deviceMasterRoute = location.pathname.replace(/\/$/, '').startsWith('/device-master');
  const wasOnDeviceMasterRef = useRef(false);
  useLayoutEffect(() => {
    if (!deviceMasterRoute) {
      wasOnDeviceMasterRef.current = false;
      return;
    }
    if (wasOnDeviceMasterRef.current) return;
    wasOnDeviceMasterRef.current = true;
    if (!lastExamId) return;
    rememberDeviceMasterBioExam(lastExamId);
  }, [deviceMasterRoute, lastExamId, rememberDeviceMasterBioExam]);

  return (
    <div className="layout">
      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        user={currentUser}
        canConfigure={accessReady && canPage('settings')}
        onReport={(kind) => {
          setHelpOpen(false);
          setReportKind(kind);
        }}
      />
      <FeedbackModal
        open={Boolean(reportKind)}
        initialKind={reportKind || 'bug'}
        onClose={() => setReportKind(null)}
      />
      <ReleaseInfoModal
        open={releaseOpen}
        onClose={closeReleaseInfo}
        release={release}
        autoPrompt={releaseAutoPrompt}
      />
      {/* SIDEBAR (LogicPanda design: dark green, hover-expand on desktop, drawer on mobile) */}
      <div className="xs-shell">
      {mobileOpen && <div className="xs-backdrop" onClick={closeMobile} aria-hidden="true" />}
      <aside className={`xs-sidebar ${sidebarExpanded ? 'expanded' : ''} ${mobileOpen ? 'open' : ''}`}>

        <div className="xs-logo">
          <div className={`xs-logo-icon ${sidebarLogoSrc ? 'has-image' : ''}`}>
            {sidebarLogoSrc ? (
              <img src={sidebarLogoSrc} alt="" />
            ) : (
              <LayoutGrid size={20} strokeWidth={2.5} />
            )}
          </div>
          <div className="xs-logo-copy">
            <span className="xs-logo-text" title={platform.portal_name}>{platform.portal_name}</span>
            <div className="xs-logo-meta">
              <PlatformStageChip release={release} onOpen={openReleaseInfo} />
            </div>
          </div>
        </div>

        <nav className="xs-nav" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const deviceMasterOpen = item.page === 'device_master'
              && location.pathname.replace(/\/$/, '').startsWith('/device-master');
            const deviceMasterLink = item.page === 'device_master'
              ? (lastUrls['/device-master'] || DEFAULT_DEVICE_MASTER_PATH)
              : (lastUrls[item.to] || item.to);
            return (
              <React.Fragment key={item.to}>
                <NavLink
                  to={deviceMasterLink}
                  end={item.end}
                  onClick={
                    item.page === 'exams' || item.page === 'device_master'
                      ? expandForSubnav
                      : closeMobile
                  }
                  className={({ isActive }) =>
                    `xs-nav-item ${isActive || deviceMasterOpen ? 'active' : ''}${
                      item.page === 'exams' && examPageId ? ' xs-parent-open' : ''
                    }${deviceMasterOpen ? ' xs-parent-open' : ''}`
                  }
                  title={item.label}
                >
                  <Icon className="xs-nav-icon" size={18} strokeWidth={2} />
                  <span className="xs-label">{item.label}</span>
                </NavLink>
                {item.page === 'exams' && (
                  <div className="xs-subnav" role="group" aria-label="Exam sections">
                    {EXAM_SUB_ITEMS.filter((sub) => (!sub.bioOnly || targetExamIsBio) && (!sub.hideForVerification || !targetExamIsVerification) && (!accessReady || can(examViewTableId(sub.tab), 'view'))).map((sub) => {
                      const SubIcon = sub.icon;
                      // Without an open exam, use the last one opened; with none, send to the exam list.
                      const targetExam = targetExamIdForSubnav;
                      const isActive = Boolean(examPageId) && location.pathname.replace(/\/$/, '').endsWith(`/${sub.tab}`);
                      return (
                        <NavLink
                          key={sub.tab}
                          to={targetExam ? examPath(targetExam, sub.tab) : '/exams'}
                          onClick={closeMobile}
                          // Function form stops NavLink adding its own "active" when `to` matches the URL
                          // (all items point at /exams while no exam is open).
                          className={() => `xs-nav-item xs-subnav-item${isActive ? ' active' : ''}${targetExam ? '' : ' xs-subnav-item--idle'}`}
                          title={targetExam ? sub.label : `${sub.label} — pick an exam first`}
                        >
                          <SubIcon className="xs-nav-icon" size={16} strokeWidth={2} />
                          <span className="xs-label">{sub.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
                {item.page === 'device_master' && (
                  <div className="xs-subnav" role="group" aria-label="Device Master sections">
                    {DM_PINNED_VIEWS.filter((sub) => !accessReady || canSeeDeviceTab(can, sub.tab)).map((sub) => {
                      const SubIcon = sub.icon;
                      const isActive = dmPathNorm === deviceMasterPath(sub.tab);
                      return (
                        <NavLink
                          key={sub.tab}
                          to={deviceMasterPath(sub.tab)}
                          onClick={closeMobile}
                          className={() => `xs-nav-item xs-subnav-item${isActive ? ' active' : ''}`}
                          title={sub.label}
                        >
                          <SubIcon className="xs-nav-icon" size={16} strokeWidth={2} />
                          <span className="xs-label">{sub.label}</span>
                        </NavLink>
                      );
                    })}
                    {DM_REPORT_VIEWS.some((sub) => !accessReady || canSeeDeviceTab(can, sub.tab)) && (
                      <>
                        <button
                          type="button"
                          className={`xs-nav-item xs-subnav-item xs-subnav-group${dmReportsOpen || dmOnReportTab ? ' is-open' : ''}${dmOnReportTab ? ' has-active' : ''}`}
                          onClick={toggleDmReports}
                          aria-expanded={dmReportsOpen || dmOnReportTab}
                          aria-controls="xs-dm-reports"
                          title={dmReportsOpen || dmOnReportTab ? 'Collapse Reports' : 'Expand Reports'}
                        >
                          <ClipboardList className="xs-nav-icon" size={16} strokeWidth={2} />
                          <span className="xs-label">Reports</span>
                          {dmReportsOpen || dmOnReportTab ? (
                            <Minus
                              className="xs-subnav-toggle"
                              size={14}
                              strokeWidth={2.5}
                              aria-hidden="true"
                            />
                          ) : (
                            <Plus
                              className="xs-subnav-toggle"
                              size={14}
                              strokeWidth={2.5}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                        {(dmReportsOpen || dmOnReportTab) && (
                          <div
                            id="xs-dm-reports"
                            className="xs-subnav-nested"
                            role="group"
                            aria-label="Device Master reports"
                          >
                            {DM_REPORT_VIEWS.filter((sub) => !accessReady || canSeeDeviceTab(can, sub.tab)).map((sub) => {
                              const SubIcon = sub.icon;
                              const isActive = dmPathNorm === deviceMasterPath(sub.tab);
                              return (
                                <NavLink
                                  key={sub.tab}
                                  to={deviceMasterPath(sub.tab)}
                                  onClick={closeMobile}
                                  className={() =>
                                    `xs-nav-item xs-subnav-item xs-subnav-nested-item${isActive ? ' active' : ''}`
                                  }
                                  title={sub.label}
                                >
                                  <SubIcon className="xs-nav-icon" size={16} strokeWidth={2} />
                                  <span className="xs-label">{sub.label}</span>
                                </NavLink>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        <div className="xs-footer">
          <div className="xs-footer-actions">
            <button
              type="button"
              className="xs-icon-btn xs-footer-extra"
              onClick={() => {
                setReportKind('bug');
                closeMobile();
              }}
              title="Report a bug or request a feature"
              aria-label="Report a bug or request a feature"
              aria-haspopup="dialog"
            >
              <Bug size={18} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="xs-icon-btn xs-footer-extra"
              onClick={() => {
                setHelpOpen(true);
                closeMobile();
              }}
              title="Help & support"
              aria-label="Help and support"
              aria-haspopup="dialog"
            >
              <CircleHelp size={18} strokeWidth={2} />
            </button>
            {currentUser?.role === 'super_admin' && isPrimaryAdmin && (
              <NavLink
                to="/docs"
                onClick={closeMobile}
                className={({ isActive }) => `xs-icon-btn xs-footer-extra ${isActive ? 'active' : ''}`}
                title="Documentation"
                aria-label="Documentation"
              >
                <BookOpen size={18} strokeWidth={2} />
              </NavLink>
            )}
            <button
              type="button"
              className="xs-icon-btn xs-footer-extra"
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              onClick={() => setIsDarkMode(!isDarkMode)}
            >
              {isDarkMode ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
            </button>
            {accessReady && canPage('settings') && (
              <NavLink
                to={settingsLink}
                onClick={closeMobile}
                className={({ isActive }) => `xs-icon-btn ${isActive ? 'active' : ''}`}
                title="Settings"
              >
                <Settings size={18} strokeWidth={2} />
              </NavLink>
            )}
          </div>

          <div
            className="xs-profile"
            role="button"
            tabIndex={0}
            title="View & Edit Profile"
            onClick={() => { navigate('/profile'); closeMobile(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { navigate('/profile'); closeMobile(); } }}
          >
            <div className="xs-profile-main">
              <div className="xs-avatar">
                {currentUser.avatar_url ? (
                  <img
                    className="xs-avatar-img"
                    src={optimizedAvatarUrl(currentUser.avatar_url)}
                    alt=""
                    width={32}
                    height={32}
                    decoding="async"
                  />
                ) : (
                  avatarLetter
                )}
                <span className="xs-online" title="Active" />
              </div>
              <div className="xs-user xs-label">
                <span className="xs-user-name" title={displayName}>{displayName}</span>
                <span className="xs-user-role" title={me?.tags?.length ? `${isPrimaryAdmin ? 'Primary Admin' : roleDisplay.toLowerCase()} · ${me.tags.join(', ')}` : undefined}>
                  {isPrimaryAdmin ? 'Primary Admin' : roleDisplay.toLowerCase()}
                  {me?.tags?.length ? ` · ${me.tags.join(', ')}` : ''}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="xs-logout"
              title="Log Out"
              onClick={(e) => { e.stopPropagation(); handleLogout(e); }}
            >
              <LogOut size={15} strokeWidth={2} />
            </button>
          </div>
        </div>
      </aside>
      <button
        type="button"
        className="xs-toggle"
        onClick={toggleSidebar}
        title={isExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
        aria-label={isExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
        aria-expanded={isExpanded}
      >
        {isExpanded ? <ChevronLeft size={14} strokeWidth={2.5} /> : <ChevronRight size={14} strokeWidth={2.5} />}
      </button>
      </div>

      {/* MAIN CONTENT AREA */}
      <div className="main-container">
        {/* TOP BAR */}
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="xs-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={20} />
            </button>
            <nav className="topbar-breadcrumbs" aria-label="Breadcrumb">
              <Link to="/dashboard" className="topbar-breadcrumb-link topbar-breadcrumb-root" title="Go to Dashboard">
                <LayoutDashboard size={15} />
                <span>Dashboard</span>
              </Link>
              {currentBreadcrumb && (
                <>
                  <ChevronRight size={14} className="topbar-breadcrumb-separator" />
                  {currentBreadcrumb.to ? (
                    <>
                      <Link to={currentBreadcrumb.to} className="topbar-breadcrumb-link">
                        {currentBreadcrumb.icon && <currentBreadcrumb.icon size={15} />}
                        <span>{currentBreadcrumb.label}</span>
                      </Link>
                      <ChevronRight size={14} className="topbar-breadcrumb-separator" />
                      {examPageId ? (
                        <ExamSwitcher examId={examPageId} label={currentBreadcrumb.tail} />
                      ) : currentBreadcrumb.bioExamSwitcher ? (
                        <ExamSwitcher
                          examId={deviceMasterSelectedExamId || deviceMasterBioExamId}
                          label={deviceMasterBioExamLabel}
                          bioOnly
                          emptyLabel="No bio exams yet."
                          onSelect={rememberDeviceMasterBioExam}
                        />
                      ) : (
                        <span className="topbar-breadcrumb-current">
                          <span>{currentBreadcrumb.tail}</span>
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="topbar-breadcrumb-current">
                      {currentBreadcrumb.icon && <currentBreadcrumb.icon size={15} />}
                      <span>{currentBreadcrumb.label}</span>
                    </span>
                  )}
                </>
              )}
            </nav>
          </div>
          <div className="topbar-right">
            {/* Network connection status indicator (shows when slow or offline) */}
            <NetworkIndicator />

            <div className="topbar-page-slot" ref={setTopbarSlot} />

            <div className="topbar-time">
              {formatTime(currentTime)}
            </div>
            
            <div className="topbar-actions-group">
              <button
                type="button"
                className="topbar-icon-btn theme-toggle-btn"
                onClick={() => setIsDarkMode(!isDarkMode)}
                title={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {isDarkMode ? (
                  <Sun size={18} className="theme-toggle-icon sun-icon" />
                ) : (
                  <Moon size={18} className="theme-toggle-icon moon-icon" />
                )}
              </button>

              {/* Notification Bell with unread badge and dropdown */}
              <NotificationDropdown />
            </div>
          </div>
        </header>

        {platform.maintenance.enabled && platform.maintenance.message && (
          <div className="platform-banner" role="status">
            <Megaphone size={16} aria-hidden="true" />
            <span>{platform.maintenance.message}</span>
          </div>
        )}

        <main className="main-content">
          {/* A crash inside one page shows an error card here; the sidebar and top bar keep working. */}
          <SectionErrorBoundary resetKey={location.pathname}>
            <Outlet context={{ setBreadcrumbTail, topbarSlot }} />
          </SectionErrorBoundary>
        </main>
        <AppFooter onOpenRelease={openReleaseInfo} release={release} />
      </div>
    </div>
  );
};
