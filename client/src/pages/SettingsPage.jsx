import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PageTitle } from '../components/PageHeading';
import { createPortal } from 'react-dom';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { UsersPage } from './UsersPage';
import { CommunicationTemplatesTab } from './settings/CommunicationTemplatesTab';
import { ConfigTab } from './settings/ConfigTab';
import { PlatformSettingsTab } from './settings/PlatformSettingsTab';
import { SupportSettingsTab } from './settings/SupportSettingsTab';
import { FeedbackAdminTab } from './settings/FeedbackAdminTab';
import { SystemHealthTab } from './settings/SystemHealthTab';
import { useAccess } from '../hooks/useAccess';
import {
  Users,
  FileText,
  SlidersHorizontal,
  Building2,
  LifeBuoy,
  Bug,
  Activity,
  Search,
  Check,
  ChevronDown,
} from 'lucide-react';
import './SettingsPage.css';

const TABS_CONFIG = [
  {
    id: 'users',
    title: 'User Management',
    icon: Users,
    badge: 'Admin',
    badgeType: 'admin',
    page: 'users',
    description: 'Manage portal accounts, assign role-based access control, configure granular permissions, and bulk import.',
  },
  {
    id: 'communications',
    title: 'Communication Templates',
    icon: FileText,
    badge: null,
    badgeType: 'slate',
    page: 'settings',
    description: 'Create reusable Email and WhatsApp templates with {{variables}}, live previews on phone, tablet and desktop, and a Trash to restore from.',
  },
  {
    id: 'config',
    title: 'Config',
    icon: SlidersHorizontal,
    badge: null,
    badgeType: 'slate',
    page: 'settings',
    description: 'Create dropdown lists and other generic settings values used across the portal.',
  },
  {
    id: 'platform',
    title: 'Platform Settings',
    icon: Building2,
    badge: null,
    badgeType: 'slate',
    page: 'settings',
    description: 'Portal name, support contact, default timezone for new users, and a maintenance banner shown to everyone.',
  },
  {
    id: 'support',
    title: 'Support',
    icon: LifeBuoy,
    badge: null,
    badgeType: 'slate',
    page: 'settings',
    description: 'What the Help window (sidebar ? icon) shows: support email, phone, WhatsApp, hours, quick links and FAQs.',
  },
  {
    id: 'feedback',
    title: 'Bugs & Features',
    icon: Bug,
    badge: null,
    badgeType: 'slate',
    page: 'settings',
    description: 'Bug reports and feature requests sent from the app. Set a status, priority and reply — the reporter is notified.',
  },
  {
    id: 'health',
    title: 'System Health',
    icon: Activity,
    badge: 'Admin',
    badgeType: 'admin',
    page: 'settings',
    superAdminOnly: true,
    description: 'Live active users, API load, 5xx error rate, slow requests, cache stats, and server health.',
  },
];

export const SettingsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { topbarSlot } = useOutletContext() || {};
  const [isWide, setIsWide] = useState(() => window.matchMedia('(min-width: 769px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 769px)');
    const onChange = (e) => setIsWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Tabs follow the page rights from the user's groups.
  const { canPage, isSuperAdmin, access } = useAccess();
  const availableTabs = useMemo(
    () => TABS_CONFIG.filter((t) => (!t.page || canPage(t.page)) && (!t.superAdminOnly || isSuperAdmin)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access, isSuperAdmin],
  );
  const showTab = (id) => availableTabs.some((t) => t.id === id);

  // Determine active tab (legacy ?tab=templates → Communication Templates)
  const urlTabRaw = searchParams.get('tab');
  const urlTab = urlTabRaw === 'templates' ? 'communications' : urlTabRaw;
  const initialTab = useMemo(() => {
    if (urlTab && availableTabs.some((t) => t.id === urlTab)) {
      return urlTab;
    }
    return availableTabs[0]?.id || 'users';
  }, [urlTab, availableTabs]);

  const [activeTab, setActiveTab] = useState(initialTab);

  // Old Message Templates links → Communication Templates.
  useEffect(() => {
    if (urlTabRaw !== 'templates') return;
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', 'communications');
        return params;
      },
      { replace: true },
    );
  }, [urlTabRaw, setSearchParams]);

  // Sync tab state when URL changes
  useEffect(() => {
    if (urlTab && urlTab !== activeTab && availableTabs.some((t) => t.id === urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab, availableTabs, activeTab]);

  const handleTabSelect = (tabKey) => {
    // activeTab follows the URL (effect above), so a blocked navigation — e.g. the Field preset
    // editor's unsaved-changes prompt — keeps the current tab mounted.
    // Preserve other query params; only drop Config-only filters when leaving Config.
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', tabKey);
        if (tabKey !== 'config') {
          ['section', 'pq', 'psvc', 'pview', 'psort', 'edit', 'fg'].forEach((k) => params.delete(k));
        }
        if (tabKey !== 'feedback') {
          ['fbk', 'fbs', 'fbid'].forEach((k) => params.delete(k));
        }
        return params;
      },
      { replace: true },
    );
    setIsDropdownOpen(false);
    setSearchQuery('');
  };

  // Dropdown & Search state
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef(null);
  // Empty slot left of the dropdown; the active tab can render its action buttons into it.
  const [actionsSlot, setActionsSlot] = useState(null);
  // Between the title and the actions: the active tab can render its own section tabs here.
  const [tabsSlot, setTabsSlot] = useState(null);
  // Left of the title: e.g. Field preset editor's Back button.
  const [leadSlot, setLeadSlot] = useState(null);
  const searchInputRef = useRef(null);

  // Info Tooltip state
  const [showInfoTooltip, setShowInfoTooltip] = useState(false);
  const infoTooltipRef = useRef(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
      if (infoTooltipRef.current && !infoTooltipRef.current.contains(event.target)) {
        setShowInfoTooltip(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut: Cmd+K or Ctrl+K opens dropdown and focuses search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsDropdownOpen((prev) => {
          const nextState = !prev;
          if (nextState) {
            setTimeout(() => searchInputRef.current?.focus(), 100);
          }
          return nextState;
        });
      }
      if (e.key === 'Escape' && isDropdownOpen) {
        setIsDropdownOpen(false);
      }
      if (e.key === 'Escape' && showInfoTooltip) {
        setShowInfoTooltip(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDropdownOpen, showInfoTooltip]);

  // Filtered tabs for the dropdown search
  const filteredTabs = useMemo(() => {
    if (!searchQuery.trim()) return availableTabs;
    const q = searchQuery.toLowerCase();
    return availableTabs.filter(
      (t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)
    );
  }, [availableTabs, searchQuery]);

  const currentTabConfig = availableTabs.find((t) => t.id === activeTab) || availableTabs[0];
  const CurrentIcon = currentTabConfig.icon;

  const tabDropdown = (
    <div className="settings-dropdown-wrapper" ref={dropdownRef}>
      <button
        type="button"
        className={`settings-pill-trigger ${isDropdownOpen ? 'open' : ''}`}
        onClick={() => {
          setIsDropdownOpen(!isDropdownOpen);
          setTimeout(() => searchInputRef.current?.focus(), 50);
        }}
        aria-haspopup="listbox"
        aria-expanded={isDropdownOpen}
      >
        <CurrentIcon size={17} className="pill-icon" />
        <span className="pill-title">{currentTabConfig.title}</span>
        <ChevronDown size={16} className={`pill-chevron ${isDropdownOpen ? 'rotated' : ''}`} />
      </button>

      {/* FLOATING DROPDOWN MENU */}
      {isDropdownOpen && (
        <div className="settings-dropdown-card" role="listbox">
          {/* Search Bar at Top */}
          <div className="settings-dropdown-search-wrap">
            <Search size={15} className="dropdown-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="settings-dropdown-search-input"
              placeholder="Search tabs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                className="dropdown-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          {/* Tabs List */}
          <div className="settings-dropdown-list">
            {filteredTabs.length > 0 ? (
              filteredTabs.map((tab) => {
                const Icon = tab.icon;
                const isSelected = tab.id === activeTab;
                return (
                  <div
                    key={tab.id}
                    className={`settings-dropdown-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleTabSelect(tab.id)}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <div className="dropdown-item-left">
                      {isSelected ? (
                        <Check size={15} className="dropdown-check-icon" />
                      ) : (
                        <span className="dropdown-check-placeholder"></span>
                      )}
                      <Icon size={16} className="dropdown-tab-icon" />
                      <span className="dropdown-tab-title">{tab.title}</span>
                    </div>

                    {tab.badge && (
                      <span className={`dropdown-badge ${tab.badgeType || 'slate'}`}>
                        {tab.badge}
                      </span>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="dropdown-empty-state">
                <span>No matching tabs found</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  // On wide screens the dropdown lives in the top bar, left of the clock; narrow screens keep it in the page.
  const dropdownInTopbar = Boolean(topbarSlot) && isWide;

  return (
    <div
      className={`settings-page${
        activeTab === 'users'
          ? ' settings-page--fill tables-page--dynamic'
          : activeTab === 'platform'
            ? ' settings-page--fill'
            : ''
      }`}
    >
      {dropdownInTopbar && createPortal(tabDropdown, topbarSlot)}
      {/* TOP TOOLBAR: Left Title & Right-Aligned Tab Selector Dropdown */}
      <div className="settings-top-toolbar">
        <div className="settings-toolbar-lead" ref={setLeadSlot} />
        {/* Left Side: Section Title with Info Tooltip Icon */}
        <div className="settings-toolbar-left">
          <PageTitle title={currentTabConfig.title} info={currentTabConfig.description} />
        </div>

        <div className="settings-toolbar-tabs" ref={setTabsSlot} />

        {/* Right Side: Dropdown Tab Selector */}
        <div className="settings-toolbar-right">
          <div className="settings-toolbar-actions" ref={setActionsSlot} />

          {/* Tab dropdown renders in the top bar next to the clock (see tabDropdown) */}
          {!dropdownInTopbar && tabDropdown}
        </div>
      </div>

      {/* TAB CONTENT PANELS */}
      <div className="settings-tab-viewport">
        {/* 1. USER MANAGEMENT */}
        {activeTab === 'users' && showTab('users') && (
          <div className="settings-panel-view settings-panel-view--fill">
            <UsersPage embedded={true} actionsSlot={actionsSlot} />
          </div>
        )}

        {/* COMMUNICATION TEMPLATES */}
        {activeTab === 'communications' && showTab('communications') && (
          <div className="settings-panel-view">
            <CommunicationTemplatesTab actionsSlot={actionsSlot} />
          </div>
        )}

        {/* 3. CONFIG */}
        {activeTab === 'config' && showTab('config') && (
          <div className="settings-panel-view">
            <ConfigTab tabsSlot={tabsSlot} actionsSlot={actionsSlot} leadSlot={leadSlot} />
          </div>
        )}

        {/* 4. PLATFORM SETTINGS */}
        {activeTab === 'platform' && showTab('platform') && (
          <div className="settings-panel-view settings-panel-view--fill">
            <PlatformSettingsTab />
          </div>
        )}

        {/* 6. BUGS & FEATURES (reports from users) */}
        {activeTab === 'feedback' && showTab('feedback') && (
          <div className="settings-panel-view">
            <FeedbackAdminTab />
          </div>
        )}

        {/* 5. SUPPORT (Help window content) */}
        {activeTab === 'support' && showTab('support') && (
          <div className="settings-panel-view">
            <SupportSettingsTab />
          </div>
        )}

        {/* 7. SYSTEM HEALTH (super-admin only) */}
        {activeTab === 'health' && showTab('health') && (
          <div className="settings-panel-view">
            <SystemHealthTab />
          </div>
        )}
      </div>
    </div>
  );
};

export default SettingsPage;
