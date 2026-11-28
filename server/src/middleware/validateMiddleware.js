import { AppError } from '../utils/AppError.js';

// Checks req.body against a Zod schema. On success, req.body becomes the cleaned data.
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_form';
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return next(new AppError(400, 'Please fix the highlighted fields', fieldErrors));
    }

    req.body = result.data;
    next();
  };
}

// Checks the URL query string (?page=2&search=dinner). Blank values count as "not given".
// The cleaned values are placed on req.validatedQuery.
export function validateQuery(schema) {
  return (req, res, next) => {
    const given = Object.fromEntries(Object.entries(req.query).filter(([, value]) => value !== ''));
    const result = schema.safeParse(given);

    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_form';
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return next(new AppError(400, 'Some filters are not valid', fieldErrors));
    }

    req.validatedQuery = result.data;
    next();
  };
}