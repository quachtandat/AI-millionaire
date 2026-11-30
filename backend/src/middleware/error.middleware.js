function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error("Request failed:", error.code || error.name || "InternalError");
  const message = status >= 500 ? "Internal server error" : error.message;
  return res.status(status).json({
    success: false,
    code: error.code || "INTERNAL_ERROR",
    message
  });
}

module.exports = { errorHandler };
