import './index.scss';
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import SiteDialogs from './components/shared/SiteDialogs';
import { AuthProvider } from './components/Auth/AuthContext';
import mobileAnvil from './assets/img/background_mobile_crop.webp';

// Start the hero image while its route module is still loading.
const pathname = location.pathname.replace(/\/+$/, '').toLowerCase();
if (pathname === '' || pathname === '/getting-started') {
  const preload = document.createElement('link');
  preload.rel = 'preload';
  preload.as = 'image';
  preload.fetchPriority = 'high';
  preload.href = window.matchMedia('(max-width: 768px)').matches
    ? mobileAnvil
    : '/anvil_with_benchys_right.webp';
  document.head.append(preload);
}

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);

root.render(
    <AuthProvider>
        <App />
        <SiteDialogs />
    </AuthProvider>
);
