import { getUserId } from '../lib/userId';
import type { ApiErrorPayload } from './types';

const BASE = import.meta.env.VITE_API_URL
if (!BASE) {
    throw new Error("VITE_API_URL is not set");
}

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details?: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = 'ApiError';
        this.status = status
        this.code = code;
        this.details = details;
    }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
    body?: unknown
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}) : Promise<T> {
    const { body, headers: customHeaders, ...rest } = options;

    const headers = new Headers(customHeaders);
    headers.set('X-User-Id', getUserId());

    if (body !== undefined) {
        headers.set('Content-Type', 'application/json');
    }

    let res: Response;
    try {
        res = await fetch (`${BASE}${path}`, {
            ...rest,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    } catch (err) {
        throw new ApiError(
            0,
            'NETWORK',
            err instanceof Error ? err.message : 'Network request failed'
        );
    }

    if (res.ok) {
        if (res.status === 204) {
            return undefined as T;
        }
        return (await res.json()) as T;
    }

    let payload: ApiErrorPayload | null = null;
    try {
        payload = (await res.json()) as ApiErrorPayload;
    } catch {
        throw new ApiError(
            res.status,
            'UNEXPECTED_RESPONSE',
            `Server returned ${res.status} without valid JSON`
        );
    }

    const errObj = payload?.error;
    throw new ApiError(
        res.status,
        errObj?.code ?? 'UNEXPECTED_RESPONSE',
        errObj?.message ?? `Request failed with status ${res.status}`,
        errObj?.details
    );
}

