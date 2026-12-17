import axios from 'axios';

// Same-origin deployment uses /api. A separately hosted frontend can set
// VITE_API_BASE_URL to the public HTTPS API base, e.g. https://api.example.com/api.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('techfest_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // expired or invalid token: end the local session and return to Sign In
      localStorage.removeItem('techfest_token');
      localStorage.removeItem('techfest_user');
      if (!window.location.pathname.startsWith('/signin')) {
        window.location.assign('/signin');
      }
    }
    return Promise.reject(error);
  }
);

/** Extracts the server's rejection reason, whatever shape the error has. */
export function errorMessage(error) {
  return (
    error?.response?.data?.message ||
    error?.message ||
    'Something went wrong. Please try again.'
  );
}

export default api;
