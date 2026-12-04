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

const LOGOUT_TIME_LIMIT = 5;    // minutes user can stay logged in
const LOGOUT_TIME_WARNING = 2;  // minutes before loguot when warning will show

export function storeSessionToken(token: string, expiresAt: number) {
    localStorage.setItem('authToken', token);
    localStorage.setItem('token_expiration', String(expiresAt));
    localStorage.setItem('token_refresh_after', String(Date.now() + 60_000));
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

    const [warningShown, setWarningShown] = useState(false);

    const [showWarningDialog, setShowWarningDialog] = useState(false);

    const [refreshWarning, setRefreshWarning] = useState('');
    const [stayingLoggedIn, setStayingLoggedIn] = useState(false);
    const retryAfter = useRef(0);



    // -------------------------
    //       LOGOUT HELPER
    // -------------------------
    const logout = useCallback(() => {
        setShowWarningDialog(false);
        setWarningShown(false);
        setRefreshWarning('');
        retryAfter.current = 0;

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
                const expiration = Math.floor(Date.now() / 1000) + LOGOUT_TIME_LIMIT * 60;
                storeSessionToken(response.data.access_token, expiration);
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
    const handleUserActivity = useCallback(async () => {
        if (!isAuthenticated) return;
        if (showWarningDialog) return;

        const tokenExp = localStorage.getItem("token_expiration");
        if (!tokenExp) return;

        const timeLeft = Number(tokenExp) * 1000 - Date.now();
        const refreshAfter = localStorage.getItem("token_refresh_after");

        // Older sessions may lack a refresh timestamp.
        const shouldRefresh = refreshAfter === null
            ? timeLeft < (LOGOUT_TIME_LIMIT - 1) * 60 * 1000
            : Date.now() >= Number(refreshAfter);
        if (timeLeft > 0 && shouldRefresh && Date.now() >= retryAfter.current) {
            await refreshToken();
        }

    }, [isAuthenticated, showWarningDialog, refreshToken]);

    // Attach activity listeners (mousemove, click, keydown)
    useEffect(() => {
        window.addEventListener("mousemove", handleUserActivity);
        window.addEventListener("click", handleUserActivity);
        window.addEventListener("keydown", handleUserActivity);

        return () => {
            window.removeEventListener("mousemove", handleUserActivity);
            window.removeEventListener("click", handleUserActivity);
            window.removeEventListener("keydown", handleUserActivity);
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

            // If less than LOGOUT_TIME_WARNING minutes remain, show the Radix AlertDialog (once)
            if (timeLeft < LOGOUT_TIME_WARNING * 60 * 1000 && !warningShown) {
                setWarningShown(true);
                setShowWarningDialog(true);

            }
        }, 15_000); // check every 15s

        return () => clearInterval(intervalId);
    }, [isAuthenticated, warningShown, logout]);



    // -------------------------
    //   MODAL "STAY LOGGED IN"
    // -------------------------
    const stayLoggedIn = useCallback(async () => {
        setStayingLoggedIn(true);
        setRefreshWarning('');
        if (await refreshToken()) {
            setShowWarningDialog(false);
            setWarningShown(false);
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
