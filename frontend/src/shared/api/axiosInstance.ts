import axios, { type InternalAxiosRequestConfig } from 'axios'

// In-memory storage for short-lived access token (immune to XSS attacks on localStorage)
let inMemoryAccessToken: string | null = null

export const setAccessToken = (token: string | null): void => {
  inMemoryAccessToken = token
}

export const getAccessToken = (): string | null => {
  return inMemoryAccessToken
}

const axiosInstance = axios.create({
  baseURL: '/api',
  withCredentials: true, // Enables browser to automatically send and receive HttpOnly cookies
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor: injects in-memory JWT AccessToken into Authorization header
axiosInstance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (inMemoryAccessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${inMemoryAccessToken}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor: handles silent token refresh via HttpOnly cookie upon 401
let isRefreshing = false
let failedQueue: Array<{
  resolve: (token: string) => void
  reject: (error: unknown) => void
}> = []

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error)
    } else if (token) {
      prom.resolve(token)
    }
  })
  failedQueue = []
}

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    // Do not attempt refresh on auth endpoints or already retried requests
    const isAuthEndpoint =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/google') ||
      originalRequest?.url?.includes('/auth/refresh') ||
      originalRequest?.url?.includes('/auth/logout')

    if (error.response?.status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise<string>((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`
            return axiosInstance(originalRequest)
          })
          .catch((err) => Promise.reject(err))
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        // Silently call refresh endpoint (cookie is automatically sent)
        const response = await axios.post<{ isAuthenticated?: boolean; accessToken?: string }>(
          '/api/auth/refresh',
          {},
          { withCredentials: true }
        )

        const newAccessToken = response.data.accessToken
        if (!newAccessToken || response.data.isAuthenticated === false) {
          throw new Error('Phiên đăng nhập đã hết hạn.')
        }

        setAccessToken(newAccessToken)
        processQueue(null, newAccessToken)

        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
        return axiosInstance(originalRequest)
      } catch (refreshError) {
        processQueue(refreshError, null)
        setAccessToken(null)
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    return Promise.reject(error)
  }
)

export default axiosInstance
