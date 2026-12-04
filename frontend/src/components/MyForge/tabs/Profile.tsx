import React, { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { OmniAPI } from 'src/apis/OmniAPI';
import { User } from 'src/interfaces';
import { errorMessage } from '../../Admin/AdminForm';
import useAuth from '../../Auth/useAuth';
import Majors from '../../../data/sorted_majors.json';
import Genders from '../../../data/genders.json';
import Pronouns from '../../../data/pronouns.json';
import '../styles/Profile.scss';

function ProfileForm({ user, setUser }: { user: User; setUser: (user: User) => void }) {
    const [firstName, setFirstName] = useState(user.first_name);
    const [lastName, setLastName] = useState(user.last_name);
    const [major, setMajor] = useState(user.major ?? '');
    const [gender, setGender] = useState(user.gender_identity);
    const [pronouns, setPronouns] = useState(user.pronouns);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        setSaved(false);
        const changes = {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            major,
            gender_identity: gender,
            pronouns,
        };
        try {
            await OmniAPI.edit('users', 'edit', changes);
            const updated = { ...user, ...changes };
            setUser(updated);
            localStorage.setItem('user', JSON.stringify(updated));
            setSaved(true);
        } catch (err) {
            setError(errorMessage(err, 'Could not save your profile. Please try again.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="profile-page">
            <Link className="profile-back" to="/myforge"><ArrowLeftIcon aria-hidden="true" /> Back to dashboard</Link>
            <form className="profile-card" onSubmit={save} onChange={() => setSaved(false)}>
                <header className="profile-header">
                    <h1>Edit Profile</h1>
                </header>
                <div className="profile-body">
                    <section className="profile-details" aria-labelledby="profile-details-heading">
                        <h2 id="profile-details-heading">Personal details</h2>
                        <div className="profile-grid">
                            <label className="profile-field">
                                <span>First name</span>
                                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" maxLength={64} required />
                            </label>
                            <label className="profile-field">
                                <span>Last name</span>
                                <input value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" maxLength={64} required />
                            </label>
                            <label className="profile-field profile-field--wide">
                                <span>Major</span>
                                <select value={major} onChange={(e) => setMajor(e.target.value)}>
                                    <option value="">No major selected</option>
                                    {major && !Majors.Majors.includes(major) && <option value={major}>{major}</option>}
                                    {Majors.Majors.map((item) => <option key={item} value={item}>{item}</option>)}
                                </select>
                            </label>
                            <label className="profile-field">
                                <span>Gender identity</span>
                                <select value={gender} onChange={(e) => setGender(e.target.value)}>
                                    {Genders.Genders.map((item) => <option key={item.Gender} value={item.Gender}>{item['Display Value']}</option>)}
                                </select>
                            </label>
                            <label className="profile-field">
                                <span>Pronouns</span>
                                <select value={pronouns} onChange={(e) => setPronouns(e.target.value)}>
                                    {Pronouns.Pronouns.map((item) => <option key={item.Pronouns} value={item.Pronouns}>{item['Display Value']}</option>)}
                                </select>
                            </label>
                        </div>
                    </section>
                </div>
                <footer className="profile-footer">
                    {error && <p className="profile-feedback profile-feedback--error" role="alert">{error}</p>}
                    {saved && <p className="profile-feedback" role="status">Profile saved.</p>}
                    <button type="submit" className="profile-save" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
                </footer>
            </form>
        </div>
    );
}

export default function Profile() {
    const { user, setUser } = useAuth();
    return user.id
        ? <ProfileForm key={user.id} user={user} setUser={setUser} />
        : <p role="status">Could not load your profile. Reload the page to try again.</p>;
}
