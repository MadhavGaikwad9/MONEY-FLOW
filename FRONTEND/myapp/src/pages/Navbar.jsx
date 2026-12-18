import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  BsArrowLeftRight,
  BsBoxArrowRight,
  BsChevronDown,
  BsGear,
  BsGraphUp,
  BsGrid1X2,
  BsList,
  BsMoon,
  BsPersonCircle,
  BsPiggyBank,
  BsQuestionCircle,
  BsSun,
  BsXLg,
} from "react-icons/bs";
import { ThemeContext } from "../context/ThemeContext";
import "./Navbar.css";

const navigationItems = [
  { to: "/dashboard", label: "Dashboard", Icon: BsGrid1X2, end: true },
  { to: "/transactions", label: "Transactions", Icon: BsArrowLeftRight },
  { to: "/analytics", label: "Analytics", Icon: BsGraphUp },
  { to: "/budget", label: "Budgets", Icon: BsPiggyBank },
];

const pageTitles = {
  "/dashboard": "Dashboard",
  "/transactions": "Transactions",
  "/analytics": "Analytics",
  "/budget": "Budgets",
  "/profile": "My Profile",
  "/settings": "Settings",
  "/contact": "Help & Support",
};

function getUserInitials(user) {
  const identity = user?.name?.trim() || user?.email?.split("@")[0] || "";
  return identity
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function Navbar({ user, onLogout }) {
  const { dark, setDark } = useContext(ThemeContext);
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(() =>
    window.matchMedia("(max-width: 767.98px)").matches
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const pageTitle = pageTitles[location.pathname] || "Money Flow";
  const initials = getUserInitials(user);

  useLayoutEffect(() => {
    const root = document.getElementById("root");
    if (!root) return undefined;

    const alreadyActive = root.classList.contains("ff-navigation-active");
    const previousOffset = root.style.getPropertyValue("--ff-nav-layout-offset");
    const previousCollapsedState = root.getAttribute("data-ff-navigation-collapsed");
    root.classList.add("ff-navigation-active");
    root.style.setProperty("--ff-nav-layout-offset", collapsed ? "84px" : "264px");
    root.setAttribute("data-ff-navigation-collapsed", String(collapsed));

    return () => {
      if (!alreadyActive) root.classList.remove("ff-navigation-active");
      if (previousOffset) {
        root.style.setProperty("--ff-nav-layout-offset", previousOffset);
      } else {
        root.style.removeProperty("--ff-nav-layout-offset");
      }
      if (previousCollapsedState === null) {
        root.removeAttribute("data-ff-navigation-collapsed");
      } else {
        root.setAttribute("data-ff-navigation-collapsed", previousCollapsedState);
      }
    };
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMobileOpen(false);
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!profileOpen) return undefined;

    const closeOnOutsideClick = (event) => {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setProfileOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 768px)");
    const updateViewport = (event) => {
      setMobileViewport(!event.matches);
      if (event.matches) setMobileOpen(false);
    };

    desktopQuery.addEventListener("change", updateViewport);
    return () => desktopQuery.removeEventListener("change", updateViewport);
  }, []);

  const toggleSidebar = () => {
    if (mobileViewport) {
      setMobileOpen((open) => !open);
    } else {
      setCollapsed((value) => !value);
    }
  };

  const closeMobileSidebar = () => setMobileOpen(false);
  const handleLogout = () => {
    setProfileOpen(false);
    closeMobileSidebar();
    onLogout?.();
  };

  return (
    <div
      className="ff-navbar-root"
      data-collapsed={collapsed ? "true" : "false"}
    >
      {mobileOpen && (
        <button
          type="button"
          className="ff-nav-backdrop"
          aria-label="Close navigation menu"
          onClick={closeMobileSidebar}
        />
      )}

      <aside
        className={`ff-sidebar offcanvas offcanvas-start${mobileOpen ? " show" : ""}`}
        role={mobileOpen ? "dialog" : undefined}
        aria-label="Primary navigation"
        aria-modal={mobileOpen ? "true" : undefined}
      >
        <div className="ff-sidebar-brand">
          <Link
            to="/dashboard"
            className="ff-brand-link"
            aria-label="Finance Flow dashboard"
            onClick={closeMobileSidebar}
          >
            <span className="ff-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M16 3 3 10l13 7 13-7-13-7Z" />
                <path d="m3 16 13 7 13-7M3 22l13 7 13-7" />
              </svg>
            </span>
            <span className="ff-brand-copy">
              <strong>Money Flow</strong>
              <small>PERSONAL FINANCE</small>
            </span>
          </Link>
          <button
            type="button"
            className="ff-icon-button ff-mobile-close"
            onClick={closeMobileSidebar}
            aria-label="Close navigation menu"
          >
            <BsXLg aria-hidden="true" />
          </button>
        </div>

        <nav className="ff-sidebar-nav" aria-label="Workspace">
          <span className="ff-nav-section-label">WORKSPACE</span>
          {navigationItems.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={closeMobileSidebar}
              className={({ isActive }) =>
                `ff-nav-link${isActive ? " active" : ""}`
              }
              title={collapsed ? label : undefined}
            >
              <Icon className="ff-nav-icon" aria-hidden="true" />
              <span className="ff-nav-label">{label}</span>
            </NavLink>
          ))}

          <span className="ff-nav-section-label ff-nav-section-secondary">
            PREFERENCES
          </span>
          <NavLink
            to="/settings"
            onClick={closeMobileSidebar}
            className={({ isActive }) =>
              `ff-nav-link${isActive ? " active" : ""}`
            }
            title={collapsed ? "Settings" : undefined}
          >
            <BsGear className="ff-nav-icon" aria-hidden="true" />
            <span className="ff-nav-label">Settings</span>
          </NavLink>
          <NavLink
            to="/contact"
            onClick={closeMobileSidebar}
            className={({ isActive }) =>
              `ff-nav-link${isActive ? " active" : ""}`
            }
            title={collapsed ? "Help & Support" : undefined}
          >
            <BsQuestionCircle className="ff-nav-icon" aria-hidden="true" />
            <span className="ff-nav-label">Help &amp; Support</span>
          </NavLink>
        </nav>

        <div className="ff-sidebar-footer">
          <div className="ff-sidebar-footer-mark" aria-hidden="true">
            <BsPiggyBank />
          </div>
          <div className="ff-sidebar-footer-copy">
            <strong>Your money, in focus.</strong>
            <span>Make every decision count.</span>
          </div>
        </div>
      </aside>

      <header className="ff-topbar">
        <div className="ff-topbar-leading">
          <button
            type="button"
            className="ff-icon-button ff-menu-toggle"
            onClick={toggleSidebar}
            aria-label={
              mobileViewport
                ? mobileOpen ? "Close navigation menu" : "Open navigation menu"
                : collapsed ? "Expand sidebar" : "Collapse sidebar"
            }
            aria-expanded={mobileViewport ? mobileOpen : !collapsed}
          >
            {mobileOpen ? <BsXLg aria-hidden="true" /> : <BsList aria-hidden="true" />}
          </button>
          <div className="ff-page-heading">
            <span className="ff-page-eyebrow">MONEY FLOW</span>
            <h1>{pageTitle}</h1>
          </div>
        </div>

        <div className="ff-topbar-actions">
          <button
            type="button"
            className="ff-icon-button ff-theme-toggle"
            onClick={() => setDark(!dark)}
            aria-label={`Switch to ${dark ? "light" : "dark"} theme`}
            title={`Switch to ${dark ? "light" : "dark"} theme`}
          >
            {dark ? <BsSun aria-hidden="true" /> : <BsMoon aria-hidden="true" />}
          </button>

          <div className="ff-profile" ref={profileRef}>
            <button
              type="button"
              className="ff-profile-trigger"
              onClick={() => setProfileOpen((open) => !open)}
              aria-expanded={profileOpen}
              aria-controls="ff-profile-menu"
              aria-label="Open profile menu"
            >
              <span className="ff-avatar" aria-hidden="true">
                {initials || <BsPersonCircle />}
              </span>
              <span className="ff-profile-summary">
                <strong>{user?.name || "My account"}</strong>
                <small>{user?.email || ""}</small>
              </span>
              <BsChevronDown
                className={`ff-profile-chevron${profileOpen ? " open" : ""}`}
                aria-hidden="true"
              />
            </button>

            {profileOpen && (
              <div className="ff-profile-menu" id="ff-profile-menu">
                <div className="ff-profile-menu-heading">
                  <strong>{user?.name || "My account"}</strong>
                  {user?.email && <span>{user.email}</span>}
                </div>
                <Link
                  to="/profile"
                  onClick={() => setProfileOpen(false)}
                >
                  <BsPersonCircle aria-hidden="true" />
                  My Profile
                </Link>
                <Link
                  to="/settings"
                  onClick={() => setProfileOpen(false)}
                >
                  <BsGear aria-hidden="true" />
                  Settings
                </Link>
                <button
                  type="button"
                  className="ff-logout-action"
                  onClick={handleLogout}
                >
                  <BsBoxArrowRight aria-hidden="true" />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
    </div>
  );
}

export default Navbar;
