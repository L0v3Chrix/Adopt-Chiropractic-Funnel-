export { handleCallAttemptRequest } from "../../call-attempt.js";
import { handleCallAttemptRequest } from "../../call-attempt.js";

export default function handler(req, res) {
  return handleCallAttemptRequest(req, res);
}
