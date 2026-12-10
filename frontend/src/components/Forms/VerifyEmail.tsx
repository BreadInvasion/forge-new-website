import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import useAuth from '../Auth/useAuth';
import { AuthAPI } from 'src/apis/AuthAPI';
import AuthLayout, { AuthButtonRow, AuthDivider, AuthLink, AuthPrimaryButton, AuthPrompt, AuthTitle } from './AuthLayout';

const VerificationError = styled(AuthPrompt)`
    margin-top: var(--space-3);
    color: var(--color-red);
    font-weight: 600;
`;

export default function VerifyEmail() {
    const { token } = useParams<{ token: string }>();
    const { isAuthenticated, setUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    
    const [isLoading, setIsLoading] = useState(Boolean(token));
    const [isTokenValid, setIsTokenValid] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (!isAuthenticated) {
            navigate('/login', { state: { from: location } });
        }
    }, [isAuthenticated, navigate, location]);


    useEffect(() => {
        if (!isAuthenticated) return;

        if (!token) {
            setError('No verification token found');
            setIsLoading(false);
            return;
        }

        let active = true;
        setIsLoading(true);
        setIsTokenValid(false);
        setError(null);
        setSuccess(false);

        const validateToken = async () => {
            try {
                const result = await AuthAPI.checkEmailToken(token);
                if (!active) return;
                if (!result.success) {
                    setError('This email verification link is invalid or has expired.');
                    return;
                }
                setIsTokenValid(true);
            } catch {
                if (active) setError('Unable to check this link. It may have expired.');
            } finally {
                if (active) setIsLoading(false);
            }
        };

        validateToken();
        return () => { active = false; };
    }, [isAuthenticated, token]);

    useEffect(() => {
        if (!success) return;
        const timer = window.setTimeout(() => navigate('/myforge'), 2000);
        return () => window.clearTimeout(timer);
    }, [success, navigate]);

    const handleVerifyEmail = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!token || isLoading || !isTokenValid || success) return;

        setIsLoading(true);
        setError(null);

        try {
            const result = await AuthAPI.verifyEmail(token);

            if (result.success) {
                // Update the users new permission
                const userResponse = await AuthAPI.me().catch(() => null);
                if (userResponse?.status === 200) {
                    setUser(userResponse.data);
                    localStorage.setItem('user', JSON.stringify(userResponse.data));
                }
                setSuccess(true);
            } else {
                setError('This email verification link is invalid or has expired.');
                setIsTokenValid(false);
            }
        } catch (err) {
            console.error('Error verifying email:', err);
            setError('Unable to verify your email. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    const checkingLink = isLoading && !isTokenValid;

    return (
        <AuthLayout>
            <form onSubmit={handleVerifyEmail}>
                <AuthTitle>{success ? 'Email Verified' : 'Verify Your Email'}</AuthTitle>
                <AuthDivider />
                {!isAuthenticated && <AuthPrompt role="status">Redirecting to sign in…</AuthPrompt>}
                {isAuthenticated && checkingLink && <AuthPrompt role="status">Checking your verification link…</AuthPrompt>}
                {isAuthenticated && isTokenValid && !success && (
                    <AuthPrompt>Confirm your RPI email address to finish setting up your Forge account.</AuthPrompt>
                )}
                {error && <VerificationError role="alert">{error}</VerificationError>}
                {success && <AuthPrompt role="status">Your RPI email address is verified. Taking you to MyForge…</AuthPrompt>}
                {isAuthenticated && isTokenValid && !success && (
                    <AuthButtonRow>
                        <AuthPrimaryButton type="submit" disabled={isLoading}>
                            {isLoading ? 'Verifying Email…' : 'Verify Email'}
                        </AuthPrimaryButton>
                    </AuthButtonRow>
                )}
                {isAuthenticated && !isTokenValid && !checkingLink && (
                    <AuthButtonRow>
                        <AuthLink to="/myforge">Back to MyForge</AuthLink>
                    </AuthButtonRow>
                )}
            </form>
        </AuthLayout>
    );
}
