const { AppError } = require("../lib/app-error");

/** validate({ body, params, query }) — each value is a zod schema. */
module.exports = function validate(schemas) {
  return (req, _res, next) => {
    try {
      for (const key of Object.keys(schemas)) {
        req[key] = schemas[key].parse(req[key]);
      }
      next();
    } catch (error) {
      next(new AppError("Validation failed", 400, "VALIDATION_ERROR", error.issues));
    }
  };
};
