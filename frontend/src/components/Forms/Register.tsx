import React, { useState } from 'react';
import { showAlert } from 'src/components/shared/SiteDialogs';
import styled from 'styled-components';
import Majors from '../../data/sorted_majors.json';
import AuthLayout, {
    AuthButtonRow,
    AuthCheck,
    AuthChecks,
    AuthDivider,
    AuthField,
    AuthFields,
    AuthPrimaryButton,
    AuthRequired,
    AuthTitle,
} from './AuthLayout';
import { useNavigate } from 'react-router-dom';
import useAuth from '../Auth/useAuth';
import { OmniAPI } from '../../apis/OmniAPI';
import axios from 'axios';
// import { ReactComponent as Logo } from 'logo.svg';


const formFields = [
    {
        type: "text",
        label: "First Name",
        id: "first-name",
        autoComplete: "given-name",
    },
    {
        type: "text",
        label: "Last Name",
        id: "last-name",
        autoComplete: "family-name",
    },
    {
        type: "text",
        label: "RCSID",
        id: "rcsid",
        autoComplete: "username",
    },
    {
        type: "text",
        label: "RIN",
        id: "rin",
    },
    {
        type: "dropdown",
        label: "Major",
        id: "major",
        placeholder: "Select a major",
    },
    {
        type: "password",
        label: "Password",
        id: "password",
        autoComplete: "new-password",
    },
    {
        type: "password",
        label: "Confirm Password",
        id: "confirm-password",
        autoComplete: "new-password",
    },
    {
        type: "checkbox",
        label: "Are you graduating this semester?",
        id: "graduating",
        required: false,
    },
    {
        type: "checkbox",
        label: "A $20/semester membership fee applies if I submit a Machine Usage Form",
        id: "bursar-acknowledgement",
        required: true,
    },

];

export default function Register() {

    const navigate = useNavigate();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formValues, setFormValues] = useState<{ [key: string]: string }>({});

    const setValue = (id: string, value: string) => {
        setFormValues((prev) => ({ ...prev, [id]: value }));
    };

    const handleRegister = async (e: React.FormEvent<HTMLFormElement>, formValues: { [key: string]: string }) => {
        e.preventDefault();

        //Check RIN 9 digits, no characters, no special characters
        if (!/^\d{9}$/.test(formValues["rin"])) {
            showAlert("RIN must be 9 digits");
            return;
        }

        //Check RIN starts with 662
        if (!/^662\d{6}$/.test(formValues["rin"])) {
            showAlert("RIN must start with 662");
            return;
        }

        //Check if there is any special characters in RCSID
        if (/[^a-zA-Z0-9]/.test(formValues["rcsid"])) {
            showAlert("RCSID must not contain special characters");
            return;
        }

        //Check first/last name not empty 
        if (formValues["first-name"] === "" || formValues["last-name"] === "") {
            showAlert("First and last name cannot be empty");
            return;
        }

        //Check Password matches Confirm Password
        if (formValues["password"] !== formValues["confirm-password"]) {
            showAlert("Passwords do not match");
            return;
        }

        if (formValues["rcsid"].length < 1){
            showAlert("Please enter your RCSID");
            return;
        }

        //Check Password length
        if (formValues["password"].length < 5) {
            showAlert("Password must be at least 5 characters");
            return;
        }

        //Check if major is selected
        if (!formValues["major"] || formValues["major"] === "Select a major") {
            showAlert("Please select a major");
            return;
        }

        //Check if bursar acknowledgement is checked
        if (!formValues["bursar-acknowledgement"]) {
            showAlert("Please acknowledge the membership fee");
            return;
        }

        setIsSubmitting(true);

        try {
            const signupData = {
                "RCSID": formValues["rcsid"],
                "RIN": formValues["rin"],
                "first_name": formValues["first-name"],
                "last_name": formValues["last-name"],
                "major": formValues["major"],
                "gender_identity": "notdisclosed",
                "pronouns": "not_shown",
                "password": formValues["password"],
                "is_graduating": formValues["graduating"] === "checked" ? true : false
            };

            const result = await OmniAPI.signup(signupData);
            console.log('Registration successful');
            showAlert('Registration successful: A verification email has been sent to your RPI email. (It may be in spam)');
            navigate('/login');
        } catch (error) {
            console.log('Registration unsuccessful');
            if (axios.isAxiosError(error) && error.status == 409) {
                showAlert('Registration failed: An account with this RCSID or RIN already exists.');
            } else {
                showAlert('Registration failed: ' + (error instanceof Error ? error.message : String(error)));
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <AuthLayout wide>
            <form onSubmit={(e) => handleRegister(e, formValues)}>
                <AuthTitle>Registration Form</AuthTitle>
                <AuthDivider />
                <AuthFields $columns={2}>
                    {formFields.filter((field) => field.type !== "checkbox").map((field) => (
                        <AuthField key={field.id} $full={field.type === "dropdown"}>
                            <label htmlFor={`register-${field.id}`}>{field.label}<AuthRequired /></label>
                            {field.type === "dropdown" ? (
                                <select
                                    id={`register-${field.id}`}
                                    value={formValues[field.id] ?? ""}
                                    onChange={(e) => setValue(field.id, e.target.value)}
                                    required
                                >
                                    <option value="" disabled>{field.placeholder}</option>
                                    {Majors.Majors.map((major: string) => (
                                        <option key={major} value={major}>{major}</option>
                                    ))}
                                </select>
                            ) : (
                                <input
                                    id={`register-${field.id}`}
                                    type={field.type}
                                    autoComplete={field.autoComplete}
                                    value={formValues[field.id] ?? ""}
                                    onChange={(e) => setValue(field.id, e.target.value)}
                                    required
                                />
                            )}
                        </AuthField>
                    ))}
                </AuthFields>
                <AuthChecks>
                    {formFields.filter((field) => field.type === "checkbox").map((field) => (
                        <AuthCheck key={field.id}>
                            <input
                                id={`register-${field.id}`}
                                type="checkbox"
                                required={field.required}
                                onChange={(e) => setValue(field.id, e.target.checked ? "checked" : "")}
                            />
                            <label htmlFor={`register-${field.id}`}>{field.label}{field.required && <AuthRequired />}</label>
                        </AuthCheck>
                    ))}
                </AuthChecks>
                <AuthButtonRow>
                    <AuthPrimaryButton type="submit" disabled={isSubmitting}>
                        {isSubmitting ? "Creating Account..." : "Start Making!"}
                    </AuthPrimaryButton>
                </AuthButtonRow>
            </form>
        </AuthLayout>
    )
}
