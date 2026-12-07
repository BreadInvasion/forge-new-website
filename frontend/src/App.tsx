import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './components/Auth/AuthContext';
import { ProtectedRoute } from './components/Auth/ProtectedRoute';

import './App.scss';
import useAuth from './components/Auth/useAuth';
import { NavBar } from './components/NavBar/NavBar';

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

export default function App() {

    const { isAuthenticated, user, setAuth } = useAuth();

    return (
        <Router>
            <NavBar user={user} setAuth={setAuth} isAuthed={isAuthenticated}/>
            <Suspense fallback={<div>Loading...</div>}>
                <main className="page-content">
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
                </main>
                <Footer />
            </Suspense>
        </Router>
    );
}
