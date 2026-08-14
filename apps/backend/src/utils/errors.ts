export class AppError extends Error { constructor(public status: number, message: string, public errors?: unknown) { super(message); } }
export const notFound = (message = 'Not found') => new AppError(404, message);
export const conflict = (message: string) => new AppError(409, message);
