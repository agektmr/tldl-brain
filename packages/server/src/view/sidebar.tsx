/** @jsxImportSource hono/jsx */
/**
 * Sidebar component for the dashboard layout.
 * Extracted to allow reuse across hashed pages.
 */

import type { User } from '@tldl/shared';

export interface SidebarNav {
  section: string;
  icon: string;
  label: string;
}

const defaultNavItems: SidebarNav[] = [
  { section: 'episodes', icon: '🎙️', label: 'Past Episodes' },
  { section: 'articles', icon: '📄', label: 'Recent Articles' },
  { section: 'favorites', icon: '★', label: 'Favorites' },
  { section: 'rss', icon: '📡', label: 'RSS Feeds' },
  { section: 'settings', icon: '⚙️', label: 'Settings' },
];

/**
 * JSX component for the sidebar navigation.
 */
export function Sidebar({ user, navItems = defaultNavItems }: { user: User; navItems?: SidebarNav[] }) {
  return (
    <>
      {/* Hamburger Menu (mobile) */}
      <button class="hamburger" id="hamburgerBtn" onclick="toggleSidebar()">☰</button>

      {/* Sidebar Overlay (mobile) */}
      <div class="sidebar-overlay" id="sidebarOverlay" onclick="toggleSidebar()"></div>

      {/* Sidebar */}
      <nav class="sidebar" id="sidebar">
        <div class="sidebar-header">
          <h1>🎧 TLDL</h1>
        </div>
        <ul class="sidebar-nav">
          {navItems.map(item => (
            <li key={item.section}>
              <a href={`#${item.section}`} class="nav-link" data-section={item.section}>
                <span class="nav-icon">{item.icon}</span> {item.label}
              </a>
            </li>
          ))}
        </ul>
        <div class="sidebar-footer">
          <div class="notifications-wrap">
            <button id="notif-bell" type="button" class="icon-btn" aria-label="Notifications">
              🔔 <span id="notif-count" class="badge" hidden>0</span>
            </button>
            <div id="notif-panel" class="notif-panel" hidden>
              <div class="notif-header">
                <strong>Notifications</strong>
                <button type="button" id="notif-mark-all">Mark all read</button>
              </div>
              <div id="job-runs-area" class="job-runs-area" hidden></div>
              <ul id="notif-list"></ul>
            </div>
          </div>
          <span class="user-email">{user.email}</span>
          <button class="btn-logout" onclick="logout()">Log out</button>
        </div>
      </nav>
    </>
  );
}
