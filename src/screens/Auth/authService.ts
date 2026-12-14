import axios, { type AxiosRequestConfig, type AxiosResponse } from "axios";
import {
  finishTrackedOperation,
  getTrackedOperationLabel,
  OPERATION_CANCELLED_MESSAGE,
  OperationTrackedConfig,
  startTrackedOperation,
} from "../../lib/operationProgress";

const BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const API_PREFIX = "/api/v1";
const LOGIN_URL = `${import.meta.env.BASE_URL}login`;

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// ── Shared GET cache ──────────────────────────────────────────────────────
// Every page loads the same big lists (RAOD, SARO, NTCA, Disbursement Tracker, PAPs…). Cache them in memory so a list
// the Dashboard (or any page) already fetched is reused instantly when you navigate, instead of downloading it again.
// Any write (POST/PUT/PATCH/DELETE) clears the whole cache, so a sync, import or edit is always followed by fresh data.
// Entries also expire after a few minutes, and a refresh of the browser tab starts empty (the server's own cache and
// ETag/304 keep that reload fast).
const GET_CACHE_TTL_MS = 5 * 60 * 1000;
const NEVER_CACHE = /report|reconcile|breakdown|preview|tabs|export|progress/i;
const getCache = new Map<string, { at: number; response: AxiosResponse }>();
const getInflight = new Map<string, Promise<AxiosResponse>>();

export function clearApiCache() {
  getCache.clear();
  getInflight.clear();
}

const isCacheable = (url: unknown, config?: AxiosRequestConfig) =>
  typeof url === "string" &&
  url.startsWith(`${API_PREFIX}/saro/`) &&
  !NEVER_CACHE.test(url) &&
  !config?.responseType &&
  !config?.signal;

// Attach the DRF auth token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("auth_token");
  if (token) {
    config.headers.Authorization = `Token ${token}`;
  }
  const operationLabel = getTrackedOperationLabel(config);
  if (operationLabel) {
    startTrackedOperation(config as OperationTrackedConfig, operationLabel);
  }
  return config;
});

// Token rejected/expired server-side — clear it and bounce to login
api.interceptors.response.use(
  (response) => {
    finishTrackedOperation(response.config as OperationTrackedConfig);
    return response;
  },
  (error) => {
    finishTrackedOperation(error.config as OperationTrackedConfig | undefined);
    // The user pressed Cancel on the progress overlay — give every caller a
    // readable message instead of axios' bare "canceled".
    if (axios.isCancel(error)) {
      error.message = OPERATION_CANCELLED_MESSAGE;
      return Promise.reject(error);
    }
    if (error.response?.status === 401) {
      localStorage.removeItem("auth_token");
      clearApiCache();
      if (window.location.pathname !== LOGIN_URL) {
        window.location.href = LOGIN_URL;
      }
    }
    return Promise.reject(error);
  }
);

const rawGet = api.get.bind(api);
api.get = (async (url: string, config?: AxiosRequestConfig) => {
  if (!isCacheable(url, config)) return rawGet(url, config);
  const key = `${url}?${JSON.stringify(config?.params ?? {})}`;
  const hit = getCache.get(key);
  // A copy is handed out so a page that sorts or edits its list in place can't corrupt the cache.
  const copy = (r: AxiosResponse): AxiosResponse => ({ ...r, data: structuredClone(r.data) });
  if (hit && Date.now() - hit.at < GET_CACHE_TTL_MS) return copy(hit.response);
  let pending = getInflight.get(key);
  if (!pending) {
    pending = rawGet(url, config)
      .then((response) => {
        getCache.set(key, { at: Date.now(), response });
        return response;
      })
      .finally(() => getInflight.delete(key));
    getInflight.set(key, pending);
  }
  return copy(await pending);
}) as typeof api.get;

// A write changes what every list would show: drop all cached lists as it starts and again when it finishes.
api.interceptors.request.use((config) => {
  if ((config.method || "get").toLowerCase() !== "get") clearApiCache();
  return config;
});
api.interceptors.response.use((response) => {
  if ((response.config.method || "get").toLowerCase() !== "get") clearApiCache();
  return response;
});

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  re_password: string;
  [key: string]: unknown;
}

export interface UserProfile {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  position: string;
  office: number | null;
  projects: number[];
  acc_lvl: number;
  is_active: boolean;
  is_staff: boolean;
  role: string;
}

// Backend uses djoser + DRF TokenAuthentication (Authorization: Token <key>),
// not JWT — there is no refresh token/endpoint to rotate.
export const authService = {
  login: async (payload: LoginPayload): Promise<string> => {
    const { data } = await api.post<{ auth_token: string }>(
      `${API_PREFIX}/token/login/`,
      payload
    );
    localStorage.setItem("auth_token", data.auth_token);
    return data.auth_token;
  },

  register: async (payload: RegisterPayload): Promise<UserProfile> => {
    const { data } = await api.post<UserProfile>(`${API_PREFIX}/users/`, payload);
    return data;
  },

  getMe: async (): Promise<UserProfile> => {
    const { data } = await api.get<UserProfile>(`${API_PREFIX}/users/me/`);
    return data;
  },

  logout: () => {
    if (localStorage.getItem("auth_token")) {
      api.post(`${API_PREFIX}/token/logout/`).catch(() => {});
    }
    localStorage.removeItem("auth_token");
    clearApiCache();
  },

  isAuthenticated: (): boolean => {
    return !!localStorage.getItem("auth_token");
  },
};

export default api;
