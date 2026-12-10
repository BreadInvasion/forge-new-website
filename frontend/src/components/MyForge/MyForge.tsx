import React, { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import bgPattern from 'src/assets/img/background.svg?url';
import { ADMIN_SECTIONS } from '../Admin/adminSections';

import './styles/MyForge.scss';
import './styles/TabStyles.scss';
const Summary = lazy(() => import('./tabs/Summary'));
const Usages = lazy(() => import('./tabs/Usages'));
const Profile = lazy(() => import('./tabs/Profile'));
const DynamicMachineForm = lazy(() => import('./tabs/UseAMachine').then(({ DynamicMachineForm }) => ({ default: DynamicMachineForm })));
const FailAMachineForm = lazy(() => import('./tabs/FailAMachine').then(({ FailAMachineForm }) => ({ default: FailAMachineForm })));

const MyForge: React.FC = () => {
    /** MyForge Component
     *  - Routes the logged-in user through their dashboard + related forms.
     *  - The Summary dashboard now matches the Member/Volunteer Figma frames:
     *    the action buttons (Failure Form, + Use a Machine, Admin) are rendered
     *    inline at the top of the dashboard, so the old sidebar has been
     *    removed. Volunteer = has CAN_FAIL_MACHINES. Admin/superuser also gets
     *    the Admin button.
     *  - A hex-pattern background (the same asset used on the Admin / Status /
     *    Hours pages) is painted behind the content to match the Figma.
    */

    return (
        <div className="myforge">
            <div
                className="myforge-bg-pattern"
                style={{ backgroundImage: `url(${bgPattern})` }}
                aria-hidden="true"
            />
            <div className="myforge-content">
                <Suspense fallback={<div></div>}>
                    <Routes>
                        <Route index element={<Summary />} />
                        <Route path="summary" element={<Summary />} />
                        <Route path="create" element={<DynamicMachineForm />} />
                        <Route path="fail" element={<FailAMachineForm />} />
                        <Route path="usages" element={<Usages />} />
                        <Route path="profile" element={<Profile />} />
                        {ADMIN_SECTIONS.map(({ path }) => (
                            <Route key={path} path={path} element={<Navigate to={`/admin/${path}`} replace />} />
                        ))}
                    </Routes>
                </Suspense>
            </div>
        </div>
    );
};

export default MyForge;
