// @ts-nocheck
import axios from 'axios';
import { handleUnauthorized } from '@/services/auth-session';
import { store } from '@/store/create-store';
const http = axios.create();

http.interceptors.request.use(
  (request) => {
    const state = store.getState();
    const { token, organizationId, locale } = state.authentication;

    if (token) {
      request.headers.set('Authorization', `Bearer ${token}`);
    }
    if (organizationId) {
      request.headers.set('organization-id', organizationId);
    }
    if (locale) {
      request.headers.set('Accept-Language', locale);
    }

    return request;
  },
  (error) => {
    return Promise.reject(error);
  },
);

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      handleUnauthorized();
    }
    return Promise.reject(error);
  },
);

export default http;
