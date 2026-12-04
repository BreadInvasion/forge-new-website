import * as React from 'react';
import { showAlert } from 'src/components/shared/SiteDialogs';
import { FormEvent, useState } from 'react';
import { isAxiosError } from 'axios';
import useAuth from '../Auth/useAuth';
import { storeSessionToken } from '../Auth/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { User } from 'src/interfaces';

import AuthLayout, {
    AuthButtonRow,
    AuthDivider,
    AuthField,
    AuthFields,
    AuthLink,
    AuthPrimaryButton,
    AuthPrompt,
    AuthTitle,
} from './AuthLayout';
import { AuthAPI } from 'src/apis/AuthAPI';

export default function Login() {

    const [username, setUsername] = useState<string>('');
    const [password, setPassword] = useState<string>('');
    const [signingIn, setSigningIn] = useState(false);

    const { setAuth, setUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const getUserData = async (): Promise<User | null> => {
        try {
            const response = await AuthAPI.me();

            if (response.status === 200) {
                const result = await response.data;

                return result;
            } else {
                console.error('Retrieve User Data failed:', response.status);
            }
        } catch (error) {
            console.error('Error:', error);
        }
        return null;
    }

    const handleLogin = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
        e.preventDefault();
        if (signingIn) return;
        setSigningIn(true);

        try {
            const response = await AuthAPI.login(username, password);
            
            if (response.status === 200) {
                const result = response.data;
                const token = result.access_token;
                const expiration = Math.floor(Date.now() / 1000) + 3 * 60;
                storeSessionToken(token, expiration);
                setAuth(true);
                const userData = await getUserData();
                if (userData) {
                    setUser(userData);
                    localStorage.setItem('user', JSON.stringify(userData));
                }
                const from = location.state?.from?.pathname || '/myforge';
                navigate(from, { state: { justLoggedIn: true, profileLoaded: Boolean(userData) } });
            } else {
                showAlert('Please try again in a moment.', 'Sign-in failed');
            }
        } catch (error) {
            if (isAxiosError(error) && error.response?.status === 401) {
                showAlert('Check your username and password and try again.', 'Sign-in failed');
            } else if (isAxiosError(error) && error.response?.status === 403 &&
                typeof error.response.data?.detail === 'string') {
                showAlert(error.response.data.detail, 'Sign-in failed');
            } else {
                showAlert('Please try again in a moment.', 'Sign-in failed');
            }
        } finally {
            setSigningIn(false);
        }
    };

    return (
        <AuthLayout>
            <form onSubmit={handleLogin}>
                <AuthTitle>Sign In</AuthTitle>
                <AuthDivider />
                <AuthFields>
                    <AuthField>
                        <label htmlFor="login-rcsid">RCS ID</label>
                        <input
                            id="login-rcsid"
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            required
                            maxLength={10}
                            autoComplete="username"
                        />
                    </AuthField>
                    <AuthField>
                        <label htmlFor="login-password">Password</label>
                        <input
                            id="login-password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            autoComplete="current-password"
                        />
                    </AuthField>
                </AuthFields>
                <AuthLink to="/reset-password" $end>Forgot password?</AuthLink>
                <AuthButtonRow>
                    <AuthPrimaryButton type="submit" disabled={signingIn}>
                        {signingIn ? 'Signing in…' : 'Start Making!'}
                    </AuthPrimaryButton>
                </AuthButtonRow>
                <AuthDivider gap="20px 0 14px" />
                <AuthPrompt>
                    Don’t have an account? <AuthLink to="/register">Register here</AuthLink>
                </AuthPrompt>
            </form>
        </AuthLayout>
    )
}
