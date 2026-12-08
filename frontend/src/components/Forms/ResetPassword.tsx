import React, { useEffect, useState } from 'react';
import { showAlert } from 'src/components/shared/SiteDialogs';
import { useNavigate, useParams } from 'react-router-dom';
import { AuthAPI } from 'src/apis/AuthAPI';
import Ruler from '../Home/Ruler';
import './styles/ResetPassword.scss';

const logoSvg = new URL('../../assets/img/logo.svg', import.meta.url).href;

export default function ResetPassword() {
    const { token } = useParams<{ token: string }>();
    const navigate = useNavigate();

    const [rcsid, setRcsid] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(Boolean(token));
    const [isTokenValid, setIsTokenValid] = useState(!token);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (!token) return;

        const validateToken = async () => {
            try {
                const result = await AuthAPI.checkPasswordToken(token);
                if (!result.success) {
                    showAlert('This password reset link is invalid or has expired.');
                    navigate('/reset-password');
                    return;
                }
                setIsTokenValid(true);
            } catch (err: any) {
                showAlert('This password reset link is invalid or has expired.');
                navigate('/reset-password');
            } finally {
                setIsLoading(false);
            }
        };

        validateToken();
    }, [token, navigate]);

    const handleResetRequest = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isLoading || !isTokenValid || success) return;
        setError(null);
        setIsLoading(true);

        try {
            if (!token) {
                const result = await AuthAPI.makePasswordToken({
                    token_type: 'password_reset',
                    rcsid: rcsid,
                });
                if (result.success) {
                    showAlert('A password reset email has been sent to your RPI email. (It may be in spam)');
                    navigate('/login');
                } else {
                    setError('Unable to send a password reset email for that RCSID.');
                }
                return;
            }

            if (password !== confirmPassword) {
                setError('Passwords do not match');
                return;
            }
            if (password.length < 5) {
                setError('Password must be at least 5 characters');
                return;
            }

            const result = await AuthAPI.resetPassword(token, {
                rcsid: rcsid,
                new_password: password,
            });
            if (result.success) {
                setSuccess(true);
                setTimeout(() => navigate('/login'), 2000);
            } else {
                setError('Password reset failed. Check your RCSID and try again.');
            }
        } catch (err: any) {
            setError(err?.detail || err?.message || 'An error occurred while resetting your password.');
        } finally {
            setIsLoading(false);
        }
    };

    const isRequestForm = !token;

    return (
        <div className='reset-password-container'>
            <Ruler variant="hero" />
            <form onSubmit={handleResetRequest}>
                <img src={logoSvg} alt='' className='form-logo' />
                <h1>{isRequestForm ? 'Reset Your Password' : 'Choose a New Password'}</h1>
                <p className='description'>
                    {isRequestForm
                        ? 'Enter your RCSID and we will send you a password reset link.'
                        : 'Enter your RCSID and choose a new password for your Forge account.'}
                </p>

                {error && <div className='error-message' role='alert'>{error}</div>}
                {success && (
                    <div className='success-message' role='status'>
                        {isRequestForm
                            ? 'Check your RPI email for a password reset link.'
                            : 'Password reset successfully'}
                    </div>
                )}

                {(isTokenValid || isLoading) && !success && (
                    <fieldset className='reset-password-fields' disabled={isLoading}>
                        <div className='reset-password-field'>
                            <label htmlFor='reset-rcsid'>RCSID</label>
                            <input
                                id='reset-rcsid'
                                type='text'
                                autoComplete='username'
                                value={rcsid}
                                onChange={(event) => setRcsid(event.target.value)}
                                required
                            />
                        </div>
                        {!isRequestForm && (
                            <>
                                <div className='reset-password-field'>
                                    <label htmlFor='reset-new-password'>New password</label>
                                    <input
                                        id='reset-new-password'
                                        type='password'
                                        autoComplete='new-password'
                                        value={password}
                                        onChange={(event) => setPassword(event.target.value)}
                                        required
                                    />
                                </div>
                                <div className='reset-password-field'>
                                    <label htmlFor='reset-confirm-password'>Confirm new password</label>
                                    <input
                                        id='reset-confirm-password'
                                        type='password'
                                        autoComplete='new-password'
                                        value={confirmPassword}
                                        onChange={(event) => setConfirmPassword(event.target.value)}
                                        required
                                    />
                                </div>
                            </>
                        )}
                        <div className='button-container'>
                            <button type='submit'>
                                {isLoading ? 'Please wait...' : isRequestForm ? 'Send Reset Link' : 'Reset Password'}
                            </button>
                        </div>
                    </fieldset>
                )}

                {token && !isLoading && !isTokenValid && !success && (
                    <div className='button-container'>
                        <button type='button' onClick={() => navigate('/reset-password')}>Request a New Link</button>
                    </div>
                )}
            </form>
        </div>
    );
}
