// src/apis/configs/axiosConfigs.js
import axios from "axios"

// Relative path: works on localhost (Vite proxy) and on beta.rpiforge.dev (Caddy proxy).
// Override with VITE_API_URL at build time if the API ever lives on another host.
const API_BASE_URL = import.meta.env.VITE_API_URL ?? "/api";


export const api = axios.create({
    withCredentials: true,
    baseURL: API_BASE_URL,
});

export const authApi = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
});

export const publicApi = axios.create({
    baseURL: API_BASE_URL
});

// The session provider handles renewal independently of page requests.
api.interceptors.request.use((config) => {
    const token = localStorage.getItem("authToken");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

// defining a custom error handler for all APIs
const errorHandler = (error: { response: { status: any, data: { detail: any } } }) => {
    const statusCode = error.response?.status
    const message = error.response?.data?.detail

    // logging only errors that are not 401
    if (statusCode && statusCode !== 401) {
        console.error(`Error ${statusCode}: ${message}`)
    }

    return Promise.reject(error)
}

// registering the custom error handler to the
// "api" axios instance
api.interceptors.response.use(undefined, (error) => {
    return errorHandler(error)
})
