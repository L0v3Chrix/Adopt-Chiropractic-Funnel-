export async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return parseJson(req.body);

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return parseJson(Buffer.concat(chunks).toString("utf8"));
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader?.("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function methodNotAllowed(res, allowed = "POST") {
  res.setHeader?.("Allow", allowed);
  sendJson(res, 405, { ok: false, error: "method_not_allowed" });
}

function parseJson(value) {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch (error) {
    return {};
  }
}
