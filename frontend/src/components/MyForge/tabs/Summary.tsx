import React, { useEffect, useState, useRef } from "react";
import CurrentRole from '../../shared/CurrentRole';
import { showAlert } from 'src/components/shared/SiteDialogs';
import { useLocation, useNavigationType } from "react-router-dom";
import useAuth from '../../Auth/useAuth';
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRightIcon } from '@radix-ui/react-icons';
import { Link } from "react-router-dom";
import { MachineUsage } from 'src/interfaces';
import { UserPermission } from 'src/enums';
import { OmniAPI } from "src/apis/OmniAPI";
import { AuthAPI } from "src/apis/AuthAPI";
import PageRuler from '../../shared/PageRuler';
import rulerMask from '../../../assets/img/ruler-mask-tile.svg?url';
import '../styles/Summary.scss';
import '../styles/Dashboard.scss';

const LOGS_PER_PAGE = 5;
const SEMESTER_NAMES = ['Fall', 'Spring', 'Summer'];

const money = (value: number | string | undefined | null) => `$${Number(value ?? 0).toFixed(2)}`;

const semesterLabel = (raw: string | null | undefined): string => {
    if (!raw) return 'No semester';
    const year = raw.match(/\d{4}/)?.[0] ?? '';
    const lower = raw.toLowerCase();
    const name = SEMESTER_NAMES.find((n) => lower.includes(n.toLowerCase()))
        ?? SEMESTER_NAMES[Number(raw.match(/^\s*(\d)\b/)?.[1] ?? -1)]
        ?? raw;
    return year ? `${name} ${year}` : name;
};

interface UsageSummary {
    active_semester_id: string | null;
    semesters: { id: string; label: string }[];
    has_unassigned: boolean;
    spending: { machine: string; cost: string | number }[];
}

const parseServerTime = (value: string | null | undefined): Date | null => {
    if (!value) return null;
    const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
    return new Date(hasZone ? value : `${value}Z`);
};

const shortDate = (value: string | Date) =>
    new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });

const clockTime = (value: Date) =>
    value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '');

const elapsed = (seconds: number) => {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

const Summary: React.FC = () => {

    const { user, setUser, hasPermission } = useAuth();
    const location = useLocation();
    const navigationType = useNavigationType();

    const [currentUsage, setCurrentUsage] = React.useState<MachineUsage | null>(null);
    const [currentUsageCount, setCount] = useState<number>(0)
    const [hourlySessions, setHourlySessions] = useState<MachineUsage[]>([]);
    const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
    const [summaryError, setSummaryError] = useState(false);
    const [summaryAttempt, setSummaryAttempt] = useState(0);
    const [historyAttempt, setHistoryAttempt] = useState(0);
    const [activity, setActivity] = useState<{ filter: string; page: number; rows: MachineUsage[] | null } | null>(null);
    const [sessionStatus, setSessionStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [sessionAttempt, setSessionAttempt] = useState(0);
    
    const [showGraduationPrompt, setShowGraduationPrompt] = useState(false);
    const [savingGraduation, setSavingGraduation] = useState(false);
    const [graduationError, setGraduationError] = useState('');
    const graduationPromptHandled = useRef(false);
    const graduationTitle = useRef<HTMLHeadingElement>(null);
    const [showEmailVerificationPrompt, setShowEmailVerificationPrompt] = useState(false);

    const [semesterFilter, setSemesterFilter] = useState<string>('');
    const [page, setPage] = useState(1);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (graduationPromptHandled.current) return;
        if (!user?.id) return;

        const checkGraduationAndVerification = async () => {
            const semester = await OmniAPI.get("semesters", "current").catch(() => null);

            if (semester && user.checked_graduating !== semester.id) {
                setShowGraduationPrompt(true);
            } else if (!user.is_email_verified) {
                if (!location.state?.justLoggedIn) return;
                setShowEmailVerificationPrompt(true);
            }
        };
        checkGraduationAndVerification();
        graduationPromptHandled.current = true;
    }, [user.id, user.checked_graduating, user.is_email_verified]);

    const saveGraduationDetails = async (isGraduating: boolean) => {
        if (savingGraduation) return;
        setSavingGraduation(true);
        setGraduationError('');
        try {
            const data = await OmniAPI.edit("users", "graduation", {
                is_graduating: isGraduating,
            });

            setUser(data);
            localStorage.setItem("user", JSON.stringify(data));
            setShowGraduationPrompt(false);
            if (!data.is_email_verified) {
                setShowEmailVerificationPrompt(true);
            }
        } catch (error) {
            console.error("Error saving graduation details:", error);
            setGraduationError('Could not save your answer. Please try again.');
        } finally {
            setSavingGraduation(false);
        }
    };

    const resendVerificationEmail = async () => {
        setShowEmailVerificationPrompt(false);
        try {
            await AuthAPI.makeVerifyToken({ token_type: "email_verification" });
            showAlert('Open the verification link in your RPI inbox. Check your spam folder if you don’t see it.', 'Verification email sent');
        } catch (error) {
            console.error("Error sending verification email:", error);
            showAlert('Please try sending a new link in a moment.', 'Could not send verification email');
        }
    };

    const activeFilter = semesterFilter || usageSummary?.active_semester_id || 'all';

    useEffect(() => {
        let current = true;
        setSummaryError(false);
        OmniAPI.get('usages/me', 'summary').then((summary: UsageSummary) => {
            if (current) setUsageSummary(summary);
        }).catch(() => { if (current) setSummaryError(true); });
        return () => { current = false; };
    }, [summaryAttempt]);

    useEffect(() => {
        if (!usageSummary) return;
        let current = true;
        setActivity(null);
        OmniAPI.getAll('usages/me', {
            order_by: 'time_started', descending: true,
            offset: (page - 1) * LOGS_PER_PAGE, limit: LOGS_PER_PAGE + 1,
            semester_id: activeFilter === 'all' || activeFilter === 'unassigned' ? undefined : activeFilter,
            unassigned: activeFilter === 'unassigned' || undefined,
        }).then((rows: MachineUsage[]) => {
            if (current) setActivity({ filter: activeFilter, page, rows });
        }).catch(() => {
            if (current) setActivity({ filter: activeFilter, page, rows: null });
        });
        return () => { current = false; };
    }, [usageSummary, activeFilter, page, historyAttempt]);

    useEffect(() => {
        let current = true;
        setSessionStatus('loading');
        OmniAPI.get("usages/current", "me").then((data: MachineUsage[]) => {
            if (!current) return;
            const bookings = data.filter((usage) => !usage.hourly_active);
            setCurrentUsage(bookings[0] ?? null);
            setCount(bookings.length);
            setHourlySessions(data.filter((usage) => usage.hourly_active));
            setSessionStatus('ready');
        }).catch(() => { if (current) setSessionStatus('error'); });
        return () => { current = false; };
    }, [sessionAttempt]);

    useEffect(() => {
        // The user saved at login goes stale (e.g. semester_balance after a new usage),
        // so refresh it whenever the summary is opened.
        const refreshUser = async () => {
            try {
                const response = await AuthAPI.me();
                if (response.status === 200 && response.data) {
                    setUser(response.data);
                    localStorage.setItem("user", JSON.stringify(response.data));
                }
            } catch (error) {
                console.error("Error refreshing user data:", error);
            }
        };

        if (navigationType !== 'PUSH' || !location.state?.profileLoaded) refreshUser();
    }, []);

    const sessionStart = currentUsage ? new Date(currentUsage.time_started) : null;
    const sessionEnd = sessionStart && currentUsage
        ? new Date(sessionStart.getTime() + Number(currentUsage.duration) * 1000)
        : null;
    const failedAt = currentUsage?.failed ? parseServerTime(currentUsage.failed_at) : null;
    const sessionState: 'live' | 'finished' | 'failed' | null = !currentUsage
        ? null
        : currentUsage.failed
            ? 'failed'
            : sessionEnd && now >= sessionEnd.getTime()
                ? 'finished'
                : 'live';
    const elapsedUntil = sessionState === 'failed'
        ? (failedAt?.getTime() ?? now)
        : sessionState === 'finished' && sessionEnd
            ? sessionEnd.getTime()
            : now;

    useEffect(() => {
        if (sessionState !== 'live') return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [sessionState]);

    const activeActivity = activity?.filter === activeFilter && activity.page === page ? activity : null;
    const pageRows = activeActivity?.rows?.slice(0, LOGS_PER_PAGE) ?? [];
    const hasNextPage = (activeActivity?.rows?.length ?? 0) > LOGS_PER_PAGE;
    const spending = usageSummary?.spending ?? [];
    const maxSpending = Math.max(0, ...spending.map((row) => Number(row.cost)));

    const canUseMachines = hasPermission(UserPermission.CAN_USE_MACHINES) || hasPermission(UserPermission.CAN_USE_MACHINES_BETWEEN_SEMESTERS);
    const canFailMachines = hasPermission(UserPermission.CAN_FAIL_MACHINES);

    return (
        <div className='dash'>
            <Dialog.Root open={showGraduationPrompt} onOpenChange={setShowGraduationPrompt}>
                <Dialog.Portal>
                    <Dialog.Overlay className="AlertDialogOverlay" />
                    <Dialog.Content
                        className="AlertDialogContent mf-graduation-dialog"
                        onInteractOutside={(e) => e.preventDefault()}
                        onEscapeKeyDown={(e) => e.preventDefault()}
                        onOpenAutoFocus={(event) => {
                            event.preventDefault();
                            graduationTitle.current?.focus();
                        }}
                    >
                        <Dialog.Title className="AlertDialogTitle" ref={graduationTitle} tabIndex={-1}>
                            Are you graduating this semester?
                        </Dialog.Title>
                        <div className="AlertDialogBody">
                            <Dialog.Description className="AlertDialogDescription">
                                Your answer helps The Forge prepare this semester’s charge sheet.
                            </Dialog.Description>
                            {graduationError && <p className="mf-graduation-error" role="alert">{graduationError}</p>}
                            {savingGraduation && <p className="AlertDialogDescription" role="status">Saving your answer…</p>}
                            <div className="AlertDialogActions mf-graduation-dialog-actions">
                                <button type="button" className="Button" disabled={savingGraduation} onClick={() => saveGraduationDetails(true)}>
                                    Yes, I’m graduating
                                </button>
                                <button type="button" className="Button" disabled={savingGraduation} onClick={() => saveGraduationDetails(false)}>
                                    No, I’m not
                                </button>
                            </div>
                        </div>
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>
            <Dialog.Root open={showEmailVerificationPrompt} onOpenChange={setShowEmailVerificationPrompt}>
                <Dialog.Portal>
                    <Dialog.Overlay className="AlertDialogOverlay" />
                    <Dialog.Content className="AlertDialogContent" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
                        <Dialog.Title className="AlertDialogTitle">
                            Your email is not verified
                        </Dialog.Title>
                        <div className="AlertDialogBody">
                            <Dialog.Description className="AlertDialogDescription">
                                Open the verification link in your RPI email. If it expired, request a new link.
                            </Dialog.Description>
                            <div className="AlertDialogActions">
                                <button type="button" className="Button red" onClick={() => setShowEmailVerificationPrompt(false)}>
                                    Close
                                </button>
                                <button type="button" className="Button" onClick={resendVerificationEmail}>
                                    Resend Link
                                </button>
                            </div>
                        </div>
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>

            <section className='dash-section dash-section--info'>
                <PageRuler src={rulerMask} color='var(--color-navy)' width={79} zIndex={2} />
                <div className='dash-inner'>
                    <header className='dash-header'>
                        <div className='dash-header__titles'>
                            <h1 className='dash-title'>My Dashboard</h1>
                            <div className='dash-header__welcome'>
                                <p className='dash-welcome'>Welcome back{user.first_name ? `, ${user.first_name}` : ''}!</p>
                                <CurrentRole />
                            </div>
                        </div>
                            <div className='dash-actions'>
                                <Link className='dash-use-btn dash-use-btn--navy' to='/myforge/profile'>Edit Profile</Link>
                                {canFailMachines && (
                                    <Link className='dash-use-btn dash-use-btn--outline' to='/myforge/fail'>Failure Form</Link>
                                )}
                                {canUseMachines && (
                                    <Link className='dash-use-btn' to='/myforge/create'>+ Use a Machine</Link>
                                )}
                            </div>
                    </header>

                    <div className='dash-cards'>
                        <div className='dash-card dash-card--cost'>
                            <p className='dash-eyebrow'>SEMESTER COST</p>
                            <p className='dash-amount'>{money(user.semester_balance)}</p>
                            <p className='dash-caption'>Total spent this semester</p>
                        </div>

                        <div className={`dash-card dash-card--session${!currentUsage && hourlySessions.length > 0 ? ' dash-card--open-session' : ''}`}>
                            <div className='dash-session-top'>
                                <p className='dash-eyebrow'>CURRENT SESSION</p>
                                {sessionState === 'live' && <span className='dash-live'>Live</span>}
                                {sessionState === 'finished' && <span className='dash-live dash-live--done'>Finished</span>}
                                {sessionState === 'failed' && <span className='dash-live dash-live--failed'>Failed</span>}
                                {currentUsageCount > 1 && <span className='dash-more'>+{currentUsageCount - 1} more</span>}
                            </div>
                            {currentUsage && sessionStart ? (
                                <>
                                    <div className='dash-session-machine'>
                                        <div className='dash-session-name'>
                                            <span className='dash-dot' aria-hidden='true' />
                                            <div>
                                                <p className='dash-machine'>{currentUsage.machine_name}</p>
                                                {sessionState === 'failed' ? (
                                                    <p className='dash-muted dash-muted--failed'>Failed{failedAt ? ` at ${clockTime(failedAt)}` : ''}</p>
                                                ) : sessionEnd && (
                                                    <p className='dash-muted'>{sessionState === 'finished' ? 'Finished at' : 'Ends at'} {clockTime(sessionEnd)}</p>
                                                )}
                                            </div>
                                        </div>
                                        <p className='dash-muted dash-started'>Started at {clockTime(sessionStart)}</p>
                                    </div>
                                    <div className='dash-session-stats'>
                                        <div>
                                            <p className='dash-muted'>Elapsed Time</p>
                                            <p className='dash-stat'>{elapsed((elapsedUntil - sessionStart.getTime()) / 1000)}</p>
                                        </div>
                                        <div>
                                            <p className='dash-muted'>Session Cost</p>
                                            <p className='dash-stat'>{money(currentUsage.cost)}</p>
                                        </div>
                                    </div>
                                    {sessionState === 'failed' && (
                                        <p className='dash-session-note'>Your print failed. You may want to stop by the Forge.</p>
                                    )}
                                    {sessionState === 'finished' && (
                                        <p className='dash-session-note'>Your print should be done. Pick it up so a volunteer can clear the machine.</p>
                                    )}
                                </>
                            ) : hourlySessions.length === 0 && (
                                <p className='dash-empty' role="status">
                                    {sessionStatus === 'loading' ? 'Loading your current session…' :
                                        sessionStatus === 'error' ? <>Could not load your current session.{' '}
                                            <button type="button" onClick={() => setSessionAttempt((attempt) => attempt + 1)}>Retry</button></> :
                                            'You’re not using a machine right now.'}
                                </p>
                            )}
                            {hourlySessions.length > 0 && (
                                <ul className="dash-open-sessions">
                                    {hourlySessions.map((usage) => (
                                        <li className="dash-open-session" key={usage.machine_id}>
                                            <div className="dash-open-session__details">
                                                <p className="dash-machine">{usage.machine_name}</p>
                                                <div className="dash-open-session__meta">
                                                    <span className="dash-open-session__status">In use</span>
                                                    <p className="dash-muted">Started at <time dateTime={new Date(usage.time_started).toISOString()}>{clockTime(new Date(usage.time_started))}</time></p>
                                                </div>
                                            </div>
                                            <Link
                                                className="dash-use-btn dash-use-btn--navy dash-open-session__action"
                                                to={`/myforge/create?hourly=${usage.machine_id}`}
                                                aria-label={`Finish session for ${usage.machine_name}`}
                                            >
                                                Finish session <ArrowRightIcon aria-hidden="true" />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            <section className='dash-section dash-section--machines'>
                <PageRuler src={rulerMask} color='var(--color-red)' width={79} zIndex={2} />
                <div className='dash-inner'>
                    <div className='dash-row-head'>
                        <h2 className='dash-subtitle'>Your Spending by Machine Type</h2>
                        <p className='dash-period'>This Semester</p>
                    </div>
                    <div className='dash-panel dash-spending'>
                        {!usageSummary ? (
                            <p className='dash-empty' role="status">{summaryError ? <>
                                Could not load spending totals.{' '}
                                <button type="button" onClick={() => setSummaryAttempt((attempt) => attempt + 1)}>Retry</button>
                            </> : 'Loading spending totals…'}</p>
                        ) : spending.length === 0 ? (
                            <p className='dash-empty'>No machine usage this semester yet.</p>
                        ) : spending.map((row) => (
                            <div className='dash-bar-row' key={row.machine}>
                                <span className='dash-bar-label'>{row.machine}</span>
                                <span className='dash-bar-track'>
                                    <span className='dash-bar-fill' style={{ width: `${maxSpending > 0 ? Math.max(Number(row.cost) / maxSpending * 100, 2) : 2}%` }} />
                                </span>
                                <span className='dash-bar-value'>{money(row.cost)}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className='dash-section dash-section--activity'>
                <PageRuler src={rulerMask} color='var(--color-navy-mid)' width={79} zIndex={2} />
                <div className='dash-inner'>
                    <div className='dash-panel dash-activity'>
                        <div className='dash-activity-head'>
                            <h2 id='dash-activity-heading' className='dash-activity-title'>Recent Activity</h2>
                            <label className='dash-filter'>
                                <span>Filter:</span>
                                <select
                                    value={activeFilter}
                                    disabled={!usageSummary}
                                    onChange={(e) => { setSemesterFilter(e.target.value); setPage(1); }}
                                >
                                    {usageSummary?.semesters.map(({ id, label }) => (
                                        <option key={id} value={id}>{label}</option>
                                    ))}
                                    {usageSummary?.has_unassigned && <option value='unassigned'>Unassigned semester</option>}
                                    <option value='all'>All semesters</option>
                                </select>
                            </label>
                        </div>
                        <div className='dash-table-wrap' role='region' aria-labelledby='dash-activity-heading' tabIndex={0}>
                            <table className='dash-table'>
                                <thead>
                                    <tr>
                                        <th>SEMESTER</th>
                                        <th>DATE</th>
                                        <th>MACHINE</th>
                                        <th>COST</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pageRows.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className='dash-table-empty'>
                                                {summaryError || activeActivity?.rows === null ? <>
                                                    Could not load machine logs.{' '}
                                                    <button type="button" onClick={() => summaryError
                                                        ? setSummaryAttempt((attempt) => attempt + 1)
                                                        : setHistoryAttempt((attempt) => attempt + 1)}>Retry</button>
                                                </> : !activeActivity ? 'Loading machine logs…' : 'No machine logs for this filter.'}
                                            </td>
                                        </tr>
                                    ) : pageRows.map((usage) => (
                                        <tr key={`${usage.time_started}-${usage.machine_name}`}>
                                            <td>{semesterLabel(usage.semester)}</td>
                                            <td>{shortDate(usage.time_started)}</td>
                                            <td className='dash-table-machine'>
                                                {usage.machine_name}
                                                {usage.failed && <span className='dash-tag-failed'>Failed</span>}
                                            </td>
                                            <td>{money(usage.cost)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className='dash-activity-foot'>
                            <p>Page {page}</p>
                            <div className='dash-pager'>
                                <button type='button' aria-label='Previous page' disabled={page <= 1} onClick={() => setPage(page - 1)}>&lt;</button>
                                <button type='button' aria-label='Next page' disabled={!hasNextPage} onClick={() => setPage(page + 1)}>&gt;</button>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default Summary;
