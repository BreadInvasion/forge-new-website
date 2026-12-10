import React from "react";
import { User } from "src/interfaces";
import * as NavMenu from "@radix-ui/react-navigation-menu";
import { CaretDownIcon } from "@radix-ui/react-icons";
import * as Avatar from "../MyForge/components/Avatar";
import * as Hamburger from "./Hamburger";
import useAuth from "../Auth/useAuth";
import { UserPermission } from "src/enums";
import forgeLockupUrl from "../../assets/img/RPI_Lockup_Eng_Sm.svg?url";
import forgeLogoUrl from "src/assets/img/forge-logo-blue.svg?url";
import "./styles/UserMenu.scss";
import "./styles/NavBar.scss";
import { canUseAdmin } from '../Admin/adminSections';

const MILL_URL = 'https://manufacturing.eng.rpi.edu/facilities/mill';

interface NavBarProps {
  user: User;
  setAuth: (value: boolean) => void;
  isAuthed: boolean;
}

const UserMenu: React.FC<NavBarProps> = ({ user, isAuthed }) => {
  // logout() also stops the "you need to be logged in" alert from showing while signing out
  const { logout } = useAuth();

  if (isAuthed) {
    return (
      <NavMenu.Item className="user-item">
        <NavMenu.Trigger className="user-trigger">
          <Avatar.default user={user} isNav={true} />
          {user.RCSID}{" "}
          <CaretDownIcon className="caret-down dropdown-spinner" aria-hidden />
        </NavMenu.Trigger>
        <NavMenu.Content className="user-content">
          <NavMenu.Link className="link" href="/myforge">
            Summary
          </NavMenu.Link>
          <NavMenu.Link className="link" href="/myforge/create">
            Create
          </NavMenu.Link>
          <NavMenu.Link className="link" href="/" onSelect={() => logout()}>
            Logout
          </NavMenu.Link>
        </NavMenu.Content>
      </NavMenu.Item>
    );
  } else {
    return (
      <NavMenu.Item className="sign-in-button">
        <NavMenu.Link className="link" href="/login">
          Sign In
        </NavMenu.Link>
      </NavMenu.Item>
    );
  }
};

// The Admin link shows when the user can reach at least one admin section,
// rather than only when they hold every single permission.
const isAdmin = (user: User): boolean => {
  if (!Array.isArray(user?.permissions)) return false;

  return canUseAdmin((permission) =>
    user.permissions.includes(permission) ||
    user.permissions.includes(UserPermission.IS_SUPERUSER),
  );
};

export const NavBar: React.FC<NavBarProps> = ({ user, setAuth, isAuthed }) => {
  return (
    <NavMenu.Root
      className="nav-menu-root"
      delayDuration={1000 /* Prevent closing immediately after opening */}
    >
      {/* The brand area is two links: the logos and "THE FORGE" go home, while
          "The MILL" goes to the MILL's own page. A span rather than a div, so
          it does not match `.nav-menu-root > div`, the rule that gives the nav
          list its flex: 1. */}
      <span className="nav-brand">
        <NavMenu.Link className="logo-link" href="/">
          <img
            className="nav-rpi-lockup"
            src={forgeLockupUrl}
            alt="RPI Engineering lockup"
            width={197}
            height={40}
          />
          <div className="nav-brand-separator" aria-hidden="true" />
          <img
            className="nav-forge-sticker"
            src={forgeLogoUrl}
            alt="The Forge logo"
            width={1875}
            height={3111}
          />
          {/* The separator sits inside the home link so that every part of the
              brand except the words "The MILL" still goes to the landing page. */}
          <span className="logo-text">THE FORGE&nbsp;|&nbsp;</span>
        </NavMenu.Link>
        <span className="logo-text nav-brand-mill">
          <a
            className="nav-mill-link"
            href={MILL_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            The MILL
            <span className="nav-visually-hidden"> (opens in new tab)</span>
          </a>
        </span>
      </span>

      <NavMenu.List className="nav-menu-list">
        <NavMenu.Item className="list-item">
          <NavMenu.Link className="link" href="/getting-started">
            Create
          </NavMenu.Link>
        </NavMenu.Item>
        <NavMenu.Item className="list-item">
          <NavMenu.Link className="link" href="/status">
            Status
          </NavMenu.Link>
        </NavMenu.Item>
        <NavMenu.Item className="list-item">
          <NavMenu.Link className="link" href="/hours">
            Hours
          </NavMenu.Link>
        </NavMenu.Item>
        <NavMenu.Item className="user-item nav-info-item">
          <NavMenu.Trigger className="user-trigger">
            Info{" "}
            <CaretDownIcon
              className="caret-down dropdown-spinner"
              aria-hidden
            />
          </NavMenu.Trigger>
          <NavMenu.Content className="user-content">
            <NavMenu.Link className="link" href="/faq">
              FAQ
            </NavMenu.Link>
            <NavMenu.Link className="link" href="/faq/etiquette">
              Etiquette
            </NavMenu.Link>
            <NavMenu.Link className="link" href="/faq/materials">
              Material Information
            </NavMenu.Link>
            <NavMenu.Link className="link" href="/faq/about">
              About Us
            </NavMenu.Link>
          </NavMenu.Content>
        </NavMenu.Item>

        {isAuthed && isAdmin(user) && (
          <NavMenu.Item className="list-item">
            <NavMenu.Link className="link" href="/admin">
              Admin
            </NavMenu.Link>
          </NavMenu.Item>
        )}

        <Hamburger.default showAdmin={isAuthed && isAdmin(user)} />

        <li className="separator horizontal" aria-hidden="true" />

        <UserMenu user={user} setAuth={setAuth} isAuthed={isAuthed} />

        <NavMenu.Indicator className="indicator">
          <div className="arrow" />
        </NavMenu.Indicator>
      </NavMenu.List>
    </NavMenu.Root>
  );
};
