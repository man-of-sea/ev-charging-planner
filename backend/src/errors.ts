import type { Request, Response, NextFunction } from "express";

export class AppError extends Error {
    public readonly status: number;
    public readonly code: string;
    public readonly details?: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = "AppError";
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction) {
    next(new AppError(404, "NOT_FOUND", "Route not found"));
}

export function errorHandler(
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
): void {
    if (err instanceof AppError) {
        res.status(err.status).json({
            error: {
                code: err.code,
                message: err.message,
                ...(err.details !== undefined && { details: err.details }),
            },
        });
        return;
    }

    if (
        typeof err === "object" &&
        err !== null &&
        "status" in err &&
        typeof err.status === "number" &&
        err.status >= 400 &&
        err.status < 500
    ) {
        const message =
            "message" in err && typeof err.message === "string"
                ? err.message
                : "Bad request";

        res.status(err.status).json({
            error: {
                code: "BAD_REQUEST",
                message,
            },
        });
        return;
    }

    console.error("Unhandled error: ", err);

    res.status(500).json({
        error: {
            code: "INTERNAL",
            message: "Internal server error",
        },
    });
}
