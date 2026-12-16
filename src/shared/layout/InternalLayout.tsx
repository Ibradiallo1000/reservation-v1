// src/shared/layout/InternalLayout.tsx
// Unified layout for ALL internal back-office spaces.
// Automatically switches between sidebar (>4 items) and horizontal tabs (<=4).
import React, { useState, useEffect, useMemo } from "react";
import {
  NavLink,
  Outlet,
  useLocation,
} from "react-router-dom";
import { LogOut, Menu, User, PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronRight, Sun, Moon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { companyNavigationStyle } from "@/shared/theme/companyNavigation";
import "@/shared/theme/companyNavigation.css";
import { DESIGN } from "@/app/design-system";
import { buildAgencyChromeStyleVars } from "@/shared/theme/agencySurfaceGradients";
import { Sheet } from "@/ui";
import { getMobileNavigation, isNavigationItemActive } from "@/navigation/navigation.utils";

/* ================================================================
   PUBLIC TYPES
   ================================================================ */
export interface NavSectionChild {
  label: string;
  path: string;
  /** If true, match exact path only (e.g. index route) */
  end?: boolean;
}

export interface NavSection {
  id?: string;
  label: string;
  icon: LucideIcon;
  path: string;
  /** Badge count (e.g. pending reservations) */
  badge?: number;
  /** If true, match exact path only */
  end?: boolean;
  match?: string[];
  mobilePriority?: number;
  /** Optional children for collapsible ERP-style submenu */
  children?: NavSectionChild[];
}

export interface InternalLayoutProps {
  /** Navigation items — determines sidebar vs tabs automatically */
  sections: NavSection[];
  /** Current user role label displayed in the profile area */
  role: string;
  /** Display name shown in profile */
  userName?: string;
  /** User email (fallback for display name) */
  userEmail?: string;
  /** Brand / company name shown at the top */
  brandName?: string;
  /** Optional subtitle under brand (e.g. "Agence : Bamako") */
  brandSubtitle?: string;
  /** Logo URL */
  logoUrl?: string;
  /** Primary color override (falls back to DESIGN.defaultTheme.primary) */
  primaryColor?: string;
  /** Secondary color override */
  secondaryColor?: string;
  /** Called when user clicks logout */
  onLogout: () => void;
  /** Optional banner component (e.g. impersonation banner) */
  banner?: React.ReactNode;
  /** Content rendered in the header's left area (e.g. breadcrumb, hierarchy) */
  headerLeft?: React.ReactNode;
  /** Content rendered in the header's right area before logout (e.g. notification bell) */
  headerRight?: React.ReactNode;
  /** Content rendered above the sidebar profile footer (e.g. module-scoped actions) */
  sidebarFooterActions?: React.ReactNode;
  /** Keep only custom actions and the theme toggle in the header. */
  headerActionsOnly?: boolean;
  /** Hide the desktop top header when a sidebar module owns its chrome. */
  hideDesktopHeader?: boolean;
  /** Hide the built-in theme toggle. */
  hideThemeToggle?: boolean;
  /** Render Outlet (default) or children */
  children?: React.ReactNode;
  /** Optional class for main content area (e.g. agency-content-transition) */
  mainClassName?: string;
  /** Hide horizontal tabs on mobile when a module provides its own bottom navigation */
  hideTabsOnMobile?: boolean;
  /** Optional theme key for a module-specific light/dark preference */
  themeStorageKey?: string;
  /** Use only light/dark instead of the global light/dark/system cycle */
  binaryThemeToggle?: boolean;
  /** Use the unified sidebar/mobile-bottom shell even with four destinations or fewer. */
  forceSidebar?: boolean;
  companyNavigation?: boolean;
}

/* ================================================================
   ROLE LABELS (human-readable)
   ================================================================ */
const ROLE_LABELS: Record<string, string> = {
  admin_platforme: "Admin Plateforme",
  admin_compagnie: "CEO",
  responsable_logistique: "Responsable logistique",
  chefAgence: "Chef d'agence",
  superviseur: "Superviseur",
  guichetier: "Guichetier",
  company_accountant: "Chef Comptable",
  financial_director: "Directeur Financier",
  agency_accountant: "Comptable Agence",
  escale_agent: "Agent escale",
  escale_manager: "Chef d'escale",
};

/* ================================================================
   COMPONENT
   ================================================================ */
const InternalLayout: React.FC<InternalLayoutProps> = ({
  sections,
  role,
  userName,
  userEmail,
  brandName = "Teliya",
  brandSubtitle,
  logoUrl,
  primaryColor,
  secondaryColor,
  headerLeft,
  headerRight,
  sidebarFooterActions,
  headerActionsOnly = false,
  hideDesktopHeader = false,
  hideThemeToggle = false,
  onLogout,
  banner,
  children,
  mainClassName,
  hideTabsOnMobile = false,
  themeStorageKey,
  binaryThemeToggle = false,
  forceSidebar = false,
  companyNavigation,
}) => {
  const primary = primaryColor || DESIGN.defaultTheme.primary;
  const secondary = secondaryColor || primary;
  const useSidebar = forceSidebar || sections.length > 4;

  const displayName = userName || userEmail || "Utilisateur";
  const roleLabel = ROLE_LABELS[role] ?? role;
  const userInitial = displayName.charAt(0).toUpperCase();

  return useSidebar ? (
    <SidebarLayout
      companyNavigation={companyNavigation}
      sections={sections}
      role={roleLabel}
      displayName={displayName}
      userInitial={userInitial}
      brandName={brandName}
      brandSubtitle={brandSubtitle}
      logoUrl={logoUrl}
      primary={primary}
      secondary={secondary}
      headerLeft={headerLeft}
      headerRight={headerRight}
      sidebarFooterActions={sidebarFooterActions}
      headerActionsOnly={headerActionsOnly}
      hideDesktopHeader={hideDesktopHeader}
      hideThemeToggle={hideThemeToggle}
      onLogout={onLogout}
      banner={banner}
      mainClassName={mainClassName}
      hideTabsOnMobile={hideTabsOnMobile}
      themeStorageKey={themeStorageKey}
      binaryThemeToggle={binaryThemeToggle}
    >
      {children}
    </SidebarLayout>
  ) : (
    <TabsLayout
      sections={sections}
      role={roleLabel}
      displayName={displayName}
      userInitial={userInitial}
      brandName={brandName}
      brandSubtitle={brandSubtitle}
      logoUrl={logoUrl}
      primary={primary}
      secondary={secondary}
      headerLeft={headerLeft}
      headerRight={headerRight}
      headerActionsOnly={headerActionsOnly}
      hideDesktopHeader={hideDesktopHeader}
      hideThemeToggle={hideThemeToggle}
      onLogout={onLogout}
      banner={banner}
      mainClassName={mainClassName}
      hideTabsOnMobile={hideTabsOnMobile}
      themeStorageKey={themeStorageKey}
      binaryThemeToggle={binaryThemeToggle}
    >
      {children}
    </TabsLayout>
  );
};

/* ================================================================
   SHARED PROPS TYPE
   ================================================================ */
interface LayoutVariantProps {
  companyNavigation?: boolean;
  sections: NavSection[];
  role: string;
  displayName: string;
  userInitial: string;
  brandName: string;
  brandSubtitle?: string;
  logoUrl?: string;
  primary: string;
  secondary: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  sidebarFooterActions?: React.ReactNode;
  headerActionsOnly?: boolean;
  hideDesktopHeader?: boolean;
  hideThemeToggle?: boolean;
  onLogout: () => void;
  banner?: React.ReactNode;
  children?: React.ReactNode;
  mainClassName?: string;
  hideTabsOnMobile?: boolean;
  themeStorageKey?: string;
  binaryThemeToggle?: boolean;
}

/* ================================================================
   SIDEBAR LAYOUT (>4 items)
   ================================================================ */
/** Returns true if pathname is the section path or any child path */
function isSectionOrChildActive(pathname: string, section: { path: string; children?: NavSectionChild[] }): boolean {
  if (pathname === section.path) return true;
  if (!section.children?.length) return false;
  return section.children.some((c) => {
    if (c.end) return pathname === c.path;
    return pathname === c.path || pathname.startsWith(c.path + "/");
  });
}

function isNavPathActive(currentPath: string, section: Pick<NavSection, "path" | "match" | "end">): boolean {
  return isNavigationItemActive(currentPath, {
    to: section.path,
    match: section.match,
    end: section.end,
  });
}

type ThemeMode = "light" | "dark" | "system";
const THEME_STORAGE_KEY = "teliya:theme";

function useTheme(storageKey = THEME_STORAGE_KEY, binaryToggle = false) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      return (localStorage.getItem(storageKey) as ThemeMode) || (binaryToggle ? "light" : "system");
    } catch {
      return binaryToggle ? "light" : "system";
    }
  });
  const prefersDark =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "system" ? prefersDark : theme === "dark";

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem(storageKey, theme);
      window.dispatchEvent(new CustomEvent("teliya:theme-change", { detail: { key: storageKey, theme } }));
    } catch {}
  }, [theme, isDark, storageKey]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const handler = () => {
      if (theme === "system") document.documentElement.classList.toggle("dark", mq.matches);
    };
    mq?.addEventListener?.("change", handler);
    return () => mq?.removeEventListener?.("change", handler);
  }, [theme]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      const nextTheme = event.newValue as ThemeMode | null;
      if (nextTheme === "light" || nextTheme === "dark" || (!binaryToggle && nextTheme === "system")) {
        setThemeState(nextTheme);
      }
    };
    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; theme?: ThemeMode }>).detail;
      if (detail?.key !== storageKey) return;
      if (detail.theme === "light" || detail.theme === "dark" || (!binaryToggle && detail.theme === "system")) {
        setThemeState(detail.theme);
      }
    };

    window.addEventListener?.("storage", onStorage);
    window.addEventListener?.("teliya:theme-change", onThemeChange);
    return () => {
      window.removeEventListener?.("storage", onStorage);
      window.removeEventListener?.("teliya:theme-change", onThemeChange);
    };
  }, [binaryToggle, storageKey]);

  const cycleTheme = () => {
    setThemeState((t) => {
      if (binaryToggle) return t === "dark" ? "light" : "dark";
      return t === "system" ? "dark" : t === "dark" ? "light" : "system";
    });
  };

  return { theme, isDark, cycleTheme };
}

const SidebarLayout: React.FC<LayoutVariantProps> = ({
  companyNavigation,
  sections,
  role,
  displayName,
  userInitial,
  brandName,
  brandSubtitle,
  logoUrl,
  primary,
  secondary,
  headerLeft,
  headerRight,
  sidebarFooterActions,
  headerActionsOnly = false,
  hideDesktopHeader = false,
  hideThemeToggle = false,
  onLogout,
  banner,
  children,
  mainClassName,
  themeStorageKey,
  binaryThemeToggle = false,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isDark, cycleTheme } = useTheme(themeStorageKey, binaryThemeToggle);
  const location = useLocation();
  const pathname = location.pathname;
  const mobileNavigation = useMemo(
    () => getMobileNavigation(sections.map((section, index) => ({
      id: section.id ?? `${section.path}-${index}`,
      label: section.label,
      icon: section.icon,
      to: section.path,
      match: section.match,
      end: section.end,
      badge: section.badge,
      mobilePriority: section.mobilePriority,
    }))),
    [sections],
  );

  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    sections.forEach((s) => {
      if (s.children?.length && isSectionOrChildActive(pathname, s)) initial.add(s.path);
    });
    return initial;
  });

  const chromeStyle = useMemo(
    () => buildAgencyChromeStyleVars(primary, secondary, isDark),
    [primary, secondary, isDark]
  );

  useEffect(() => {
    sections.forEach((s) => {
      if (s.children?.length && isSectionOrChildActive(pathname, s)) {
        setExpandedKeys((prev) => (prev.has(s.path) ? prev : new Set(prev).add(s.path)));
      }
    });
  }, [pathname, sections]);

  const toggleExpanded = (path: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const navigationProps = useMemo(() => companyNavigation ? {
    "data-company-nav": "",
    style: companyNavigationStyle(primary, secondary) as React.CSSProperties,
  } : {}, [companyNavigation, primary, secondary]);

  const sidebarContent = (
    <div className="flex-1 flex flex-col">
      {/* Brand */}
      <div className="px-4 py-4 border-b border-white/15 flex items-center justify-between">
        <div className="flex items-center gap-2 overflow-hidden min-w-0 flex-1">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={brandName}
              className="w-9 h-9 rounded-full bg-white object-cover shrink-0 p-[2px]"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-white/20 grid place-items-center shrink-0">
              <User className="w-5 h-5" />
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <span className="text-lg font-semibold tracking-wide truncate block">
                {brandName}
              </span>
              {brandSubtitle && (
                <span className="text-xs text-white/85 truncate block">
                  {brandSubtitle}
                </span>
              )}
            </div>
          )}
        </div>
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20 hidden lg:block"
          title={collapsed ? "Expand" : "Collapse"}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-5 h-5" />
          ) : (
            <PanelLeftClose className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Navigation */}
      <nav {...navigationProps} className="flex-1 overflow-y-auto overflow-x-hidden px-2 pt-3 pb-24">
        {sections.map(({ label, icon: Icon, path, badge, end, children: childItems }) => {
          const hasChildren = childItems && childItems.length > 0;
          const isExpanded = expandedKeys.has(path);

          if (hasChildren) {
            return (
              <div key={path} className="my-1">
                <div className="flex items-center gap-1 rounded-xl overflow-hidden">
                  <NavLink
                    to={path}
                    end={end}
                    className={({ isActive: active }) =>
                      cn(
                        "group flex flex-1 items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-200 min-w-0",
                        "whitespace-nowrap overflow-hidden",
                    active
                      ? "font-semibold text-slate-900 shadow-sm"
                      : "text-white/80 hover:text-white hover:bg-white/10",
                      )
                    }
                    style={({ isActive: active }) =>
                      active ? { backgroundColor: secondary, borderLeftWidth: "4px", borderLeftColor: "rgba(255,255,255,0.6)" } : { borderLeftWidth: "4px", borderLeftColor: "transparent" }
                    }
                    title={label}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    {!collapsed && <span className="truncate flex-1 text-sm">{label}</span>}
                    {!collapsed && typeof badge === "number" && badge > 0 && (
                      <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full leading-none">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                  </NavLink>
                  {!collapsed && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); toggleExpanded(path); }}
                      className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-all duration-200"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? "Réduire" : "Développer"}
                    >
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                {!collapsed && (
                  <div
                    className="grid transition-[grid-template-rows] duration-200 ease-in-out"
                    style={{ gridTemplateRows: isExpanded ? "1fr" : "0fr" }}
                    aria-hidden={!isExpanded}
                  >
                    <div className="overflow-hidden">
                      <div className="pl-4 pr-2 py-1 space-y-0.5 border-l-2 border-white/20 ml-3 mt-0.5">
                        {childItems!.map((ch) => (
                          <NavLink
                            key={ch.path}
                            to={ch.path}
                            end={ch.end}
                            className={({ isActive: active }) =>
                              cn(
                                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-all duration-200",
                                active
                                  ? "font-medium text-white bg-white/20"
                                  : "text-white/70 hover:text-white hover:bg-white/10",
                              )
                            }
                            onClick={() => setMobileOpen(false)}
                          >
                            {ch.label}
                          </NavLink>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          }

          return (
            <NavLink
              key={path}
              to={path}
              end={end}
              className={({ isActive: active }) =>
                cn(
                  "group flex items-center gap-3 my-1 rounded-xl px-3 py-2.5 transition-all duration-200",
                  "whitespace-nowrap overflow-hidden",
                  active
                    ? "font-semibold text-white shadow-sm"
                    : "text-white/80 hover:text-white hover:bg-white/10",
                )
              }
              style={({ isActive: active }) =>
                active ? { backgroundColor: secondary, borderLeftWidth: "4px", borderLeftColor: "rgba(255,255,255,0.6)" } : { borderLeftWidth: "4px", borderLeftColor: "transparent" }
              }
              title={label}
              onClick={() => setMobileOpen(false)}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {!collapsed && <span className="truncate flex-1 text-sm">{label}</span>}
              {!collapsed && typeof badge === "number" && badge > 0 && (
                <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full leading-none">
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {sidebarFooterActions && !collapsed && (
        <div className="border-t border-white/15 px-4 py-3">
          {sidebarFooterActions}
        </div>
      )}

      {/* Profile footer */}
      <div className="px-4 py-3 border-t border-white/15" style={{ backgroundColor: `${primary}DD` }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/20 grid place-items-center shrink-0 text-sm font-bold">
              {userInitial}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{displayName}</p>
                <p className="text-[11px] text-white/80 leading-tight truncate">
                  {role}
                </p>
              </div>
            )}
          </div>
          <button
            onClick={onLogout}
            className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 grid place-items-center transition"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="h-screen overflow-hidden bg-transparent"
      style={chromeStyle}
    >
      <div className="flex h-full">
        {/* Sidebar — desktop */}
        <aside
          className={cn(
            "hidden lg:flex fixed inset-y-0 left-0 flex-col text-white transition-all duration-300",
            DESIGN.zIndex.sidebar,
            collapsed ? DESIGN.layout.sidebarWidthCollapsed : DESIGN.layout.sidebarWidth,
          )}
          style={{ backgroundImage: "var(--agency-gradient-sidebar)" }}
        >
          {sidebarContent}
        </aside>

        {/* Main content */}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col bg-transparent transition-all duration-300",
            collapsed ? "lg:ml-20" : "lg:ml-64",
          )}
        >
          {/* Header */}
          <header
            className={cn(
              "sticky top-0 flex min-w-0 items-center gap-2 border-b border-gray-200/60 px-3 shadow-sm dark:border-slate-600/50 sm:gap-4 sm:px-4 md:px-6",
              hideDesktopHeader && "lg:hidden",
              DESIGN.zIndex.header,
              DESIGN.layout.headerHeight,
            )}
            style={{ backgroundImage: "var(--agency-gradient-header)" }}
          >
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden min-h-11 min-w-11 p-2 -ml-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 flex-shrink-0"
              aria-label="Ouvrir la navigation"
              aria-expanded={mobileOpen}
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 overflow-hidden">{headerLeft}</div>

            {/* Top-right */}
            <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
              {!headerActionsOnly && !headerLeft && (
                <div className="hidden sm:block text-right mr-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-white leading-tight">
                    {displayName}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-slate-400 leading-tight">{role}</p>
                </div>
              )}
              {headerRight}
              {!hideThemeToggle && (
                <button
                  type="button"
                  onClick={cycleTheme}
                  className="p-2 rounded-lg border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-gray-50 dark:hover:bg-slate-600 transition text-gray-600 dark:text-slate-300"
                  title={isDark ? "Mode clair" : "Mode sombre"}
                  aria-label={isDark ? "Mode clair" : "Mode sombre"}
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}
              {!headerActionsOnly && (
                <button
                  onClick={onLogout}
                  className="p-2 rounded-lg border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-gray-50 dark:hover:bg-slate-600 transition text-gray-600 dark:text-slate-300"
                  title="Se déconnecter"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>

          {/* Banner */}
          {banner}

          {/* Page content */}
          <main className={cn("flex-1 overflow-y-auto overflow-x-hidden min-w-0", DESIGN.pagePadding, "pb-24 lg:pb-4")}>
            <div className={cn("w-full min-w-0", DESIGN.pageWidth, mainClassName)}>
              {children ?? <Outlet />}
            </div>
          </main>
        </div>
      </div>

      <Sheet
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title={`Navigation — ${brandName}`}
        description={role}
      >
        <nav {...navigationProps} aria-label="Navigation mobile" className="grid gap-2">
          {sections.map((section) => {
            const Icon = section.icon;
            const active = isNavPathActive(pathname, section);
            return (
              <NavLink
                key={section.id ?? section.path}
                to={section.path}
                end={section.end}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold",
                  active ? "bg-orange-50 text-orange-700" : "text-slate-700 hover:bg-slate-100",
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="flex-1">{section.label}</span>
                {typeof section.badge === "number" && section.badge > 0 && (
                  <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs text-white">{section.badge}</span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </Sheet>

      {mobileNavigation.primary.length > 0 && (
        <nav {...navigationProps} aria-label="Navigation principale mobile" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95 lg:hidden">
          <div className={cn("mx-auto grid max-w-md gap-1", mobileNavigation.secondary.length > 0 ? "grid-cols-5" : "grid-cols-4")}>
            {mobileNavigation.primary.map(({ id, label, icon: Icon, to, match, badge, end }) => {
              const active = isNavigationItemActive(pathname, { to, match, end });
              return (
                <NavLink
                  key={id}
                  to={to}
                  end={end}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold leading-tight transition",
                    active
                      ? "bg-orange-50 text-orange-700 dark:bg-orange-950/35 dark:text-orange-200"
                      : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
                  )}
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="max-w-full truncate">{label}</span>
                  {typeof badge === "number" && badge > 0 && (
                    <span className="absolute right-2 top-1 rounded-full bg-red-500 px-1 text-[9px] leading-3 text-white">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
            {mobileNavigation.secondary.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-900"
                aria-label="Afficher plus de destinations"
              >
                <Menu className="h-4 w-4" />
                <span>Plus</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </div>
  );
};

/* ================================================================
   TABS LAYOUT (<=4 items)
   ================================================================ */
const TabsLayout: React.FC<LayoutVariantProps> = ({
  sections,
  role,
  displayName,
  userInitial,
  brandName,
  brandSubtitle,
  logoUrl,
  primary,
  secondary,
  headerLeft,
  headerRight,
  hideThemeToggle = false,
  onLogout,
  banner,
  children,
  mainClassName,
  hideTabsOnMobile = false,
  themeStorageKey,
  binaryThemeToggle = false,
}) => {
  const location = useLocation();
  const currentPath = `${location.pathname}${location.search}`;
  const { isDark, cycleTheme } = useTheme(themeStorageKey, binaryThemeToggle);
  const chromeStyle = useMemo(
    () => buildAgencyChromeStyleVars(primary, secondary, isDark),
    [primary, secondary, isDark]
  );

  return (
    <div
      className="min-h-screen bg-transparent"
      style={chromeStyle}
    >
      {/* Header */}
      <header
        className={cn(
          "sticky top-0 border-b border-gray-200/60 dark:border-slate-600/50",
          DESIGN.zIndex.header,
        )}
        style={{ backgroundImage: "var(--agency-gradient-header)" }}
      >
        <div className={cn("w-full min-w-0", DESIGN.pageWidth, "px-3 md:px-6 py-2.5 flex items-center justify-between gap-2 flex-nowrap overflow-hidden")}>
          {/* Brand */}
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={brandName}
                className="w-9 h-9 rounded-full object-cover border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 p-0.5 shrink-0"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-gray-100 dark:bg-slate-700 grid place-items-center shrink-0">
                <User className="w-5 h-5 text-gray-500 dark:text-slate-400" />
              </div>
            )}
            <div className="min-w-0 overflow-hidden">
              <div
                className="font-bold tracking-tight truncate text-base text-gray-900 dark:text-white"
                style={{ color: primary }}
              >
                {brandName}
              </div>
              {brandSubtitle && (
                <div className="hidden sm:block text-xs text-gray-500 dark:text-slate-400 truncate">
                  {brandSubtitle}
                </div>
              )}
            </div>
          </div>

          {/* Profile — top right */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                style={{ backgroundColor: primary }}
              >
                {userInitial}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-gray-900 dark:text-white truncate">
                  {displayName}
                </div>
                <div className="text-xs text-gray-500 dark:text-slate-400 truncate">{role}</div>
              </div>
            </div>
            {!hideThemeToggle && (
              <button
                type="button"
                onClick={cycleTheme}
                className="p-1.5 sm:p-2 rounded-lg border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-gray-50 dark:hover:bg-slate-600 transition text-gray-600 dark:text-slate-300"
                title={isDark ? "Mode clair" : "Mode sombre"}
                aria-label={isDark ? "Mode clair" : "Mode sombre"}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={onLogout}
              className="p-1.5 sm:p-2 rounded-lg border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-gray-50 dark:hover:bg-slate-600 transition text-gray-600 dark:text-slate-300"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab navigation */}
        <div
          className={cn(
            "border-t border-gray-200/60 dark:border-slate-600/50",
            hideTabsOnMobile && "hidden sm:block"
          )}
          style={{ backgroundImage: "var(--agency-gradient-subheader)" }}
        >
          <div className={cn("w-full min-w-0", DESIGN.pageWidth, "px-4 md:px-6 py-2")}>
            <div className="flex flex-nowrap gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap pb-1 -mb-1 scrollbar-thin">
              {sections.map(({ label, icon: Icon, path, badge, end, match }) => {
                const active = isNavPathActive(currentPath, { path, end, match });
                return (
                <NavLink
                  key={path}
                  to={path}
                  end={end}
                  className={() =>
                    cn(
                      "inline-flex shrink-0 items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition",
                      active
                        ? "text-white shadow-sm"
                        : "text-gray-600 dark:text-slate-300 bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-600",
                    )
                  }
                  style={() =>
                    active
                      ? { background: `linear-gradient(135deg, ${primary}, ${secondary})` }
                      : undefined
                  }
                >
                  <Icon className="w-4 h-4" />
                  {label}
                  {typeof badge === "number" && badge > 0 && (
                    <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full leading-none ml-1">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </NavLink>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Banner */}
      {banner}

      {/* Page content */}
      <main className={cn(DESIGN.pagePadding, "pb-8 overflow-x-hidden min-w-0")}>
        <div className={cn("w-full min-w-0", DESIGN.pageWidth, mainClassName)}>
          {children ?? <Outlet />}
        </div>
      </main>
    </div>
  );
};

export default InternalLayout;
