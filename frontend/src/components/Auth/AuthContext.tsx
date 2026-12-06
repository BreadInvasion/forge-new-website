import React, {
    createContext,
    useState,
    useEffect,
    useRef,
    ReactNode,
    useCallback,
} from "react";
import { useResetRecoilState } from "recoil";
import { isAxiosError } from "axios";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { userState } from "src/GlobalAtoms";
import { AuthAPI } from "src/apis/AuthAPI";
import { User } from "src/interfaces";
import { UserPermission } from 'src/enums';

import "./Auth.css"


interface AuthContextType {
    isAuthenticated: boolean;
    suppressAlertInProtectedRoute: boolean;
    user: User;
    setAuth: (value: boolean) => void;
    setUser: (value: User) => void;
    logout: () => void;
    hasPermission: (permission: UserPermission) => boolean;
}

const SESSION_WINDOW_MS = 5 * 60_000;
const REFRESH_INTERVAL_MS = 60_000;
const LOGOUT_TIME_WARNING = 2;

export function storeSessionToken(token: string) {
    const now = Date.now();
    localStorage.setItem('authToken', token);
    localStorage.setItem('token_expiration', String(Math.floor((now + SESSION_WINDOW_MS) / 1000)));
    localStorage.setItem('token_refresh_after', String(now + REFRESH_INTERVAL_MS));
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {

    const initialAuthState = !!(
        localStorage.getItem("token_expiration") &&
        Number(localStorage.getItem("token_expiration")) * 1000 > Date.now()
    );
    const [isAuthenticated, setAuth] = useState<boolean>(initialAuthState);

    const storedUser = localStorage.getItem("user");
    const initialUserData: User = storedUser
        ? JSON.parse(storedUser)
        : ({} as User);
    const [user, setUser] = useState<User>(initialUserData);

    const setDefaultUser = useResetRecoilState(userState);

    // Needed in order to not show the alert in the protected route
    const [suppressAlertInProtectedRoute, setSuppressAlertInProtectedRoute] = useState(false);

    useEffect(() => {
        if (isAuthenticated) setSuppressAlertInProtectedRoute(false);
    }, [isAuthenticated]);

    const [showWarningDialog, setShowWarningDialog] = useState(false);

    const [refreshWarning, setRefreshWarning] = useState('');
    const [stayingLoggedIn, setStayingLoggedIn] = useState(false);
    const retryAfter = useRef(0);
    const lastActivity = useRef<number | null>(null);



    // -------------------------
    //       LOGOUT HELPER
    // -------------------------
    const logout = useCallback(() => {
        setShowWarningDialog(false);
        setRefreshWarning('');
        retryAfter.current = 0;
        lastActivity.current = null;

        setSuppressAlertInProtectedRoute(true);
        setUser({} as User);
        setDefaultUser();
        localStorage.removeItem("authToken");
        localStorage.removeItem("token_expiration");
        localStorage.removeItem("token_refresh_after");
        localStorage.removeItem("user");
        setAuth(false);
    }, [setDefaultUser]);



    // -------------------------
    //       REFRESH HELPER
    // -------------------------
    const pendingRefresh = useRef<{ token: string; request: Promise<boolean> } | null>(null);
    const refreshToken = useCallback(() => {
        const currentToken = localStorage.getItem("authToken");
        if (!currentToken) return;
        if (pendingRefresh.current?.token === currentToken) {
            return pendingRefresh.current.request;
        }

        const request = (async () => {
            try {
                const response = await AuthAPI.refresh();
                if (localStorage.getItem("authToken") !== currentToken) return false;
                storeSessionToken(response.data.access_token);
                retryAfter.current = 0;
                setAuth(true);
                return true;
            } catch (error) {
                if (localStorage.getItem("authToken") !== currentToken) return false;
                const status = isAxiosError(error) ? error.response?.status : undefined;
                if (status === 401 || status === 403 || status === 404) logout();
                else retryAfter.current = Date.now() + 5_000;
                return false;
            } finally {
                if (pendingRefresh.current?.token === currentToken) pendingRefresh.current = null;
            }
        })();

        pendingRefresh.current = { token: currentToken, request };
        return request;
    }, [logout]);



    // -------------------------
    //   HANDLE USER ACTIVITY
    // -------------------------
    const handleUserActivity = useCallback(() => {
        if (!isAuthenticated || showWarningDialog || document.hidden) return;

        const now = Date.now();
        lastActivity.current = now;

        const tokenExp = localStorage.getItem("token_expiration");
        if (!tokenExp) return;

        const timeLeft = Number(tokenExp) * 1000 - now;
        const refreshAfter = localStorage.getItem("token_refresh_after");

        // Older sessions may lack a refresh timestamp.
        const shouldRefresh = refreshAfter === null
            ? timeLeft < SESSION_WINDOW_MS - REFRESH_INTERVAL_MS
            : now >= Number(refreshAfter);
        if (timeLeft > 0 && shouldRefresh && now >= retryAfter.current) {
            void refreshToken();
        }

    }, [isAuthenticated, showWarningDialog, refreshToken]);

    useEffect(() => {
        const activityEvents = ["mousemove", "pointerdown", "click", "keydown", "scroll"];
        const options = { capture: true, passive: true };
        activityEvents.forEach((event) => window.addEventListener(event, handleUserActivity, options));

        return () => {
            activityEvents.forEach((event) => window.removeEventListener(event, handleUserActivity, options));
        };
    }, [handleUserActivity]);



    // -------------------------
    //  CHECK TOKEN ON MOUNT
    // -------------------------
    useEffect(() => {
        const tokenExp = localStorage.getItem("token_expiration");
        if (tokenExp && Number(tokenExp) * 1000 > Date.now()) {
            setAuth(true);
            setUser(initialUserData);
        } else {
            logout();
        }
    }, []);



    // -------------------------
    //  PERIODIC EXPIRATION CHECK
    // -------------------------
    useEffect(() => {
        if (!isAuthenticated) return;

        const intervalId = setInterval(() => {
            const tokenExp = localStorage.getItem("token_expiration");
            if (!tokenExp) {
                logout();
                return;
            }

            const timeLeft = Number(tokenExp) * 1000 - Date.now();
            if (timeLeft <= 0) {
                // token is expired => logout
                logout();
                return;
            }

            // A different tab can renew the shared session while the warning is open.
            if (timeLeft >= LOGOUT_TIME_WARNING * 60_000) {
                setShowWarningDialog(false);
                return;
            }
            if (showWarningDialog || pendingRefresh.current?.token === localStorage.getItem('authToken')) return;

            const now = Date.now();
            const recentlyActive = lastActivity.current !== null && now - lastActivity.current < REFRESH_INTERVAL_MS;
            if (!document.hidden && recentlyActive && retryAfter.current === 0) {
                void refreshToken();
                return;
            }
            setShowWarningDialog(true);
        }, 15_000); // check every 15s

        return () => clearInterval(intervalId);
    }, [isAuthenticated, showWarningDialog, logout, refreshToken]);



    // -------------------------
    //   MODAL "STAY LOGGED IN"
    // -------------------------
    const stayLoggedIn = useCallback(async () => {
        setStayingLoggedIn(true);
        setRefreshWarning('');
        if (await refreshToken()) {
            setShowWarningDialog(false);
        } else if (localStorage.getItem('authToken')) {
            setRefreshWarning('Could not renew your session. Check your connection and try again.');
        }
        setStayingLoggedIn(false);
    }, [refreshToken]);


    // ---------------
    // USER CHOOSES LOG OUT
    // ---------------
    const confirmLogout = useCallback(() => {
        logout();
    }, [logout]);

    
    // -------------------------
    //   PERMISSIONS HELPER FUNCTION
    // -------------------------
    const hasPermission = (permission: UserPermission) => (
        !!user.permissions && ( user.permissions.includes(permission) || user.permissions.includes(UserPermission.IS_SUPERUSER))
    );

    return (
        <AuthContext.Provider
            value={{
                isAuthenticated,
                suppressAlertInProtectedRoute,
                user,
                setAuth,
                setUser,
                logout,
                hasPermission,
            }}
        >
            {/*
                Radix AlertDialog that opens automatically (no <AlertDialog.Trigger>) 
                Because we control `open` state ourselves.
            */}
            <AlertDialog.Root
                open={showWarningDialog}
                onOpenChange={(open) => {
                    // If the user closed the dialog without choosing "Stay" or "Log Out",
                    if (!open && showWarningDialog) {
                        logout();
                    }
                }}
            >
                <AlertDialog.Portal>
                    <AlertDialog.Overlay className="AlertDialogOverlay" />
                    <AlertDialog.Content className="AlertDialogContent">
                        <AlertDialog.Title className="AlertDialogTitle">
                            Your session will expire soon
                        </AlertDialog.Title>
                        <div className="AlertDialogBody">
                            <AlertDialog.Description className="AlertDialogDescription">
                                {`You have less than ${LOGOUT_TIME_WARNING} minutes remaining. `
                                    + `Would you like to stay logged in?`}
                            </AlertDialog.Description>
                            {refreshWarning && <p role="alert">{refreshWarning}</p>}
                            <div className="AlertDialogActions">
                                {/*
                                    "Cancel" = STAY LOGGED IN
                                    Radix will call "onOpenChange(false)" automatically.
                                */}
                                <AlertDialog.Cancel asChild>
                                    <button className="Button" disabled={stayingLoggedIn} onClick={(e) => {
                                        stayLoggedIn();
                                        e.preventDefault();
                                    }}>
                                        {stayingLoggedIn ? 'Renewing…' : 'Stay Logged In'}
                                    </button>
                                </AlertDialog.Cancel>

                                <AlertDialog.Action asChild>
                                    <button className="Button red" onClick={(e) => {
                                        confirmLogout();
                                        e.preventDefault();
                                    }}>
                                        Log Out
                                    </button>
                                </AlertDialog.Action>
                            </div>
                        </div>
                    </AlertDialog.Content>
                </AlertDialog.Portal>
            </AlertDialog.Root>

            {children}
        </AuthContext.Provider>
    );
};

export { AuthContext, AuthProvider };
