import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './components/Auth/AuthContext';
import { ProtectedRoute } from './components/Auth/ProtectedRoute';

import './App.scss';
import useAuth from './components/Auth/useAuth';
import { NavBar } from './components/NavBar/NavBar';
import { ADMIN_SECTIONS } from './components/Admin/adminSections';

const Home = lazy(() => import('./components/Home/Home'));
const Footer = lazy(() => import('./components/Footer/Footer'));
const Status = lazy(() => import('./components/Status/Status'));
const Login = lazy(() => import('./components/Forms/Login'));
const Register = lazy(() => import('./components/Forms/Register'));
const VerifyEmail = lazy(() => import('./components/Forms/VerifyEmail'));
const ResetPassword = lazy(() => import('./components/Forms/ResetPassword'));
const ComingSoon = lazy(() => import('./components/Home/ComingSoon'));
const MyForge = lazy(() => import('./components/MyForge/MyForge'));
const Admin = lazy(() => import('./components/Admin/Admin'));
const Hours = lazy(() => import('./components/Hours/Hours'));
const GettingStarted = lazy(() => import('./components/GettingStarted/GettingStarted'));
const Materials = lazy(() => import('./components/Materials/Materials'));
const Etiquette = lazy(() => import('./components/Etiquette/Etiquette'));
const FAQ = lazy(() => import('./components/FAQ/FAQ'));
const About = lazy(() => import('./components/About/About'));

let partyMode: boolean = false;
const konamiCode = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a', 'Enter'];
let pressedKeys: string[] = [];

document.addEventListener('keydown', (event) => {
    pressedKeys.push(event.key);
    pressedKeys = pressedKeys.slice(-konamiCode.length);
    if (JSON.stringify(pressedKeys) === JSON.stringify(konamiCode)) {
        partyMode = !partyMode;
        const all = document.querySelectorAll('*');
        all.forEach(element => {
            if (partyMode) {element.classList.add('party-mode');}
            else {element.classList.remove('party-mode');}
        })
    }
});

const PAGE_TITLES: Record<string, string> = {
    '/status': 'Machine Status',
    '/login': 'Sign In',
    '/register': 'Register',
    '/reset-password': 'Reset Your Password',
    '/hours': 'Hours',
    '/getting-started': 'Getting Started',
    '/faq': 'Frequently Asked Questions',
    '/faq/etiquette': 'Forge Etiquette',
    '/faq/materials': 'Material Information',
    '/faq/about': 'About the Forge',
    '/myforge': 'My Dashboard',
    '/myforge/summary': 'My Dashboard',
    '/myforge/create': 'Machine Usage Form',
    '/myforge/fail': 'Failure Form',
    '/myforge/usages': 'My Usages',
    '/myforge/profile': 'Edit Profile',
    '/admin': 'Admin',
    '/user': 'Coming Soon',
    ...Object.fromEntries(ADMIN_SECTIONS.map(({ path, label }) => [`/admin/${path}`, `${label} | Admin`])),
};

function Site() {

    const { isAuthenticated, user, setAuth } = useAuth();
    const { pathname } = useLocation();
    const main = useRef<HTMLElement>(null);
    const previousPathname = useRef(pathname);

    useEffect(() => {
        const path = pathname.replace(/\/+$/, '').toLowerCase();
        const pageTitle = PAGE_TITLES[path]
            ?? (path.startsWith('/reset/') ? 'Choose a New Password'
                : path.startsWith('/verify-email/') ? 'Verify Your Email'
                : path.startsWith('/create/') ? 'Coming Soon'
                : path ? 'Page Not Found' : '');
        document.title = pageTitle ? `${pageTitle} | The Forge` : 'The Forge';

        if (previousPathname.current !== pathname) {
            main.current?.focus({ preventScroll: true });
            previousPathname.current = pathname;
        }
    }, [pathname]);

    return (
        <>
            <a className="skip-link" href="#main-content">Skip to main content</a>
            <NavBar user={user} setAuth={setAuth} isAuthed={isAuthenticated}/>
            <main id="main-content" className="page-content" tabIndex={-1} ref={main}>
                <Suspense fallback={<div role="status">Loading page…</div>}>
                <Routes>
                    <Route path="/" Component={Home} />
                    <Route path="/status" Component={Status} />
                    <Route path="/login" Component={Login} />
                    <Route path="/register" Component={Register} />
                    <Route path="/reset-password" Component={ResetPassword} />
                    <Route path="/reset/:token" Component={ResetPassword} />
                    <Route path="/verify-email/:token" element={
                        <ProtectedRoute>
                            <VerifyEmail />
                        </ProtectedRoute>
                    } />
                    <Route path="/hours" Component={Hours} />

                    {/* Legacy learn routes. The wiki's questions all live on /faq now,
                        and the guides never had content. Kept as redirects so older
                        links and bookmarks land on the page that replaced them. */}
                    <Route path="/learn" element={<Navigate to="/faq" replace />} />
                    <Route path="/learn/about" element={<Navigate to="/faq/about" replace />} />
                    <Route path="/learn/3d-printing-guide" element={<Navigate to="/faq" replace />} />
                    <Route path="/learn/laser-engraving-guide" element={<Navigate to="/faq" replace />} />
                    <Route path="/learn/sticker-preparation" element={<Navigate to="/faq" replace />} />
                    <Route path="/learn/troubleshooting" element={<Navigate to="/faq" replace />} />

                    {/* New UX routes — pages coming soon */}
                    <Route path="/getting-started" Component={GettingStarted} />
                    <Route path="/faq" Component={FAQ} />
                    <Route path="/faq/etiquette" Component={Etiquette} />
                    <Route path="/faq/materials" Component={Materials} />
                    <Route path="/faq/about" Component={About} />
                    <Route path="/admin/*" element={
                        <ProtectedRoute>
                            <Admin />
                        </ProtectedRoute>
                    } />

                    <Route path="/myforge/*" element={
                        <ProtectedRoute>
                            <MyForge />
                        </ProtectedRoute>
                    }/>
                    <Route path="/create/3dprint" element={
                        <ProtectedRoute>
                            <ComingSoon />
                        </ProtectedRoute>
                    } />
                    <Route path="/create/laser" element={
                        <ProtectedRoute>
                            <ComingSoon />
                        </ProtectedRoute>
                    } />
                    <Route path="/create/sticker" element={
                        <ProtectedRoute>
                            <ComingSoon />
                        </ProtectedRoute>
                    } />
                    <Route path="/create/all" element={
                        <ProtectedRoute>
                            <ComingSoon />
                        </ProtectedRoute>
                    } />
                    <Route path="/user" element={
                        <ProtectedRoute>
                            <ComingSoon />
                        </ProtectedRoute>
                    } />
                    <Route path="*" element={
                        <div className="flex-column-cover">
                            <h1>Page not found</h1>
                            <p>That link may be out of date, or the page may have moved.</p>
                            <a href="/">Go to the home page</a>
                        </div>
                    } />
                </Routes>
                </Suspense>
            </main>
            <Suspense fallback={null}>
                <Footer />
            </Suspense>
        </>
    );
}

export default function App() {
    return <Router><Site /></Router>;
}
